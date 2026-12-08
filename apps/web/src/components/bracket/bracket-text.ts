import type {
  Bracket,
  BracketMatch,
  BracketRound,
  BracketSide,
  BracketSlot,
  MatchState,
  PointsScale,
  StandingTiebreak,
} from "@/lib/api/models";

// Name of a round from its distance to the final: "Finale", "Demi-finales"
export function roundName(round: number, rounds: number) {
  const fromFinal = rounds - round;
  if (fromFinal === 0) return "Finale";
  if (fromFinal === 1) return "Demi-finales";
  if (fromFinal === 2) return "Quarts de finale";
  return `Tour ${round}`;
}

const SIDE_NAMES: Record<BracketSide, string> = {
  winners: "Tableau des gagnants",
  losers: "Tableau des perdants",
  grand_final: "Grande finale",
};

// "Tableau des perdants": only double elimination has several sides
export const sideName = (side: BracketSide) => SIDE_NAMES[side];

export const isDoubleElimination = (bracket: Bracket) =>
  bracket.stage.format === "double_elim";

export const isRoundRobin = (bracket: Bracket) =>
  bracket.stage.format === "round_robin";

export const isSwiss = (bracket: Bracket) => bracket.stage.format === "swiss";

export const isFfa = (bracket: Bracket) => bracket.stage.format === "ffa";

// Rounds a Swiss or FFA stage plays in all, null for other formats
export const totalRounds = (bracket: Bracket) =>
  isSwiss(bracket)
    ? bracket.stage.swissRounds
    : (bracket.stage.ffa?.rounds ?? null);

// Swiss or FFA: the round to make next, null when every round is made. It
// can be made once every match of the round before is decided.
export function nextRound(bracket: Bracket) {
  const total = totalRounds(bracket);
  if (total === null) return null;
  const last = bracket.rounds.at(-1);
  if (!last || last.round >= total) return null;
  return {
    round: last.round + 1,
    left: last.matches.filter((m) => m.state !== "decided").length,
  };
}

// Name of a round inside its side of the bracket: "Demi-finales" in the
// winners bracket, "Tour 2" or "Finale" in the losers bracket, "Revanche"
// for the second grand final
export function roundInSide(bracket: Bracket, entry: BracketRound) {
  // Every team plays once per round: a round is a matchday
  if (isRoundRobin(bracket)) return `Journée ${entry.round}`;
  if (isSwiss(bracket)) return `Ronde ${entry.round}`;
  if (isFfa(bracket)) return `Manche ${entry.round}`;
  if (entry.bracket === "grand_final") {
    return entry.round === 1 ? "Grande finale" : "Revanche";
  }
  const rounds = bracket.rounds.filter(
    (r) => r.bracket === entry.bracket,
  ).length;
  if (entry.bracket === "losers") {
    return entry.round === rounds ? "Finale" : `Tour ${entry.round}`;
  }
  return roundName(entry.round, rounds);
}

// Full name of a round, readable on its own: "Demi-finales" in single
// elimination, "Tableau des perdants : tour 2" in double elimination
export function roundTitle(bracket: Bracket, entry: BracketRound) {
  const name = roundInSide(bracket, entry);
  if (!isDoubleElimination(bracket)) return name;
  if (entry.bracket === "grand_final") {
    return entry.round === 1 ? name : "Grande finale : revanche";
  }
  return `${sideName(entry.bracket)} : ${name.toLowerCase()}`;
}

// Where a team goes next, as in "passe en demi-finale"
function nextStage(round: number, rounds: number) {
  const fromFinal = rounds - round;
  if (fromFinal === 0) return "en finale";
  if (fromFinal === 1) return "en demi-finale";
  if (fromFinal === 2) return "en quart de finale";
  return `au tour ${round}`;
}

const isBye = (match: BracketMatch) =>
  match.slots.some((slot) => slot.state === "bye");

// Whether a result can be entered or corrected now
export const isPlayable = (match: BracketMatch) =>
  !isBye(match) && match.slots.every((slot) => slot.state === "assigned");

// The state of a match in words, so it never relies on color
export function matchStatus(match: BracketMatch): string {
  if (isBye(match)) return "Sans adversaire";
  const states: Record<MatchState, string> = {
    pending: isPlayable(match) ? "À jouer" : "En attente des équipes",
    decided: "Terminé",
    stale: "À corriger : les équipes ont changé",
    conflict: "Résultat incohérent : à corriger",
    void: "Annulé",
    skipped:
      "Pas nécessaire : le tableau des gagnants a gagné la grande finale",
  };
  return states[match.state];
}

export const needsAttention = (match: BracketMatch) =>
  match.state === "stale" || match.state === "conflict";

/**
 * One sentence for screen readers after a result is saved: where the
 * winner goes, and which later matches now need a correction. One message
 * per save, never one per changed match, so the user is not flooded.
 */
