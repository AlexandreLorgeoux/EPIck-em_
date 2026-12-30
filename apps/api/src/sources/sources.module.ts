import { Module } from '@nestjs/common';
import { SourceRegistry } from './source-registry.js';
import { TOURNAMENT_SOURCES } from './source-types.js';
import { StartggApi, StartggHttpApi } from './startgg/startgg-api.js';
import { StartggConnector } from './startgg/startgg.connector.js';

// To add a source: write a class that implements TournamentSource and list
// it in the factory below
@Module({
  providers: [
    { provide: StartggApi, useClass: StartggHttpApi },
    StartggConnector,
    {
      provide: TOURNAMENT_SOURCES,
      useFactory: (startgg: StartggConnector) => [startgg],
      inject: [StartggConnector],
    },
    SourceRegistry,
  ],
  exports: [SourceRegistry],
})
export class SourcesModule {}
