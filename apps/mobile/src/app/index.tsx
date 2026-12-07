import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { RefreshControl, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TournamentCard } from '@/components/tournament-card';
import { AppHeader } from '@/components/ui/app-header';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import type { Tournament, TournamentStatus } from '@/lib/api/models';
import { useTournaments } from '@/lib/api/queries';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Section = {
  title: string;
  status: TournamentStatus;
  data: Tournament[];
};

const sectionTitles: Record<TournamentStatus, string> = {
  running: 'En cours',
  finished: 'Terminés',
  draft: 'Brouillons',
};

export default function TournamentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { data, error, isLoading, isRefetching, refetch } = useTournaments();

  // Running first, then finished; drafts only reach an admin's session
  const sections = useMemo<Section[]>(() => {
    const all = data ?? [];
    return (['running', 'finished', 'draft'] as const)
      .map((status) => ({
        title: sectionTitles[status],
        status,
        data: all.filter((tournament) => tournament.status === status),
      }))
      .filter((section) => section.data.length > 0);
  }, [data]);

  const empty = isLoading ? (
    <LoadingState label="Chargement des tournois…" />
  ) : error ? (
    <ErrorState
      message={error.message}
      onRetry={() => {
        void refetch();
      }}
    />
  ) : (
    <EmptyState
      title="Aucun tournoi pour l’instant"
      message="Les tournois en cours et terminés apparaîtront ici."
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <AppHeader />
      <SectionList
        sections={sections}
        keyExtractor={(tournament) => tournament.id}
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingBottom: space.xxl + insets.bottom,
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => {
              void refetch();
            }}
            colors={[colors.brand]}
            tintColor={colors.brand}
            progressBackgroundColor={colors.surfaceRaised}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: space.sm, paddingTop: space.xl }}>
            <AppText variant="display" accessibilityRole="header">
              Tournois
            </AppText>
            <AppText color="inkSoft">
              Suis les tournois en direct, leur arbre et leur classement.
            </AppText>
          </View>
        }
        ListEmptyComponent={<View>{empty}</View>}
        renderSectionHeader={({ section }) => (
          <AppText
            variant="title"
            accessibilityRole="header"
            style={{ paddingTop: space.xl, paddingBottom: space.md }}>
            {section.title}
          </AppText>
        )}
        renderItem={({ item }) => (
          <View style={{ paddingBottom: space.md }}>
            <TournamentCard
              tournament={item}
              onPress={() =>
                router.push({
                  pathname: '/tournament/[slug]',
                  params: { slug: item.slug },
                })
              }
            />
          </View>
        )}
      />
    </View>
  );
}
