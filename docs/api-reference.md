# API reference

The API describes itself with OpenAPI (ticket #22), read from its controllers and DTOs by `@nestjs/swagger`.

- **Swagger UI**: `/docs` on the API (`http://localhost:4000/docs` in development), or `/api/docs` through the web app's proxy. "Try it out" sends requests to the server picked at the top: `/` on the API itself, `/api` through the web app. Routes that need a session use the `access_token` cookie set by `POST /auth/login`.
- **OpenAPI JSON**: `/docs-json`, and a copy in [openapi.json](./openapi.json) for reading without running the API.

## What the document says

- Routes are grouped by tag from their first path segment (`apps/api/src/openapi.ts`): Auth, Tournaments, Matches, Predictions, Questions, Leaderboards, Teams, Player space, Players, Games, Users.
- Each route starts its description with who may call it, read from `@Public` and `@Roles`: `Public.` (no cookie needed), `Role: admin.`, or `Signed-in users.`. The server checks it; the document only repeats it.
- Bodies come from the DTOs: types, required fields and limits from class-validator, and descriptions and examples from JSDoc comments (`/** ... @example ... */`), added at build time by the Nest CLI plugin (`apps/api/nest-cli.json`). A route's JSDoc comment becomes its summary.
- The Sprint 5 bodies have examples: registration, invitations and decisions, imports, team roster, player space, profiles and tournament creation. Values are fictitious.
- Errors are not listed per route: they come as `{ statusCode, message }`, with `errors` per field on a 400 (see the description at the top of the document).

## Keeping it up to date

After changing a route or a DTO, regenerate the copy and commit it:

```sh
npm run openapi -w apps/api
```

It builds the API and writes `docs/openapi.json` from the built app in preview mode, without a database. Prettier leaves the file as written. To document a field, write a JSDoc comment on it, with `@example` for a value; use `@ApiProperty({ example })` only when the example cannot be written in a comment (a file with line breaks). The e2e test `test/openapi.e2e-spec.ts` checks the tags and the access notes.
