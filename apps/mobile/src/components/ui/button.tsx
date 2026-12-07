import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { radius, space, target, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './app-text';

type Variant = 'primary' | 'secondary' | 'ghost';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

// 48 dp minimum, a visible label and a state TalkBack can read.
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: Props) {
  const { colors } = useTheme();
  const palette = {
    primary: {
      backgroundColor: colors.brand,
      borderColor: colors.brand,
      text: colors.onBrand,
    },
    secondary: {
      backgroundColor: colors.surfaceRaised,
      borderColor: colors.borderUi,
      text: colors.ink,
    },
    ghost: {
      backgroundColor: 'transparent',
      borderColor: 'transparent',
      text: colors.brand,
    },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: target,
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          borderRadius: radius.md,
          borderWidth: variant === 'secondary' ? 2 : 1,
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
        },
        pressed && !disabled && { opacity: 0.82 },
        disabled && { opacity: 0.45 },
        style,
      ]}>
      <AppText
        style={[typography.label, { color: palette.text, textAlign: 'center' }]}>
        {label}
      </AppText>
    </Pressable>
  );
}
