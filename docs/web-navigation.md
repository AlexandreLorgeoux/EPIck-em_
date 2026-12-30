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

| Audience    | Who                      | Sections today |
| ----------- | ------------------------ | -------------- |
| `everyone`  | anyone, signed in or not | Explorer       |
| `signed-in` | any signed-in role       | Mon espace     |
| `admin`     | admins only              | Administration |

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
- One account, three profiles (#112): the account block at the bottom of the sidebar shows the profile in use and offers to move to the other enabled ones ("Passer en Joueur", "Passer en Administrateur"). A spectator without the admin profile gets a link to enable it on the profile page. Moving from an admin page to a profile that cannot open it sends the user to that profile's landing page (`landingFor`).
- Signing out keeps the user on a public page, rendered again for a visitor, and leaves a page that needs an account for the home page. A toast confirms it.

## Public pages

- Home (`app/(site)/page.tsx`): matches live, the next ones by start time, the running tournaments with their live count, then the finished ones with their winner. Built from the cached public reads (`lib/api/public-feed.ts`).
- Intro film (#135, `components/intro/intro-film.tsx`): over the home page on the first visit only, a 20-second film (`public/oracup-film.mp4`) in a `<dialog>`. It starts with sound, or muted when the browser refuses sound before the visitor has used the page; a button turns the sound on and off. A click on the film, "Passer", Escape or its end close it, and `localStorage` (`oc-intro-film`) remembers it for this browser. "Revoir le film", on the home page, shows it again. With reduced motion, or when the browser blocks autoplay, it waits for "Lire le film". A film that fails to load closes by itself and is tried again on the next visit. The film has no speech; a text for screen readers says what it shows.
- A tournament has one page per tab, so a link opens the right one: Aperçu (`/tournaments/<slug>`), Arbre (`/bracket`), Classement (`/leaderboard`). The layout holds the header and the tabs; the header shows the one action that matters now (`mainAction` in `lib/matches.ts`): Pronostiquer, Voir le direct, Voir les résultats or Voir l'arbre.
- Aperçu: live, next and last matches, kept up to date by the live events, in place, with changes said politely to screen readers.
- Tournois (`/tournaments`): list filtered by état (`Tous`, `À venir`, `En cours`, `Terminés`, URL `?status=published|running|finished`) and by game (URL `?game=<id>`), so a filtered list can be shared. A tournament without a start date shows "date à annoncer". Loading, empty and error states are explicit; checked at 390 px and with axe.
- Classement (`/tournaments/<slug>/leaderboard`): semantic table of the tournament's predictors, ranked by points and correct picks, refreshed from its live events and announced politely. A signed-in user's own row is marked "(toi)" with `aria-current`, and when it falls outside the visible page it is added in the table footer with a sentence naming their place first. An empty ranking says so in French. Checked with axe and at 390 px, where the four columns fit without horizontal scrolling (#109).
- Live dashboard (#120): `/live`, "Dashboard en direct" in the sidebar, public. One card per running tournament: its live matches, its last three results, the top five of each group's standings (round robin, Swiss, FFA) and the top five predictors. Each card follows its tournament's live events and says its changes politely, named after the tournament; the list itself is read again every minute, so a tournament that starts or ends appears or goes. With no running tournament, it says so and shows the next matches. "Plein écran" (where the browser allows it) projects the dashboard alone, with larger text; it has no admin control. The page is global: a per-tournament view is left for later.
- `MatchCard` (`components/match`) is the one card for a match in a list: where it is played, its state (LIVE badge, relative start time, Terminé), one row per team with its score, the winner marked in words. The bracket tab keeps its own tree and table views.
- Prediction board (`components/predictions/prediction-board.tsx`, in the bracket tab): a signed-in user predicts each open match or edits their pick; a visitor is asked to sign in, and someone with no prediction sees the match states. An admin who owns the tournament sees why they cannot predict and no "Pronostiquer" or "Modifier" button, while the match states stay visible (#108).
- Animations (#137, `lib/motion.ts`): the page shows its final state at once and a short movement plays over it, never with reduced motion. In the bracket, the dot of the prediction goes to the picked team, then to "Mon pronostic"; a result that comes live stamps its badge, with more for an exact score ("Score exact !") and a plain fade for a wrong pick. It waits until the match is on screen, and plays once: not on a reload, nor after a correction. In a tournament's ranking, the rows slide, the user's points count up and their row says the places gained: live, and when the ranking opens, from the place last seen on this device (`localStorage`, `oc-seen-place:<user id>:<tournament id>`).
- Recap (#137, `components/predictions/results-recap.tsx`): "Pendant ton absence", on the home page, says once what the predictions resolved since the last visit earned. `localStorage` (`oc-seen-results:<user id>`) remembers the results seen and the overall rank for this device; results shown in the bracket or in "Mes pronostics" count as seen. Nothing on a first visit or when no predicted match ended.
- "Mes pronostics": `/me/predictions` (signed-in only, rule in `lib/routes.ts`) lists every prediction by tournament, newest first, with points, rank and a status filter; open ones link to where they can still change. The same view, for one tournament, is its "Mes pronostics" tab (`/tournaments/<slug>/predictions`), shown to signed-in users. Pending predictions update live.
- Loading states are skeletons the size of the content (`components/skeleton.tsx`), with a status sentence for screen readers.

## Registration (#107)

- Inscription (`/tournaments/<slug>/registration`, a tab of every public tournament, one more than Aperçu, Arbre and Classement): the rules in words (places taken, direct or validated, team size), whether registration is open or why it closed, then what the signed-in player can do. A captain registers their team (disabled, with the reason, while the roster does not fit; a roster error from the API shows next to the team); a solo player registers alone; each entry shows its status in words and can be withdrawn after a confirmation. A visitor is asked to sign in, a spectator to create a player profile. `?invitation=<token>` carries the invitation of an invite-only tournament.
- Admin tournament page: "Publier le tournoi" for a draft; then "Inscriptions" (`app/admin/tournaments/[id]/registration-admin.tsx`): the settings form (places, access, validation, team size), the entries with "Accepter" and "Refuser" for the pending ones (refusing asks first), and the invitations of an invite-only tournament (from the list of teams or players, or a single-use link to copy).
- Importer des participants (admin tournament page, before the teams): choose a CSV or JSON file (read in the browser, 100,000 characters at most), "Vérifier le fichier", then either the problems (one card per problem with its line or path, in French) or what will be created or updated, with "Confirmer l'import" (asked again) and "Annuler". Only the owner of the tournament sees the form; the format is shown in the page and in [import-participants.md](./import-participants.md).
- Importer des résultats (admin results page, under "Prochaine ronde"): the same steps as the participant import, with the file chosen, the check ("Vérifier le fichier"), then the problems (one card per problem with its line or path, in French) or each change as it will be made (the teams, the score, the winner, and the correction of an earlier version with its reason), and "Confirmer l'import" (asked again) or "Annuler". Only the owner of the tournament sees the form; after an import the bracket is read again. The format is in [import-results.md](./import-results.md).
- Importer de start.gg (`/admin/tournaments/import`, button on the tournaments list): a field for a start.gg link or a name (3 characters at least), "Rechercher", then each tournament found with a text link to its source page (new tab) and its events (game, entrants, phases and their format). "Importer <événement>" builds the tournament and opens its admin page; an event whose format is not imported shows why, in French, and its button is disabled; an event already imported links to its tournament. Without the server's access key the page says the import is not configured. An imported tournament shows a note on its admin page (no participants, bracket or results form, only the scoring), "Tournoi importé de start.gg" under its public title, and no registration. See [import-startgg.md](./import-startgg.md).
- The tournament list groups tournaments open for registration under "Inscriptions ouvertes"; the header's main action is "S'inscrire" while there is no bracket.

## Admin tournament pages (#115)

- Both admin pages of a tournament, the setup (`/admin/tournaments/<id>`) and the results (`/admin/tournaments/<id>/results`), start with the same "Administration du tournoi" bar (`tournament-admin-nav.tsx`): Configuration, Participants, Barème, then Arbre before the bracket exists, or Horaires and Résultats once it does. Sections are anchors on the setup page (`#participants`, `#bareme`, `#arbre`, `#horaires`); the page in use is marked with `aria-current`.
- "Prochaine étape" (`next-step.tsx`) shows the status in words and the one thing to do next: publish a draft, add teams until there are 2, go to the bracket to start it, enter the results while it runs. Finishing is not an action: the last result does it, and a finished tournament offers a correction.
- Actions that cannot be undone ask first, in place, and say what they change (`ConfirmAction`): removing a team (its registration goes, the waiting list moves up) and deleting the tournament (before the bracket only; a published one loses its registrations, invitations and public page). A started tournament cannot be deleted: its results and predictions are kept. There is no archive yet.
- Refusals from the server are toasts in French (`lib/forms/explain.ts`), including a team or a tournament that no longer exists.
- "Mon espace joueur" shows each entry's status (including "Refusée par l'organisateur"), the invitations that wait for the player or their team, and links to manage the entry.

## Admin players and teams (#108)

- Players and teams are created by the players from their player space, or by an import of participants; the admin pages no longer offer a creation form or button and say where they come from. An admin can still list them, edit a pseudo, a team name or tag, choose a captain, manage a team's roster, and delete a player or a team. The admin home describes each page that way.
- The removed admin creation pages (`/admin/players/new`, `/admin/teams/new`) and routes (`POST /players`, `POST /teams`) are gone.

## Duplicating a tournament (#114)

- "Dupliquer le tournoi", at the bottom of the admin tournament page (`tournament-duplicate.tsx`), whatever its status: says what the copy keeps (settings, points, bracket format) and leaves (dates, participants, results, predictions), asks for its name ("Copie de …" by default), then opens the new draft. Only the owner sees the form; other admins read who may copy it.
- On a draft copied from another tournament, the bracket form starts from the source's stages (`GET /tournaments/:id/bracket/plan`, `bracket-plan.ts`): format, best-of, groups and points, Swiss rounds, FFA lobbies and cuts, final stage. A sentence names the source; hand placements of a final stage are drawn again. If the plan cannot be read, the form keeps its defaults.

## Pages of the sidebar (#87)

- Classements (`/leaderboards`, public): the overall ranking from `GET /leaderboard`. A signed-in user's place is written above the table ("Tu es 12e sur 40 avec 18 points."), and their row, marked "(toi)" with `aria-current`, comes first in the table when it is on another page: nobody scrolls to find it.
- Mon espace (`/me/...`) needs an account: `accessRules` sends a visitor to the login page and back.
  - Mes tournois (`/me/tournaments`): every tournament the user predicted in, read from `GET /me/predictions`, with their place (`me` of the tournament leaderboard), points and number of predictions. A ranking that fails to load does not hide the tournament.
  - Mon espace joueur (`/me/player`): from `GET /me/player`. A spectator reads a short explanation and a form for a player handle ("Devenir joueur"); the API errors (handle taken, too short or too long) show next to the field in French. After the profile is created, the session is refreshed so the role reaches the sidebar, and the page shows the player's teams (captain, starter or substitute, in words) and registrations with their status in words. Team requests and invitations arrive with #106.
  - Équipes: a player with no team sees a form to create one (they become its captain) and a search to ask a captain to let them in; "Mes demandes" shows each request with the captain's answer in words and lets the player take a pending one back. A player in a team sees a link to it instead.
  - Mon équipe (`/me/teams/<id>`): the roster in words (captain, starter, substitute). The captain also marks substitutes, names a new captain or removes a member (each after a confirmation), answers the join requests, and makes, copies and revokes invitation links; a member only reads and can leave. Not a table: a card per member, so it holds at 390px.
  - Invitation (`/join/<token>`, signed-in only: a visitor signs in, then comes back): shows the team and its captain, and joins only after the player confirms. An expired or revoked link is explained in French.
  - Mon profil (`/me/profile`): the three profiles with the one in use, a switch to the other enabled ones, and the one-time password form that enables the admin profile; then name and email, a form for the display name and one for the password, which needs the current one. API errors show next to the field in French (`lib/forms/explain.ts`). After a new name or profile, the session is refreshed so the sidebar shows it at once.
