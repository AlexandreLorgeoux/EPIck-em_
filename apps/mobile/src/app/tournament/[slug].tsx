import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BracketView } from '@/components/bracket-view';
import { LeaderboardList } from '@/components/leaderboard-list';
import { MatchTable } from '@/components/match-table';
import { AppHeader } from '@/components/ui/app-header';
import { AppText } from '@/components/ui/app-text';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '@/components/ui/states';
import { ApiError } from '@/lib/api/client';
import {
  useBracket,
  useLeaderboard,
  useTournament,
} from '@/lib/api/queries';
import { formatDay, statusLabels } from '@/lib/format';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Tab = 'arbre' | 'tableau' | 'classement';

const tabs: { value: Tab; label: string }[] = [
  { value: 'arbre', label: 'Arbre' },
  { value: 'tableau', label: 'Tableau' },
  { value: 'classement', label: 'Classement' },
];

const badgeTone = {
  draft: 'locked',
  running: 'live',
  finished: 'win',
} as const;

const isNotFound = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

export default function TournamentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = Array.isArray(params.slug)
    ? (params.slug[0] ?? '')
    : (params.slug ?? '');

  const [tab, setTab] = useState<Tab>('arbre');
  const [page, setPage] = useState(1);

  const tournament = useTournament(slug);
  const tournamentId = tournament.data?.id;
  const bracket = useBracket(tournamentId);
  const board = useLeaderboard(tournamentId, page, tab === 'classement');

  const refreshing =
    tournament.isRefetching ||
    bracket.isRefetching ||
    board.isRefetching;

  const refresh = () => {
    void tournament.refetch();
    if (tab === 'classement') void board.refetch();
    else void bracket.refetch();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <AppHeader onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{
          padding: space.lg,
          paddingBottom: space.xxl + insets.bottom,
          gap: space.xl,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[colors.brand]}
            tintColor={colors.brand}
            progressBackgroundColor={colors.surfaceRaised}
          />
        }>
        {tournament.isLoading ? (
          <LoadingState label="Chargement du tournoi…" />
        ) : tournament.error ? (
          isNotFound(tournament.error) ? (
            <View style={{ gap: space.lg }}>
              <EmptyState
                title="Tournoi introuvable"
                message="Ce tournoi n’existe pas ou n’est pas encore public."
              />
              <Button
                label="Retour aux tournois"
                onPress={() => router.replace('/')}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          ) : (
            <ErrorState
              message={tournament.error.message}
              onRetry={() => {
                void tournament.refetch();
              }}
            />
          )
        ) : tournament.data ? (
          <>
            <View style={{ gap: space.sm }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: space.sm,
                }}>
                <AppText
                  variant="title"
                  accessibilityRole="header"
                  style={{ flex: 1 }}>
                  {tournament.data.name}
                </AppText>
                <Badge
                  label={statusLabels[tournament.data.status]}
                  tone={badgeTone[tournament.data.status]}
                />
              </View>
              <AppText color="inkSoft">
                {tournament.data.game.name} ·{' '}
                {formatDay(tournament.data.startsAt)}
              </AppText>
              {tournament.data.description ? (
                <AppText color="inkSoft">
                  {tournament.data.description}
                </AppText>
              ) : null}
            </View>

            <SegmentedControl
              label="Vues du tournoi"
              options={tabs}
              value={tab}
              onChange={setTab}
            />

            {tab === 'classement' ? (
              board.isLoading ? (
                <LoadingState label="Chargement du classement…" />
              ) : board.error ? (
                isNotFound(board.error) ? (
                  <EmptyState
                    title="Classement indisponible"
                    message="Le classement apparaîtra dès les premiers pronostics."
                  />
                ) : (
                  <ErrorState
                    message={board.error.message}
                    onRetry={() => {
                      void board.refetch();
                    }}
                  />
                )
              ) : board.data && board.data.total > 0 ? (
                <LeaderboardList
                  board={board.data}
                  page={page}
                  onPage={setPage}
                />
              ) : (
                <EmptyState
                  title="Pas encore de pronostics"
                  message="Le classement se remplira dès que des participants auront pronostiqué."
                />
              )
            ) : bracket.isLoading ? (
              <LoadingState label="Chargement de l’arbre…" />
            ) : bracket.error ? (
              isNotFound(bracket.error) ? (
                <EmptyState
                  title="Arbre pas encore disponible"
                  message="Il apparaîtra dès que l’administrateur l’aura généré."
                />
              ) : (
                <ErrorState
                  message={bracket.error.message}
                  onRetry={() => {
                    void bracket.refetch();
                  }}
                />
              )
            ) : bracket.data ? (
              tab === 'arbre' ? (
                <BracketView bracket={bracket.data} />
              ) : (
                <MatchTable bracket={bracket.data} />
              )
            ) : (
              <EmptyState
                title="Arbre pas encore disponible"
                message="Il apparaîtra dès que l’administrateur l’aura généré."
              />
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
