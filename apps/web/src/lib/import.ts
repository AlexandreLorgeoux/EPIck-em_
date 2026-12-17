// What the participant import (ticket #116) sends back, and the French
// sentence for each problem: the API names a code and its numbers, this says
// what happened and how to fix it (docs/CHARTE.md).

export interface ImportIssue {
  line?: number;
  path?: string;
  field?: string;
  code: string;
  message: string;
  params?: Record<string, string | number>;
}

export interface ImportSummary {
  teams: { created: number; reused: number };
  players: { created: number; reused: number };
  registrations: { created: number; updated: number };
}

export interface ImportRow {
  line?: number;
  path?: string;
  kind: "team" | "player";
  name: string;
  tag?: string;
  seed?: number;
  action: "create" | "reuse";
  registration: "create" | "update";
  players: {
    handle: string;
    substitute: boolean;
    action: "create" | "reuse";
    membership: "join" | "already_member";
  }[];
}

export interface ImportPreview {
  valid: boolean;
  issues: ImportIssue[];
  summary: ImportSummary | null;
  rows: ImportRow[];
}

export const MAX_IMPORT_CHARACTERS = 100_000;

// File.text() where the browser has it, a FileReader elsewhere
export const readText = (file: File) =>
  typeof file.text === "function"
    ? file.text()
    : new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });

export const importFormat = (fileName: string): "csv" | "json" =>
  fileName.toLowerCase().endsWith(".json") ? "json" : "csv";

