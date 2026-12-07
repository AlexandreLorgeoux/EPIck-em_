import { View } from 'react-native';

import type { Bracket } from '@/lib/api/models';
import { roundName } from '@/lib/format';
import { space } from '@/theme/tokens';
import { MatchCard } from './match-card';
import { AppText } from './ui/app-text';

// The same bracket, one round after another, with no horizontal scrolling:
// the reading mode for TalkBack and for a small screen.
export function MatchTable({ bracket }: { bracket: Bracket }) {
  const rounds = bracket.rounds.length;

  return (
    <View style={{ gap: space.xxl }}>
      {bracket.rounds.map(({ round, matches }) => (
        <View key={round} style={{ gap: space.md }}>
          <AppText variant="title" accessibilityRole="header">
            {roundName(round, rounds)}
          </AppText>
          {matches.map((match) => (
            <MatchCard
              key={match.id}
              bracket={bracket}
              round={round}
              match={match}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
