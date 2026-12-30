import { Injectable } from '@nestjs/common';
import { SourceError } from '../source-error.js';
import type {
  SourceEntrant,
  SourceEvent,
  SourceGroup,
  SourcePhase,
  SourceRecordDraft,
  SourceTournamentSummary,
  TournamentSource,
} from '../source-types.js';
import { StartggApi } from './startgg-api.js';
import { parseStartggLink, startggUrl } from './startgg-link.js';
import {
  entrantOf,
  list,
  node,
  phaseFormat,
  setOf,
  text,
  tournamentSummary,
  venueOf,
  type Node,
} from './startgg-mapping.js';

// start.gg refuses heavy queries: pages stay small
const ENTRANTS_PER_PAGE = 50;
const SETS_PER_PAGE = 25;
const SEARCH_RESULTS = 8;
// Pages of one list, at most: the import stops there rather than loop on
const MAX_PAGES = 60;

const EVENT_FIELDS = `
  id name slug numEntrants startAt
  videogame { id name }
  phases { id name bracketType }`;
const TOURNAMENT_FIELDS = `
  id name slug startAt endAt city countryCode venueAddress
  events { ${EVENT_FIELDS} }`;

const BY_SLUG = `query ($slug: String!) { tournament(slug: $slug) { ${TOURNAMENT_FIELDS} } }`;
const BY_NAME = `query ($name: String!, $perPage: Int!) {
  tournaments(query: { perPage: $perPage, filter: { name: $name } }) {
    nodes { ${TOURNAMENT_FIELDS} }
  }
}`;
const EVENT = `query ($slug: String!) {
  event(slug: $slug) {
    ${EVENT_FIELDS}
    teamRosterSize { maxPlayers }
    tournament { name slug startAt endAt timezone city countryCode venueAddress }
  }
}`;
const ENTRANTS = `query ($slug: String!, $page: Int!, $perPage: Int!) {
  event(slug: $slug) {
    entrants(query: { page: $page, perPage: $perPage }) {
      pageInfo { totalPages }
      nodes {
        id name
        seeds { seedNum phase { id } }
        participants { id gamerTag player { id } }
      }
    }
  }
}`;
const GROUPS = `query ($phaseId: ID!, $page: Int!) {
  phase(id: $phaseId) {
    phaseGroups(query: { page: $page, perPage: 25 }) {
      pageInfo { totalPages }
      nodes { id displayIdentifier }
    }
  }
}`;
const SETS = `query ($groupId: ID!, $page: Int!, $perPage: Int!) {
  phaseGroup(id: $groupId) {
    sets(page: $page, perPage: $perPage, sortType: CALL_ORDER) {
      pageInfo { totalPages }
      nodes {
        id identifier round fullRoundText state winnerId
        slots {
          prereqId prereqType
          entrant { id }
          seed { seedNum }
          standing { stats { score { value } } }
        }
      }
    }
  }
}`;

const EVENT_REF = /^tournament\/[a-z0-9][a-z0-9-]*\/event\/[a-z0-9][a-z0-9-]*$/;

// The start.gg connector (ticket #143): public data only, read-only, with
// the token of the server. See docs/startgg-api-fields.md for the fields.
@Injectable()
export class StartggConnector implements TournamentSource {
  readonly name = 'startgg' as const;
  readonly label = 'start.gg';

  constructor(private readonly api: StartggApi) {}

  configured() {
    return this.api.configured();
  }

  urlOf(ref: string) {
    return startggUrl(ref);
  }

  async search(query: string): Promise<SourceTournamentSummary[]> {
    const link = parseStartggLink(query);
    if (link === 'foreign') {
      throw new SourceError('not_found', 'This link is not a start.gg link');
    }
    if (link) {
      const data = await this.api.query(BY_SLUG, { slug: link.tournament });
      const found = node(data.tournament);
      if (!found.slug) {
        throw new SourceError('not_found', 'start.gg has no such tournament');
      }
      return [tournamentSummary(found)];
    }
    const data = await this.api.query(BY_NAME, {
      name: query.trim(),
      perPage: SEARCH_RESULTS,
    });
    return list(node(data.tournaments).nodes).map(tournamentSummary);
  }

  async fetchEvent(ref: string): Promise<SourceEvent> {
    if (!EVENT_REF.test(ref)) {
      throw new SourceError('not_found', 'This is not a start.gg event');
    }
    const meta = node((await this.api.query(EVENT, { slug: ref })).event);
    const eventId = text(meta.id);
    if (!eventId)
      throw new SourceError('not_found', 'start.gg has no such event');
    const tournament = node(meta.tournament);

    const phasesRaw = list(meta.phases);
    const phaseIds = phasesRaw.map((p) => String(p.id));
    const records: SourceRecordDraft[] = [
      { entityType: 'event', externalId: eventId, payload: meta },
    ];

    const entrants: SourceEntrant[] = [];
    for await (const raw of this.pages(
      ENTRANTS,
      { slug: ref, perPage: ENTRANTS_PER_PAGE },
      (data) => node(node(data.event).entrants),
    )) {
      entrants.push(entrantOf(raw, phaseIds));
      records.push({
        entityType: 'entrant',
        externalId: String(raw.id),
        payload: raw,
      });
    }

    const phases: SourcePhase[] = [];
    for (const raw of phasesRaw) {
      const groups: SourceGroup[] = [];
      for await (const group of this.pages(
        GROUPS,
        { phaseId: raw.id },
        (data) => node(node(data.phase).phaseGroups),
      )) {
        const sets = [];
        for await (const set of this.pages(
          SETS,
          { groupId: group.id, perPage: SETS_PER_PAGE },
          (data) => node(node(data.phaseGroup).sets),
        )) {
          sets.push(setOf(set));
          records.push({
            entityType: 'set',
            externalId: String(set.id),
            payload: set,
          });
        }
        groups.push({
          id: String(group.id),
          name: String(group.displayIdentifier ?? group.id),
          sets,
        });
      }
      const format = phaseFormat(raw.bracketType);
      phases.push({
        id: String(raw.id),
        name: text(raw.name) ?? 'Phase',
        format,
        sourceFormat: text(raw.bracketType) ?? 'UNKNOWN',
        groups,
      });
    }

    const videogame = node(meta.videogame);
    const roster = Number(node(meta.teamRosterSize).maxPlayers);
    return {
      ref,
      name: text(meta.name) ?? ref,
      url: startggUrl(ref),
      game: text(videogame.id)
        ? { ref: text(videogame.id)!, name: text(videogame.name) ?? 'Jeu' }
        : null,
      tournament: {
        name: text(tournament.name) ?? ref,
        startsAt: seconds(tournament.startAt),
        endsAt: seconds(tournament.endAt),
        venue: venueOf(tournament),
        timezone:
          typeof tournament.timezone === 'string' ? tournament.timezone : null,
      },
      teamSize: roster > 1 ? roster : null,
      entrants,
      phases,
      records,
    };
  }

  // The nodes of a paginated list, page after page
  private async *pages(
    query: string,
    variables: Record<string, unknown>,
    connection: (data: Node) => Node,
  ) {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await this.api.query(query, { ...variables, page });
      const result = connection(data);
      yield* list(result.nodes);
      const total = Number(node(result.pageInfo).totalPages ?? 1);
      if (page >= total) return;
    }
    throw new SourceError('refused', 'The event is too large to import');
  }
}

const seconds = (value: unknown) =>
  typeof value === 'number' ? new Date(value * 1000) : null;
