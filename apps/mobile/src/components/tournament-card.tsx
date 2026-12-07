import { Pressable, View } from 'react-native';

import type { Tournament } from '@/lib/api/models';
import { formatDay, statusLabels } from '@/lib/format';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './ui/app-text';
import { Badge } from './ui/badge';

const badgeTone = {
  draft: 'locked',
  running: 'live',
  finished: 'win',
} as const;

export function TournamentCard({
  tournament,
  onPress,
}: {
  tournament: Tournament;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const status = statusLabels[tournament.status];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${tournament.name}, ${status}, ${tournament.game.name}, ${formatDay(tournament.startsAt)}`}
      accessibilityHint="Ouvre le tournoi, son arbre et son classement"
      onPress={onPress}
      style={({ pressed }) => [
        {
          gap: space.sm,
          padding: space.lg,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceRaised,
          borderWidth: 1,
          borderColor: colors.line,
        },
        pressed && { opacity: 0.82 },
      ]}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: space.sm,
        }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {tournament.name}
        </AppText>
        <Badge label={status} tone={badgeTone[tournament.status]} />
      </View>
      <AppText color="inkSoft">
        {tournament.game.name} · {formatDay(tournament.startsAt)}
      </AppText>
      {tournament.description ? (
        <AppText variant="bodySm" color="inkSoft" numberOfLines={2}>
          {tournament.description}
        </AppText>
      ) : null}
    </Pressable>
  );
}
