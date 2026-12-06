// Icons of the navigation, in the style of the design system set
// (CHARTE.md, Icônes: 24px grid, 2px rounded stroke, currentColor). Always
// next to a word, even when the sidebar is collapsed: hidden from screen
// readers.

const paths = {
  home: <path d="M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5" />,
  trophy: (
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 13v4M8.5 20h7M10 17h4v3h-4z" />
  ),
  podium: <path d="M9 9h6v11H9zM3 13h6v7H3zM15 15h6v5h-6z" />,
  live: (
    <>
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
      <path d="M6.5 6.5a7.8 7.8 0 0 0 0 11M17.5 6.5a7.8 7.8 0 0 1 0 11" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  flag: <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
    </>
  ),
  dashboard: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" />,
  gamepad: (
    <path d="M7 8h10a4 4 0 0 1 4 4v1.5a3.5 3.5 0 0 1-6.2 2.2L14 14.5h-4l-.8 1.2A3.5 3.5 0 0 1 3 13.5V12a4 4 0 0 1 4-4zM7.5 10.5v3M6 12h3M15.5 11.5h.01M17.5 13h.01" />
  ),
  clipboard: <path d="M9 4h6v3H9zM9 5.5H6V21h12V5.5h-3M9 12h6M9 16h4" />,
  scale: (
    <path d="M12 4v16M8 20h8M5 7h14M5 7l-3 7a3 3 0 0 0 6 0L5 7zM19 7l-3 7a3 3 0 0 0 6 0l-3-7z" />
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  // Collapse and expand the sidebar: a panel with an arrow
  collapse: <path d="M4 4h16v16H4zM9 4v16M16 9l-3 3 3 3" />,
  expand: <path d="M4 4h16v16H4zM9 4v16M13 9l3 3-3 3" />,
  signIn: <path d="M14 4h5v16h-5M4 12h10M10.5 8.5L14 12l-3.5 3.5" />,
  signOut: <path d="M10 4H5v16h5M10 12h10M16.5 8.5L20 12l-3.5 3.5" />,
  signUp: (
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M2.5 20.5a7.5 7.5 0 0 1 12-6M19 14v6M16 17h6" />
    </>
  ),
} as const;

export type NavIconName = keyof typeof paths;

export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="oc-icon shrink-0"
    >
      {paths[name]}
    </svg>
  );
}
