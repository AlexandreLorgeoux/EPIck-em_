import { useColorScheme } from 'react-native';

import { palettes, type ColorScheme } from './tokens';

// The app follows the Android system theme for now. A manual switch can be
// added later without changing the components: they read colours here.
export function useTheme(): { scheme: ColorScheme; colors: (typeof palettes)[ColorScheme] } {
  const scheme: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: palettes[scheme] };
}
