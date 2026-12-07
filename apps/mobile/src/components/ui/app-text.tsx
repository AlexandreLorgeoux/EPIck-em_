import { Text, type TextProps } from 'react-native';

import {
  typography,
  type ColorName,
  type TypographyVariant,
} from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type Props = TextProps & {
  variant?: TypographyVariant;
  color?: ColorName;
};

// One text component for the whole app: the Oracup type scale and palette,
// with the system font size still applied (no maxFontSizeMultiplier).
export function AppText({
  variant = 'body',
  color = 'ink',
  style,
  ...rest
}: Props) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[typography[variant], { color: colors[color] }, style]}
    />
  );
}
