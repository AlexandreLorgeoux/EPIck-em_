// What the results import (ticket #117) sends back, and the French sentence
// for each problem. The API names a code and its numbers, and for what the
// normal way of entering a result refused (`rejected`) it gives that way's
// own words, which this explains like every other form does.
import { explainFieldError, explainMessage } from "@/lib/forms/explain";

export interface ResultIssue {
  line?: number;
  path?: string;
  field?: string;
  code: string;
  message: string;
  params?: Record<string, string | number>;
}

export interface ResultChange {
  line?: number;
  path?: string;
  matchId: string;
  stage: number;
  bracket: string;
  round: number;
  match: number;
  label: string;
  teams: (string | null)[];
  scores: [number, number];
  winnerSlot: 1 | 2 | null;
  change: "record" | "correct";
  previous: { version: number; scores: [number, number] } | null;
  reason?: string;
}

export interface ResultSummary {
  results: number;
  recorded: number;
  corrected: number;
}

export interface ResultPlan {
  valid: boolean;
  issues: ResultIssue[];
  summary: ResultSummary | null;
  changes: ResultChange[];
}

const COLUMNS = "stage, bracket, round, match, score1, score2, winner, reason";

// The names the admin finds in the file, for the API's own messages
const labels: Record<string, string> = {
  scores: "Scores",
  winner: "winner",
  reason: "reason",
  rounds: "rounds",
  stage: "stage",
  round: "round",
  match: "match",
};

export function explainResultIssue(issue: ResultIssue): string {
  const p = issue.params ?? {};
  const field = issue.field ?? "";
  switch (issue.code) {
    case "file_empty":
      return "Le fichier est vide : ajoute au moins un résultat.";
    case "invalid_csv":
      return "Un guillemet n'est jamais refermé : ferme-le, ou double-le (\"\") s'il fait partie du texte.";
    case "invalid_json":
      return "Le fichier n'est pas un JSON valide ou n'a pas la bonne forme : vérifie les virgules et les accolades, et qu'il contient une liste « results ».";
    case "too_many_rows":
      return `Le fichier est trop long : ${p.max} résultats au plus. Découpe-le en plusieurs fichiers.`;
    case "unknown_column":
      return `La colonne « ${field} » n'existe pas. Colonnes acceptées : ${COLUMNS}.`;
    case "duplicate_column":
      return `La colonne « ${field} » est écrite deux fois : garde-en une seule.`;
    case "missing_column":
      return `Il manque la colonne « ${field} » : ajoute-la à la première ligne.`;
    case "extra_cells":
      return "Cette ligne a plus de valeurs que l'en-tête n'a de colonnes : il y a peut-être une virgule en trop, ou un texte avec une virgule à mettre entre guillemets.";
    case "unknown_key":
      return `La clé « ${field} » n'existe pas : retire-la ou corrige son nom.`;
    case "number_invalid":
      return `« ${field} » doit être un nombre entier de ${p.min} à ${p.max}, par exemple 2.`;
    case "bracket_invalid":
      return "« bracket » doit valoir winners, losers ou grand_final (ou rester vide pour le tableau principal).";
    case "winner_invalid":
      return "« winner » doit valoir 1, 2 ou draw (égalité), ou rester vide : le plus haut score gagne alors.";
    case "reason_length":
      return `« reason » doit faire entre ${p.min} et ${p.max} caractères : explique en quelques mots pourquoi le résultat change.`;
    case "rounds_invalid":
      return "« rounds » doit être une liste d'au moins une manche, chacune avec ses deux scores.";
    case "stat_invalid":
      return "Une statistique a besoin d'un nom (« stat ») et d'une valeur, et d'une équipe (« slot » 1 ou 2) ou d'un joueur (« player ») quand elle en concerne une.";
    case "duplicate_row":
      return `Ce match est déjà écrit à la ligne ${p.first} : une seule ligne par match.`;
    case "unknown_match":
      return `Aucun match à l'étape ${p.stage}, tableau ${p.bracket}, tour ${p.round}, match ${p.match} : vérifie ces numéros sur la page de l'arbre.`;
    case "unknown_stat":
      return `Le jeu n'a pas de statistique « ${p.stat} » : écris son nom comme dans la page du jeu.`;
    case "unknown_player":
      return `Aucun joueur n'a le pseudo « ${p.handle} » : vérifie son orthographe.`;
    case "unchanged":
      return `${p.label} a déjà ce résultat (version ${p.version}) : retire la ligne, ou change le score en donnant une raison.`;
    case "not_ready":
      return "Ce match ne peut pas encore être joué : ses équipes dépendent de matchs sans résultat. Ajoute leurs résultats au fichier, ou saisis-les d'abord.";
    default: {
      // What the normal way of entering a result refused, in French
      const onField = explainFieldError(field, issue.message, { labels });
      return onField !== issue.message
        ? onField
        : explainMessage(issue.message);
    }
  }
}

export function resultSummaryText({
  results,
  recorded,
  corrected,
}: ResultSummary) {
  return `${results} résultat${results > 1 ? "s" : ""} : ${recorded} nouveau${recorded > 1 ? "x" : ""}, ${corrected} correction${corrected > 1 ? "s" : ""}`;
}

export function scoreText(scores: [number, number]) {
  return `${scores[0]} – ${scores[1]}`;
}
