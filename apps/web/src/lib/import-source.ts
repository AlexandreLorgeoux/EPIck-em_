// An event found at another source (ticket #143), as the API shows it, and
// the words the web app uses for what the import cannot do

export interface SourceInfo {
  name: string;
  label: string;
  configured: boolean;
}

export interface SourcePhaseSummary {
  name: string;
  format: "single_elim" | "double_elim" | "round_robin" | "swiss" | "other";
  // The name the source gives the format
  sourceFormat: string;
  supported: boolean;
}

export interface SourceProblem {
  code: string;
  message: string;
  params?: Record<string, string | number>;
}

export interface SourceEventSummary {
  ref: string;
  name: string;
  game: string | null;
  entrants: number;
  startsAt: string | null;
  url: string;
  phases: SourcePhaseSummary[];
  importable: boolean;
  problems: SourceProblem[];
  imported: { id: string; slug: string } | null;
}

export interface SourceTournamentSummary {
  ref: string;
  name: string;
  url: string;
  startsAt: string | null;
  endsAt: string | null;
  venue: string | null;
  events: SourceEventSummary[];
}

export interface SourceImportResult {
  tournament: { id: string; slug: string; name: string };
  summary: {
    entrants: number;
    matches: number;
    results: number;
    upcoming: boolean;
  };
}

const FORMATS: Record<string, string> = {
  SINGLE_ELIMINATION: "élimination directe",
  DOUBLE_ELIMINATION: "double élimination",
  ROUND_ROBIN: "poules (toutes les équipes se rencontrent)",
  SWISS: "ronde suisse",
  EXHIBITION: "exhibition",
  CUSTOM_SCHEDULE: "planning libre",
  MATCHMAKING: "matchmaking",
  ELIMINATION_ROUNDS: "rondes d'élimination",
  RACE: "course",
  CIRCUIT: "circuit",
};

export const formatName = (sourceFormat: string) =>
  FORMATS[sourceFormat] ?? `format « ${sourceFormat} »`;

const IMPORTED_FORMATS =
  "Les formats importés sont l'élimination directe, la double élimination et les poules.";

// What is wrong with an event, in French, and what can be done about it
export function explainProblem({ code, params = {} }: SourceProblem): string {
  switch (code) {
    case "several_phases":
      return `L'événement compte ${params.count} phases : pour l'instant, seuls les événements d'une seule phase sont importés.`;
    case "unsupported_format":
      return `La phase « ${params.phase} » est en ${formatName(String(params.format))} : ce format n'est pas importé. ${IMPORTED_FORMATS}`;
    case "several_groups":
      return `La phase « ${params.phase} » a ${params.groups} arbres : un seul peut être importé.`;
    case "too_few_entrants":
      return params.max
        ? `L'événement compte ${params.entrants} inscrits : l'import en accepte ${params.max} au plus.`
        : "Il faut au moins 2 inscrits pour construire un arbre.";
    case "group_too_small":
      return `La poule ${params.group} a moins de 2 équipes : elle ne peut pas être importée.`;
    case "entrant_without_group":
      return `${params.entrants} inscrit(s) ne jouent dans aucune poule : l'événement n'est pas cohérent.`;
    case "unknown_structure":
      return `Le match « ${params.set} » ne correspond pas à l'arbre qu'Oracup construit à partir des têtes de série : l'arbre de la source est organisé autrement, il ne peut pas être importé.`;
    case "duplicate_set":
      return `Deux matchs de la source (dont « ${params.set} ») tombent au même endroit de l'arbre : l'événement ne peut pas être importé.`;
    default:
      return "Cet événement ne peut pas être importé.";
  }
}

export const phaseText = (phase: SourcePhaseSummary) =>
  `${phase.name} : ${formatName(phase.sourceFormat)}`;

export function summaryText(summary: SourceImportResult["summary"]) {
  if (summary.upcoming) {
    return `${summary.entrants} inscrits importés ; l'arbre n'existe pas encore chez la source, le tournoi est à venir`;
  }
  return `${summary.entrants} inscrits, ${summary.matches} matchs et ${summary.results} résultats importés`;
}
