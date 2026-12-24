import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { setupOpenApi } from '../src/openapi.js';

// The DTO properties and the route summaries come from the Nest CLI
// plugin, which Vitest does not run: these tests check the routes, their
// tags and who may call them
describe('OpenAPI reference (e2e)', () => {
  let app: INestApplication<App>;
  let document: OpenAPIObject;

  const operation = (path: string, method: 'get' | 'post' | 'put') =>
    document.paths[path][method]!;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    setupOpenApi(app, '1.2.3');
    await app.init();
    document = (
      await request(app.getHttpServer()).get('/docs-json').expect(200)
    ).body as OpenAPIObject;
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves Swagger UI to anyone', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);
    expect(res.text).toContain('Oracup API');
  });

  it('names the API, its version and its session cookie', () => {
    expect(document.info).toMatchObject({
      title: 'Oracup API',
      version: '1.2.3',
    });
    expect(document.components?.securitySchemes).toEqual({
      cookie: { type: 'apiKey', in: 'cookie', name: 'access_token' },
    });
  });

  it('puts every route under a tag', () => {
    const untagged = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.values(item)
        .filter((o: { tags?: string[] }) => !o.tags?.length)
        .map(() => path),
    );
    expect(untagged).toEqual([]);
    expect(operation('/team-invites/{token}', 'get').tags).toEqual(['Teams']);
  });

  it('says who may call each route', () => {
    const list = operation('/tournaments', 'get');
    expect(list.description).toBe('Public.');
    expect(list.security).toEqual([]);

    const publish = operation('/tournaments/{id}/publish', 'post');
    expect(publish.description).toBe('Role: admin.');
    expect(publish.security).toBeUndefined();

    expect(operation('/me/player', 'post').description).toBe(
      'Signed-in users.',
    );
  });

  it('lists the live events of a tournament', () => {
    expect(operation('/tournaments/{id}/events', 'get').description).toBe(
      'Public.',
    );
  });
});
