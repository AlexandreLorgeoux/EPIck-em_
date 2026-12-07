import { View } from 'react-native';

import type { Leaderboard, LeaderboardEntry } from '@/lib/api/models';
import { radius, space, target } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './ui/app-text';
import { Button } from './ui/button';

// The ranking as a list of rows. Each row is one TalkBack item with the
// rank, the name, the points and the correct picks in words.
export function LeaderboardList({
  board,
  page,
  onPage,
}: {
  board: Leaderboard;
  page: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(board.total / board.pageSize));

  return (
    <View style={{ gap: space.md }}>
      <AppText variant="bodySm" color="inkSoft">
        {board.total} participant{board.total > 1 ? 's' : ''}, du plus au moins
        de points
      </AppText>

      {board.entries.map((entry) => (
        <Row
          key={entry.user.id}
          entry={entry}
          mine={entry.user.id === board.me?.user.id}
        />
      ))}

      {pages > 1 ? (
        <View
          accessibilityRole="toolbar"
          accessibilityLabel="Pages du classement"
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: space.md,
            marginTop: space.sm,
          }}>
          <Button
            label="Page précédente"
            variant="secondary"
            disabled={page <= 1}
            onPress={() => onPage(page - 1)}
          />
          <AppText
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            color="inkSoft">
            Page {board.page} sur {pages}
          </AppText>
          <Button
            label="Page suivante"
            variant="secondary"
            disabled={page >= pages}
            onPress={() => onPage(page + 1)}
          />
        </View>
      ) : null}
    </View>
  );
}

function Row({
  entry,
  mine,
}: {
  entry: LeaderboardEntry;
  mine: boolean;
}) {
  const { colors } = useTheme();
  const name = `${entry.user.displayName}${mine ? ' (toi)' : ''}`;

  return (
    <View
      accessible
      accessibilityLabel={`Rang ${entry.rank}. ${name}. ${entry.points} points. ${entry.correctPicks} bons pronostics sur ${entry.predictions}.`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: target,
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
        borderRadius: radius.md,
        backgroundColor: mine ? colors.surfaceStrong : colors.surfaceRaised,
        borderWidth: mine ? 2 : 1,
        borderColor: mine ? colors.brand : colors.line,
      }}>
      <AppText
        variant="heading"
        style={{ width: 40, textAlign: 'center' }}>
        {entry.rank}
      </AppText>
      <View style={{ flex: 1 }}>
        <AppText variant="label">{name}</AppText>
        <AppText variant="bodySm" color="inkSoft">
          {entry.correctPicks} sur {entry.predictions} bons pronostics
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <AppText variant="heading">{entry.points}</AppText>
        <AppText variant="bodySm" color="inkSoft">
          points
        </AppText>
      </View>
    </View>
  );
}
