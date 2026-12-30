import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TOURNAMENT_SOURCES, type TournamentSource } from './source-types.js';

// The sources this server can read tournaments from
@Injectable()
export class SourceRegistry {
  constructor(
    @Inject(TOURNAMENT_SOURCES)
    private readonly sources: TournamentSource[],
  ) {}

  list() {
    return this.sources.map((s) => ({
      name: s.name,
      label: s.label,
      configured: s.configured(),
    }));
  }

  get(name: string) {
    const source = this.sources.find((s) => s.name === name);
    if (!source) throw new NotFoundException(`No import source ${name}`);
    return source;
  }

  // The public page of an event, for the link on its tournament page
  urlOf(name: string, ref: string) {
    return this.sources.find((s) => s.name === name)?.urlOf(ref) ?? null;
  }

  labelOf(name: string) {
    return this.sources.find((s) => s.name === name)?.label ?? name;
  }
}
