import type { ClosedReason, RegistrationStatus } from "@/lib/api/models";

// Where an entry stands, always said in words: no information by color alone
export const registrationStatusText: Record<RegistrationStatus, string> = {
  pending: "En attente de validation par l'organisateur",
  refused: "Refusée par l'organisateur",
  registered: "Inscrit",
  waitlisted: "Sur liste d'attente",
  checked_in: "Présence confirmée",
  withdrawn: "Retiré",
  disqualified: "Disqualifié",
};

export const closedText: Record<ClosedReason, string> = {
  not_published: "Ce tournoi n'est pas encore publié.",
  started: "Les inscriptions sont fermées : le tournoi a commencé.",
  archived: "Les inscriptions sont fermées : le tournoi est terminé.",
};

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

// What a team may bring, in a sentence
export function rosterRule(limits: {
  teamMinStarters: number;
  teamMaxStarters: number;
  teamMaxSubstitutes: number;
}) {
  const { teamMinStarters: min, teamMaxStarters: max } = limits;
  const starters =
    min === max
      ? plural(min, "titulaire")
      : `de ${min} à ${plural(max, "titulaire")}`;
  const subs = limits.teamMaxSubstitutes
    ? `${plural(limits.teamMaxSubstitutes, "remplaçant")} au plus`
    : "pas de remplaçant";
  return `${starters}, ${subs}`;
}

// Why a roster does not fit, or null when it does; the API says the same
export function rosterProblem(
  roster: { starters: number; substitutes: number },
  limits: {
    teamMinStarters: number;
    teamMaxStarters: number;
    teamMaxSubstitutes: number;
  },
): string | null {
  if (
    roster.starters < limits.teamMinStarters ||
    roster.starters > limits.teamMaxStarters
  ) {
    return `L'équipe a ${plural(roster.starters, "titulaire")} : il en faut ${
      limits.teamMinStarters === limits.teamMaxStarters
        ? limits.teamMinStarters
        : `de ${limits.teamMinStarters} à ${limits.teamMaxStarters}`
    }.`;
  }
  if (roster.substitutes > limits.teamMaxSubstitutes) {
    return `L'équipe a ${plural(roster.substitutes, "remplaçant")} : ${
      limits.teamMaxSubstitutes
        ? `${limits.teamMaxSubstitutes} au plus`
        : "ce tournoi n'en accepte pas"
    }.`;
  }
  return null;
}
