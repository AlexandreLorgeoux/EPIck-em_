import type { TextStyle } from 'react-native';

// Oracup design tokens, from docs/design-system/tokens.css. The names stay
// close to the CSS variables so the web and mobile screens read the same.

export const palettes = {
  light: {
    surface: '#f3f6f4',
    surfaceRaised: '#ffffff',
    surfaceStrong: '#e4ebe8',
    ink: '#11201f',
    inkSoft: '#3f5350',
    line: '#c9d6d2',
    borderUi: '#6b817d',
    brand: '#0c5c57',
    brandHover: '#094744',
    onBrand: '#ffffff',
    signal: '#ffc83d',
    onSignal: '#11201f',
    loss: '#b3263e',
    onLoss: '#ffffff',
    focus: '#11201f',
  },
  dark: {
    surface: '#0c1716',
    surfaceRaised: '#142423',
    surfaceStrong: '#1c3231',
    ink: '#eef5f2',
    inkSoft: '#a9bdb8',
    line: '#2e4745',
    borderUi: '#7c9893',
    brand: '#5ed3c6',
    brandHover: '#8fe3d9',
    onBrand: '#0c1716',
    signal: '#ffc83d',
    onSignal: '#0c1716',
    loss: '#ff8da0',
    onLoss: '#0c1716',
    focus: '#ffc83d',
  },
} as const;

export type ColorScheme = keyof typeof palettes;
export type Palette = (typeof palettes)[ColorScheme];
export type ColorName = keyof Palette;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  huge: 48,
} as const;

export const radius = {
  sm: 6,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

// 48 dp minimum touch target on Android (CHARTE.md, ADR 0003)
export const target = 48;

export const fonts = {
  display: 'Archivo_800ExtraBold',
  displayBold: 'Archivo_700Bold',
  body: 'AtkinsonHyperlegible_400Regular',
  bodyBold: 'AtkinsonHyperlegible_700Bold',
} as const;

// No fixed lineHeight: React Native scales fontSize with the system setting
// but not lineHeight, so a fixed one clips at 200 %. The font metrics set the
// line instead.
export const typography = {
  display: { fontFamily: fonts.display, fontSize: 40 },
  title: { fontFamily: fonts.displayBold, fontSize: 28 },
  heading: { fontFamily: fonts.displayBold, fontSize: 22 },
  score: {
    fontFamily: fonts.display,
    fontSize: 40,
    fontVariant: ['tabular-nums'],
  },
  bodyLg: { fontFamily: fonts.body, fontSize: 18 },
  body: { fontFamily: fonts.body, fontSize: 16 },
  bodySm: { fontFamily: fonts.body, fontSize: 14 },
  label: { fontFamily: fonts.bodyBold, fontSize: 14 },
  overline: {
    fontFamily: fonts.bodyBold,
    fontSize: 14,
    letterSpacing: 0.84,
    textTransform: 'uppercase',
  },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;
