import { View, type StyleProp, type ViewStyle } from 'react-native';

import type { Bracket, BracketMatch } from '@/lib/api/models';
import {
  matchStatus,
  matchSummary,
  needsAttention,
  nextText,
  slotName,
} from '@/lib/format';
import { fonts, radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './ui/app-text';
import { Badge } from './ui/badge';

// One match of the bracket, read as a single TalkBack item: the whole
// sentence carries the teams, the score, the state and where the winner goes.
export function MatchCard({
  bracket,
  round,
  match,
  style,
}: {
  bracket: Bracket;
  round: number;
  match: BracketMatch;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const decided = match.state === 'decided' && match.hasResult;
  const attention = needsAttention(match);

  return (
    <View
      accessible
      accessibilityLabel={matchSummary(bracket, round, match)}
      style={[
        {
          gap: space.sm,
          padding: space.lg,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceRaised,
          borderWidth: attention ? 2 : 1,
          borderStyle: attention ? 'dashed' : 'solid',
          borderColor: attention ? colors.loss : colors.line,
        },
        style,
      ]}>
      <AppText variant="label" color="inkSoft">
        {match.label}
      </AppText>

      {match.slots.map((slot, index) => (
        <View
          key={slot.position}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: space.sm,
            minHeight: 32,
          }}>
          <View style={{ flex: 1, gap: space.xs }}>
            <AppText
              style={
                slot.winner && decided
                  ? { fontFamily: fonts.bodyBold }
                  : undefined
              }>
              {slotName(bracket, round, match, index)}
            </AppText>
            {decided && slot.team ? (
              <Badge
                label={slot.winner ? 'Vainqueur' : 'Éliminé'}
                tone={slot.winner ? 'win' : 'loss'}
              />
            ) : null}
          </View>
          {match.hasResult ? (
            <AppText variant="score" style={{ fontSize: 28 }}>
              {slot.score ?? 0}
            </AppText>
          ) : null}
        </View>
      ))}

      <AppText
        variant="bodySm"
        style={{ color: attention ? colors.loss : colors.inkSoft }}>
        {matchStatus(match)}
      </AppText>
      <AppText variant="bodySm" color="inkSoft">
        {nextText(bracket, round, match.position)}
      </AppText>
    </View>
  );
}