export function announceResult(bracket: Bracket, matchId: string): string {
  const located = bracket.rounds
    .flatMap((entry) => entry.matches.map((match) => ({ entry, match })))
    .find(({ match }) => match.id === matchId);
  if (!located) return "Résultat enregistré.";
  const { entry, match } = located;
  const winner = match.slots.find((slot) => slot.winner)?.team?.name;
  const loser = match.slots.find((slot) => slot.team && !slot.winner)?.team
    ?.name;

  let sentence: string;
  if (isFfa(bracket)) {
    sentence = winner
      ? `${winner} gagne ${match.label}.`
      : `Résultat de ${match.label} enregistré.`;
  } else if (isRoundRobin(bracket) || isSwiss(bracket)) {
    const [first, second] = match.slots.map((slot) => slot.team?.name);
    const group = match.group ? ` dans le groupe ${match.group.name}` : "";
    // The winner's score first: "Alpha bat Charlie 2 – 0"
    const scores = [...match.slots]
      .sort((a, b) => Number(b.winner) - Number(a.winner))
      .map((slot) => slot.score ?? 0)
      .join(" – ");
    sentence = winner
      ? `${winner} bat ${loser} ${scores}${group}.`
      : `Match nul entre ${first} et ${second}, ${scores}${group}.`;
  } else if (!winner) {
    sentence = `Résultat de ${match.label} enregistré.`;
  } else if (!isDoubleElimination(bracket)) {
    const rounds = bracket.rounds.length;
    sentence =
      entry.round === rounds
        ? `${winner} gagne la finale et remporte le tournoi.`
        : `${winner} gagne ${match.label} et passe ${nextStage(entry.round + 1, rounds)}.`;
  } else if (entry.bracket === "grand_final") {
    const name = entry.round === 1 ? "la grande finale" : "la revanche";
    const reset = resetOf(bracket);
    sentence =
      championOf(bracket) === winner
        ? `${winner} gagne ${name} et remporte le tournoi.`
        : `${winner} gagne ${name} : revanche en ${reset?.label}.`;
  } else {
    sentence = `${winner} gagne ${match.label} et joue ${match.winnerTo?.label}`;
    if (loser && match.loserTo) {
      sentence += ` ; ${loser} passe dans le tableau des perdants (${match.loserTo.label})`;
    } else if (loser) {
      sentence += ` ; ${loser} est éliminé`;
    }
    sentence += ".";
  }

  const toFix = bracket.rounds
    .flatMap((r) => r.matches)
    .filter(needsAttention)
    .map((m) => m.label);
  if (toFix.length === 1) {
    sentence += ` ${toFix[0]} est à corriger : ses équipes ont changé.`;
  } else if (toFix.length > 1) {
    sentence += ` ${toFix.length} matchs sont à corriger : ${toFix.join(", ")}.`;
  }
  return sentence;
}

// The second grand final, played if the losers bracket side wins the first
const resetOf = (bracket: Bracket) =>
  bracket.rounds.find((r) => r.bracket === "grand_final" && r.round === 2)
    ?.matches[0] ?? null;

const winnerName = (match: BracketMatch | undefined) =>
  match?.state === "decided"
    ? (match.slots.find((slot) => slot.winner)?.team?.name ?? null)
    : null;

// The team that won the tournament, once it is decided: the final, or in
// double elimination the grand final, or its reset when it is played
export function championOf(bracket: Bracket): string | null {
  // A stage before the last one only says who goes through
  if (bracket.stage.position < bracket.stages.length) return null;
  // A round robin of one group, or a Swiss or FFA stage: the leader, once
  // every match is played (every round made, for a Swiss or FFA stage)
  if (isRoundRobin(bracket) || isSwiss(bracket) || isFfa(bracket)) {
    const done =
      bracket.rounds
        .flatMap((r) => r.matches)
        .every((m) => m.state === "decided") &&
      (isRoundRobin(bracket) || bracket.rounds.length === totalRounds(bracket));
    return bracket.groups.length === 1 && done
      ? (bracket.groups[0].standings[0]?.team?.name ?? null)
      : null;
  }
  const grandFinal = bracket.rounds.find(
    (r) => r.bracket === "grand_final" && r.round === 1,
  )?.matches[0];
  if (!grandFinal) return winnerName(bracket.rounds.at(-1)?.matches[0]);
  const reset = resetOf(bracket);
  if (!reset || reset.state === "skipped") return winnerName(grandFinal);
  return winnerName(reset);
}

// "1er", "2e", "3e"...
export const ordinal = (rank: number) => (rank === 1 ? "1er" : `${rank}e`);

// A place in an FFA lobby, a feminine word: "1re", "2e"...
export const placeName = (place: number) => (place === 1 ? "1re" : `${place}e`);

