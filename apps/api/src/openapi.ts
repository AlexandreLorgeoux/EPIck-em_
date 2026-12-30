import type { INestApplication, Type } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { ACCESS_COOKIE } from './auth/auth.config.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './auth/roles.decorator.js';

// Where Swagger UI is served; the JSON is at /docs-json
export const DOCS_PATH = 'docs';

// Tag of each first path segment, in the order Swagger UI lists them
const TAGS: [segment: string, tag: string, description: string][] = [
  ['auth', 'Auth', 'Sign-up, sign-in, session and profiles'],
  [
    'tournaments',
    'Tournaments',
    'Tournaments, brackets, registration, imports',
  ],
  ['matches', 'Matches', 'Results, corrections and schedule of a match'],
  ['predictions', 'Predictions', 'Predictions of the signed-in user'],
  ['questions', 'Questions', "Pick'em questions and their answers"],
  ['leaderboard', 'Leaderboards', 'Overall ranking of predictors'],
  ['teams', 'Teams', 'Teams and their rosters'],
  ['team-invites', 'Teams', ''],
  ['me', 'Player space', 'The signed-in player, their teams and requests'],
  ['players', 'Players', 'Players, for admins'],
  ['games', 'Games', 'Games and their round statistics'],
  ['users', 'Users', 'Accounts, for admins'],
];

const DESCRIPTION = `API of Oracup (EPIck'em): tournaments, live predictions and rankings.

Every route needs a signed-in user unless it says **Public**; some need a role,
given at the start of their description. The session is the \`${ACCESS_COOKIE}\`
cookie set by \`POST /auth/login\`. Errors come as \`{ statusCode, message }\`,
plus \`errors\` per field on a 400. Live updates are server-sent events on
\`GET /tournaments/{id}/events\`.`;

/**
 * The OpenAPI document of the API, read from the controllers and DTOs.
 * The Nest CLI plugin (nest-cli.json) adds the DTO properties and their
 * examples at build time; without it (tests) the routes are still listed.
 */
export function buildOpenApi(app: INestApplication, version: string) {
  const config = new DocumentBuilder()
    .setTitle('Oracup API')
    .setDescription(DESCRIPTION)
    .setVersion(version)
    // Swagger UI is reached on the API itself, or through the web app's
    // /api proxy: "Try it out" sends its requests to the one chosen
    .addServer('/', 'The API, directly')
    .addServer('/api', "Through the web app's /api proxy")
    .addCookieAuth(ACCESS_COOKIE)
    .addSecurityRequirements('cookie')
    .build();
  for (const [, name, description] of TAGS) {
    if (description) (config.tags ??= []).push({ name, description });
  }
  const document = SwaggerModule.createDocument(app, config);
  return withAccess(withTags(document), accessByOperation(app));
}

export function setupOpenApi(app: INestApplication, version: string) {
  SwaggerModule.setup(DOCS_PATH, app, () => buildOpenApi(app, version), {
    customSiteTitle: 'Oracup API',
  });
}

// Every operation under the tag of its first path segment
function withTags(document: OpenAPIObject) {
  for (const [path, item] of Object.entries(document.paths)) {
    const segment = path.split('/')[1];
    const tag = TAGS.find(([s]) => s === segment)?.[1];
    for (const operation of operations(item)) {
      if (tag) operation.tags = [tag];
    }
  }
  return document;
}

type Access = { isPublic: boolean; roles: string[] };

// "Controller_method", the default operation id, to who may call it, read
// from @Public and @Roles on the method or its controller
function accessByOperation(app: INestApplication) {
  const access = new Map<string, Access>();
  for (const module of app.get(ModulesContainer).values()) {
    for (const wrapper of module.controllers.values()) {
      const controller = wrapper.metatype as Type | null;
      if (!controller) continue;
      const methods = Object.getOwnPropertyNames(controller.prototype).filter(
        (name) => name !== 'constructor',
      );
      for (const method of methods) {
        const handler = controller.prototype[method] as object;
        const read = <T>(key: string) =>
          (Reflect.getMetadata(key, handler) ??
            Reflect.getMetadata(key, controller)) as T | undefined;
        access.set(`${controller.name}_${method}`, {
          isPublic: read<boolean>(IS_PUBLIC_KEY) ?? false,
          roles: read<string[]>(ROLES_KEY) ?? [],
        });
      }
    }
  }
  return access;
}

// Public routes need no cookie; the others say which role they need
function withAccess(document: OpenAPIObject, access: Map<string, Access>) {
  for (const item of Object.values(document.paths)) {
    for (const operation of operations(item)) {
      const rule = access.get(operation.operationId ?? '');
      if (!rule) continue;
      const who = rule.isPublic
        ? 'Public.'
        : rule.roles.length
          ? `Role: ${rule.roles.join(' or ')}.`
          : 'Signed-in users.';
      if (rule.isPublic) operation.security = [];
      operation.description = [who, operation.description]
        .filter(Boolean)
        .join(' ');
    }
  }
  return document;
}

const METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;

const operations = (item: OpenAPIObject['paths'][string]) =>
  METHODS.flatMap((method) => (item[method] ? [item[method]] : []));
