import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AppHeader } from '@/components/ui/app-header';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { space } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function NotFoundScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <AppHeader onBack={() => router.back()} />
      <View style={{ padding: space.lg, gap: space.lg }}>
        <AppText variant="title" accessibilityRole="header">
          Page introuvable
        </AppText>
        <AppText color="inkSoft">
          Cette page n’existe pas. Reviens à la liste des tournois.
        </AppText>
        <Button
          label="Retour aux tournois"
          onPress={() => router.replace('/')}
          style={{ alignSelf: 'flex-start' }}
        />
      </View>
    </View>
  );
}
