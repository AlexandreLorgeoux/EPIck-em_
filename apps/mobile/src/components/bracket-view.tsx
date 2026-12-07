import { ScrollView, View } from 'react-native';

import type { Bracket } from '@/lib/api/models';
import { roundName } from '@/lib/format';
import { space } from '@/theme/tokens';
import { MatchCard } from './match-card';
import { AppText } from './ui/app-text';

const COLUMN_WIDTH = 280;

// The bracket as columns of rounds, scrolled sideways inside its own region.
// The "Tableau" tab gives the same information without horizontal scrolling.
export function BracketView({ bracket }: { bracket: Bracket }) {
  const rounds = bracket.rounds.length;

  return (
    <View style={{ gap: space.sm }}>
      <AppText variant="bodySm" color="inkSoft">
        Fais défiler horizontalement pour suivre les tours.
      </AppText>
      <ScrollView
        horizontal
        accessibilityRole="scrollview"
        accessibilityLabel="Arbre du tournoi"
        showsHorizontalScrollIndicator>
        <View
          style={{
            flexDirection: 'row',
            gap: space.lg,
            paddingVertical: space.sm,
            paddingRight: space.lg,
          }}>
          {bracket.rounds.map(({ round, matches }) => (
            <View
              key={round}
              style={{ width: COLUMN_WIDTH, gap: space.md }}>
              <AppText variant="heading" accessibilityRole="header">
                {roundName(round, rounds)}
              </AppText>
              <View style={{ gap: space.md }}>
                {matches.map((match) => (
                  <MatchCard
                    key={match.id}
                    bracket={bracket}
                    round={round}
                    match={match}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
