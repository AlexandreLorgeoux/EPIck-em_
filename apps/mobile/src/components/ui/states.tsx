import { ActivityIndicator, View } from 'react-native';

import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './app-text';
import { Button } from './button';

export function LoadingState({ label = 'Chargement…' }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.xl,
      }}>
      <ActivityIndicator color={colors.brand} />
      <AppText color="inkSoft">{label}</AppText>
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
  retryLabel = 'Réessayer',
}: {
  message: string;
  onRetry: () => void;
  retryLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        gap: space.md,
        padding: space.lg,
        borderWidth: 2,
        borderColor: colors.loss,
        borderRadius: 12,
        backgroundColor: colors.surfaceRaised,
      }}>
      <AppText
        accessibilityLiveRegion="assertive"
        style={{ color: colors.loss }}>
        {message}
      </AppText>
      <Button
        label={retryLabel}
        variant="secondary"
        onPress={onRetry}
        style={{ alignSelf: 'flex-start' }}
      />
    </View>
  );
}

export function EmptyState({
  title,
  message,
}: {
  title: string;
  message?: string;
}) {
  return (
    <View style={{ gap: space.sm, paddingVertical: space.xl }}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {message ? <AppText color="inkSoft">{message}</AppText> : null}
    </View>
  );
}
