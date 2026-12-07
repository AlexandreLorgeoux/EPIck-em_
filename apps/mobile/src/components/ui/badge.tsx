import { View, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './app-text';

export type BadgeTone = 'live' | 'win' | 'loss' | 'neutral' | 'locked';

// An icon or a word, never the colour alone (CHARTE.md). The label always
// says what the state is; the tone only reinforces it.
const symbols: Record<BadgeTone, string> = {
  live: '●',
  win: '✓',
  loss: '✕',
  neutral: '',
  locked: '⏸',
};

export function Badge({
  label,
  tone = 'neutral',
  style,
}: {
  label: string;
  tone?: BadgeTone;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const palette = {
    live: { backgroundColor: colors.signal, color: colors.onSignal },
    win: { backgroundColor: colors.brand, color: colors.onBrand },
    loss: { backgroundColor: colors.loss, color: colors.onLoss },
    neutral: {
      backgroundColor: colors.surfaceStrong,
      color: colors.ink,
    },
    locked: {
      backgroundColor: colors.surfaceStrong,
      color: colors.inkSoft,
    },
  }[tone];
  const symbol = symbols[tone];

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: space.xs,
          paddingHorizontal: space.sm,
          paddingVertical: 2,
          borderRadius: radius.pill,
          backgroundColor: palette.backgroundColor,
        },
        style,
      ]}>
      {symbol ? (
        <AppText
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={[typography.label, { color: palette.color }]}>
          {symbol}
        </AppText>
      ) : null}
      <AppText style={[typography.label, { color: palette.color }]}>
        {label}
      </AppText>
    </View>
  );
}
