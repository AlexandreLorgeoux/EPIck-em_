import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";

// jsdom cannot compute rendered colours, so axe skips color-contrast
// (src/test/axe.ts). This test guards the token pairs instead: it reads the
// same oracup-tokens.css the app imports and checks the ratios promised by
// docs/CHARTE.md, annexe D, in both themes.
const css = fs.readFileSync(path.join(__dirname, "oracup-tokens.css"), "utf8");

type Theme = Record<string, string>;

function block(marker: string): Theme {
  const start = css.indexOf(marker);
  if (start === -1) throw new Error(`${marker} not found in oracup-tokens.css`);
  const body = css.slice(start + marker.length, css.indexOf("\n}", start));
  const tokens: Theme = {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    tokens[name] = value.trim();
  }
  return tokens;
}

const themes = {
  light: block(':root,\n[data-theme="light"] {'),
  dark: block('[data-theme="dark"] {'),
};

// --focus: var(--ink) in the light theme
const color = (theme: Theme, name: string): string => {
  const value = theme[name];
  if (!value) throw new Error(`${name} has no value`);
  const reference = value.match(/^var\((--[\w-]+)\)$/);
  return reference ? color(theme, reference[1]) : value;
};

function luminance(hex: string): number {
  const channels = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const surfaces = ["--surface", "--surface-raised", "--surface-strong"];
// [foreground, background, minimum ratio] of the charter table
const pairs: [string, string, number][] = [
  ...surfaces.flatMap((surface): [string, string, number][] => [
    ["--ink", surface, 4.5],
    ["--ink-soft", surface, 4.5],
    ["--brand", surface, 4.5],
    ["--loss", surface, 4.5],
    ["--border-ui", surface, 3],
    ["--focus", surface, 3],
  ]),
  ["--on-brand", "--brand", 4.5],
  ["--on-brand", "--brand-hover", 4.5],
  ["--on-signal", "--signal", 4.5],
  ["--on-loss", "--loss", 4.5],
];

describe("colour tokens", () => {
  it("defines the same tokens in both themes", () => {
    expect(Object.keys(themes.dark).sort()).toEqual(
      Object.keys(themes.light).sort(),
    );
  });

  it.each(Object.entries(themes))(
    "keeps the charter ratios in %s",
    (name, theme) => {
      const failures = pairs
        .map(([fg, bg, min]) => {
          const ratio = contrast(color(theme, fg), color(theme, bg));
          return { pair: `${fg} on ${bg}`, ratio: ratio.toFixed(2), min };
        })
        .filter(({ ratio, min }) => Number(ratio) < min)
        .map(
          ({ pair, ratio, min }) =>
            `${name}: ${pair} is ${ratio}, needs ${min}`,
        );
      expect(failures).toEqual([]);
    },
  );
});
