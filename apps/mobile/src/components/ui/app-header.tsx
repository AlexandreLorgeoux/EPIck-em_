import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space, target, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './app-text';

// A compact top bar: the Oracup wordmark, an optional back button and
// whatever the screen needs on the right.
export function AppHeader({
  onBack,
  right,
  wordmark = 'Oracup',
}: {
  onBack?: () => void;
  right?: ReactNode;
  wordmark?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}>
      <View
        style={{
          minHeight: 56,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
        }}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour"
            onPress={onBack}
            style={{
              minHeight: target,
              minWidth: target,
              justifyContent: 'center',
              alignItems: 'center',
              marginLeft: -space.md,
            }}>
            <AppText variant="title" color="brand">
              ←
            </AppText>
          </Pressable>
        ) : null}
        <AppText
          accessibilityRole="header"
          style={[typography.overline, { color: colors.brand }]}>
          {wordmark}
        </AppText>
        <View style={{ flex: 1 }} />
        {right}
      </View>
    </View>
  );
}
