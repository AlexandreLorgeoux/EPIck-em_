import { Pressable, View } from 'react-native';

import { radius, space, target, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';
import { AppText } from './app-text';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
};

// Tabs in the Oracup style: each one is a 48 dp target with role "tab" and
// its selected state, inside a labelled tablist.
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        gap: space.xs,
        padding: space.xs,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceStrong,
        borderWidth: 1,
        borderColor: colors.line,
      }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              minHeight: target,
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: space.sm,
              paddingVertical: space.xs,
              borderRadius: radius.sm,
              backgroundColor: selected ? colors.brand : 'transparent',
            }}>
            <AppText
              style={[
                typography.label,
                {
                  color: selected ? colors.onBrand : colors.ink,
                  textAlign: 'center',
                },
              ]}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