// Where a slot's team comes from, while it is not known: "Vainqueur de
// Match 1", "Perdant de Match 3", "1er du groupe A"
export function slotOrigin(slot: BracketSlot) {
  const from = slot.from;
  if (!from) return "À déterminer";
  if (from.kind === "rank") {
    return from.group
      ? `${ordinal(from.rank)} du groupe ${from.group}`
      : `${ordinal(from.rank)} de la phase ${from.stage.name}`;
  }
  const who = from.kind === "winner" ? "Vainqueur" : "Perdant";
  return `${who} de ${from.match.label}`;
}

// The path of the bracket in words: "Le vainqueur joue Match 5"
export function nextText(bracket: Bracket, match: BracketMatch) {
  if (match.winnerTo) {
    return match.loserTo
      ? `Le vainqueur joue ${match.winnerTo.label}, le perdant ${match.loserTo.label}`
      : `Le vainqueur joue ${match.winnerTo.label}`;
  }
  const reset = resetOf(bracket);
  if (reset && reset.id !== match.id) {
    return `Le vainqueur remporte le tournoi, sauf si le tableau des perdants gagne : revanche en ${reset.label}`;
  }
  return "Le vainqueur remporte le tournoi";
}

/**
 * One sentence about the results that changed between two states of the
 * bracket, for a live region; empty when none did.
 */
export function announceChanges(before: Bracket, after: Bracket): string {
  const resultOf = (match: BracketMatch) =>
    JSON.stringify([
      match.hasResult,
      match.state,
      match.slots.map((s) => [s.score, s.winner]),
    ]);
  const known = new Map(
    before.rounds.flatMap((r) => r.matches).map((m) => [m.id, resultOf(m)]),
  );
  const changed = after.rounds
    .flatMap((r) => r.matches)
    .filter((m) => m.hasResult && known.get(m.id) !== resultOf(m));
  // A stale match did not get a result: it is told with the one that did
  const played = changed.filter((m) => !needsAttention(m));
  const told = played.length ? played : changed;
  if (!told.length) return "";
  if (told.length === 1) return announceResult(after, told[0].id);
  const champion = championOf(after);
  return (
    `${told.length} résultats mis à jour : ${told.map((m) => m.label).join(", ")}.` +
    (champion ? ` ${champion} remporte le tournoi.` : "")
  );
}

const TIEBREAKS: Record<StandingTiebreak, string> = {
  buchholz: "au Buchholz : ses adversaires ont gagné plus de matchs",
  head_to_head: "à la confrontation directe",
  round_difference: "à la différence de manches",
  rounds_won: "aux manches gagnées",
  best_placement: "à sa meilleure place dans un lobby",
  wins: "à plus de victoires",
  seed: "à la tête de série",
};

// "Devant Bravo grâce à la confrontation directe", for a team on the same
// points as the next one
export const tiebreakText = (tiebreak: StandingTiebreak, next: string) =>
  `Devant ${next} grâce ${TIEBREAKS[tiebreak]}`;

// "Victoire 3 points, nul 1 point, défaite 0 point"
export function pointsText({ win, draw, loss }: PointsScale) {
  const points = (n: number) => `${n} point${n > 1 ? "s" : ""}`;
  return `Victoire ${points(win)}, nul ${points(draw)}, défaite ${points(loss)}`;
}

// Who goes on to the next stage: "Les 2 premiers de chaque groupe passent
// en phase finale."; null for the last stage
export function qualifyingText(bracket: Bracket): string | null {
  const next = bracket.stages.find(
    (s) => s.position === bracket.stage.position + 1,
  );
  const ranks = bracket.groups.map((g) => g.qualifying);
  if (!next || !ranks.some((r) => r.length)) return null;
  const to = next.name.toLowerCase();
  // Ranks the admin picked: the Qualification column says which
  const firsts = ranks.every(
    (r) => r.length === ranks[0].length && r.every((rank, i) => rank === i + 1),
  );
  if (!firsts) return `Les places qualificatives passent en ${to}.`;
  const count = ranks[0].length;
  const who = count === 1 ? "Le premier" : `Les ${count} premiers`;
  const ofEach = ranks.length > 1 ? " de chaque groupe" : "";
  return `${who}${ofEach} ${count === 1 ? "passe" : "passent"} en ${to}.`;
}

// Whether the stage shown has all its matches decided
export const stageIsComplete = (bracket: Bracket) =>
  bracket.stages.find((s) => s.position === bracket.stage.position)?.state ===
  "complete";

// "1re place 10 points, 2e 7, 3e 5… les suivantes 0 point"
export function placementPointsText(points: number[]) {
  const place = (i: number) => (i === 0 ? "1re place" : placeName(i + 1));
  const worth = (n: number) => `${n} point${n > 1 ? "s" : ""}`;
  return (
    points.map((n, i) => `${place(i)} ${i === 0 ? worth(n) : n}`).join(", ") +
    `, les suivantes 0 point`
  );
}
