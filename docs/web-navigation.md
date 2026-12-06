# Web navigation

Every page of the web app sits in one frame (`apps/web/src/components/shell`): a skip link, the sidebar and `<main id="contenu">`. Pages start with their own `h1`.

## Add a page to the sidebar

The sidebar reads a single config, `apps/web/src/lib/navigation.ts`. To add a page, add an entry to the right section:

```ts
{ label: "Mes pronostics", href: routes.myPredictions, icon: "target" },
```

- `label`: French, short; it is also the tooltip of the collapsed rail.
- `href`: from `lib/routes.ts`, never a path written by hand.
- `icon`: a name from `components/shell/nav-icon.tsx`. A new icon follows the design system set (24px grid, 2px rounded stroke).
- `hidden: true` keeps an entry out of the sidebar until its page exists. The sidebar never shows a dead link: remove the flag in the ticket that builds the page.

Who sees an entry is set per section with `audience`:

| Audience | Who | Sections today |
|---|---|---|
| `everyone` | anyone, signed in or not | Explorer |
| `signed-in` | any signed-in role | Mon espace |
| `admin` | admins only | Administration |

A section with no visible entry is left out with its heading. The audience only hides links: the API checks every request, and `src/proxy.ts` (rules in `lib/routes.ts`) refuses the page itself.

The current page is the entry with the longest `href` the path is equal to or below (`/admin/teams/42` is "Équipes"). `/` and `/admin` only match themselves.

## No flicker

- The session is read on the server (`lib/auth/server-user.ts`), so the first HTML already holds the right menu and account. The proxy renews an expired access token on every page first. Until the request-time part arrives, the static shell shows the public menu and keeps the room of the account block.
- The collapsed rail is stored in `localStorage` and restored by a script in `<head>` before the first paint (`components/shell/sidebar-collapse.ts`).

## Behaviour and accessibility

- From 1024px wide: a sticky sidebar, collapsible to an icon rail. In the rail, the words become tooltips shown on hover and on keyboard focus, and stay the links' accessible names.
- Below 1024px (phones, and a laptop at 200% zoom): a top bar with a "Menu" button opening a drawer (`<dialog>`): focus moves inside and Tab stays there, Escape or a click beside it closes, focus returns to the button, and the page behind does not scroll.
- One `<nav aria-label="Principale">`, sections under `h2` headings, current page marked with `aria-current="page"` and a thick bar (not only a color).
- Tests: `components/shell/*.test.tsx` (roles, current page, collapse, drawer, axe) and `lib/navigation.test.ts`.

## Signing in and moving between the site and the administration

- After signing in with no `?next=`, an admin lands on `/admin` and everyone else on the home page (`landingFor` in `lib/auth/return-path.ts`). A `?next=` on the site always wins.
- A signed-in user who opens `/login` or `/register` is sent by the proxy straight to that page, before anything renders.
- Public pages and admin pages share the same frame and session: no second sign-in. Every admin page starts with the "Espace administration" bar (`app/admin/layout.tsx`), with a link back to the public site.
- Shortcuts between the two views of the same thing: `AdminShortcut` ("Gérer ce tournoi") shows on a public page for admins only; the admin tournament page links to its public page once the tournament has started (drafts are not public).
- Signing out keeps the user on a public page, rendered again for a visitor, and leaves a page that needs an account for the home page. A toast confirms it.