// "Ligne 5" for a CSV file, "teams[2].players[0]" for a JSON one
export function whereText(issue: Pick<ImportIssue, "line" | "path">) {
  if (issue.line !== undefined) return `Ligne ${issue.line}`;
  if (issue.path) return issue.path;
  return "Fichier";
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

const COLUMNS =
  "team, tag, player, seed, substitute, role, et field:nom pour les réponses en plus";

// The sentence for one problem. Names of columns and keys stay as they are
// in the file: they are what the admin has to find there.
export function explainIssue(issue: ImportIssue): string {
  const p = issue.params ?? {};
  const field = issue.field ?? "";
  switch (issue.code) {
    case "file_empty":
      return "Le fichier est vide : ajoute au moins une équipe ou un joueur.";
    case "invalid_csv":
      return "Un guillemet n'est jamais refermé : ferme-le, ou double-le (\"\") s'il fait partie du texte.";
    case "invalid_json":
      return "Le fichier n'est pas un JSON valide ou n'a pas la bonne forme : vérifie les virgules, les guillemets et les accolades, et qu'il contient une liste « teams » ou « players ».";
    case "too_many_rows":
      return `Le fichier est trop long : ${p.max} lignes au plus. Découpe-le en plusieurs fichiers.`;
    case "unknown_column":
      return `La colonne « ${field} » n'existe pas. Colonnes acceptées : ${COLUMNS}.`;
    case "duplicate_column":
      return `La colonne « ${field} » est écrite deux fois : garde-en une seule.`;
    case "missing_column":
      return "Il manque la colonne « player » (ou « team ») : ajoute-la à la première ligne.";
    case "extra_cells":
      return "Cette ligne a plus de valeurs que l'en-tête n'a de colonnes : il y a peut-être une virgule en trop, ou un texte avec une virgule à mettre entre guillemets.";
    case "unknown_key":
      return `La clé « ${field} » n'existe pas : retire-la ou corrige son nom.`;
    case "name_missing":
      return field === "player"
        ? "Le pseudo du joueur est vide : écris-le, ou retire la ligne."
        : "Le nom de l'équipe est vide : écris-le, ou retire la ligne.";
    case "name_length":
      return `« ${field} » doit faire entre ${p.min} et ${p.max} caractères : il en a ${p.length}.`;
    case "tag_length":
      return `« tag » doit faire ${p.max} caractères au plus : raccourcis-le.`;
    case "role_length":
      return `« role » doit faire ${p.max} caractères au plus : raccourcis-le.`;
    case "seed_invalid":
      return `« seed » doit être un nombre entier de 1 à ${p.max}, par exemple 3. Laisse la case vide si l'équipe n'a pas de tête de série.`;
    case "seed_duplicate":
      return `La tête de série ${p.seed} est donnée à plusieurs inscrits : chacune ne va qu'à un seul.`;
    case "substitute_invalid":
      return "« substitute » doit valoir true ou false (ou oui / non) : corrige la valeur, ou laisse la case vide pour un titulaire.";
    case "field_key_invalid":
      return `« ${field} » n'est pas un nom de champ valable : utilise des lettres minuscules, des chiffres et des _, en commençant par une lettre (par exemple field:pays).`;
    case "field_value_invalid":
      return `La valeur de « ${field} » n'est pas valable : du texte ou un nombre, ${p.max ?? 200} caractères au plus.`;
    case "duplicate_team":
      return `L'équipe « ${p.name} » est écrite deux fois : garde-la une seule fois, avec tous ses joueurs.`;
    case "duplicate_player":
      return `Le joueur « ${p.handle} » est écrit deux fois : un joueur n'est que dans une équipe.`;
    case "conflicting_value":
      return `« ${field} » ne dit pas la même chose qu'à la ligne ${p.line} pour la même équipe : garde une seule valeur, ou laisse la case vide.`;
    case "wrong_kind":
      return p.tournament === "solo"
        ? "Ce tournoi se joue en solo : liste les joueurs seuls, sans équipe."
        : "Ce tournoi se joue par équipes : chaque joueur a besoin d'une équipe.";
    case "team_managed":
      return `L'équipe « ${p.name} » est gérée par son capitaine : elle ne se change pas par un fichier. Choisis un autre nom.`;
    case "player_has_account":
      return `« ${p.handle} » est le pseudo d'un joueur qui a un compte : il rejoint lui-même les équipes et les tournois. Choisis un autre pseudo.`;
    case "player_in_other_team":
      return `« ${p.handle} » est déjà dans l'équipe ${p.team} : un joueur n'est que dans une équipe à la fois. Retire-le de cette équipe d'abord.`;
    case "entry_not_active":
      return `« ${p.name} » a été retiré ou refusé dans ce tournoi : tu peux le réinscrire à la main depuis la liste des équipes.`;
    case "seed_taken":
      return `La tête de série ${p.seed} est déjà donnée à une autre équipe du tournoi : choisis-en une autre.`;
    case "roster_starters":
      return `L'équipe aurait ${plural(Number(p.starters), "titulaire")} : il en faut ${
        p.min === p.max ? p.min : `de ${p.min} à ${p.max}`
      }. Ajoute ou retire des joueurs, ou règle la taille des équipes dans « Inscriptions ».`;
    case "roster_substitutes":
      return `L'équipe aurait ${plural(Number(p.substitutes), "remplaçant")} : ${
        p.max ? `${p.max} au plus` : "ce tournoi n'en accepte pas"
      }. Retire des remplaçants, ou règle la taille des équipes dans « Inscriptions ».`;
    case "capacity_exceeded":
      return `Il n'y a plus de place : le tournoi en compte ${p.capacity} et elles sont prises. Augmente les places dans « Inscriptions », ou retire des lignes.`;
    default:
      return issue.message;
  }
}

export function summaryText(summary: ImportSummary) {
  const { teams, players, registrations } = summary;
  const parts = [];
  if (teams.created || teams.reused) {
    parts.push(
      `${plural(teams.created + teams.reused, "équipe")}${
        teams.reused
          ? ` (dont ${teams.reused} déjà connue${teams.reused > 1 ? "s" : ""})`
          : ""
      }`,
    );
  }
  parts.push(
    `${plural(players.created + players.reused, "joueur")}${
      players.reused
        ? ` (dont ${players.reused} déjà connu${players.reused > 1 ? "s" : ""})`
        : ""
    }`,
  );
  const { created, updated } = registrations;
  parts.push(
    `${created} nouvelle${created > 1 ? "s" : ""} inscription${created > 1 ? "s" : ""}, ${updated} inscription${updated > 1 ? "s" : ""} mise${updated > 1 ? "s" : ""} à jour`,
  );
  return parts.join(" · ");
}
