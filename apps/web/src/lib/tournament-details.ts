import type { Tournament } from "@/lib/api/models";

export type VenueMode = Tournament["venueMode"];
export type ParticipantKind = Tournament["participantKind"];

export const VENUE_MODES: { value: VenueMode; label: string }[] = [
  { value: "online", label: "En ligne" },
  { value: "onsite", label: "Sur place" },
  { value: "mixed", label: "Mixte : en ligne puis sur place" },
];

export const PARTICIPANT_KINDS: { value: ParticipantKind; label: string }[] = [
  { value: "team", label: "Par équipes" },
  { value: "player", label: "En solo" },
];

const plural = (count: number, word: string) =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

// "En ligne", "Sur place · Hall 3, Lyon"
export function venueText(tournament: Pick<Tournament, "venueMode" | "venue">) {
  const mode = { online: "En ligne", onsite: "Sur place", mixed: "Mixte" }[
    tournament.venueMode
  ];
  return tournament.venue ? `${mode} · ${tournament.venue}` : mode;
}

// "En solo", "Équipes de 5 titulaires + 2 remplaçants",
// "Équipes de 3 à 5 titulaires"
export function participantsText(
  tournament: Pick<
    Tournament,
    | "participantKind"
    | "teamMinStarters"
    | "teamMaxStarters"
    | "teamMaxSubstitutes"
  >,
) {
  if (tournament.participantKind === "player") return "En solo";
  const { teamMinStarters: min, teamMaxStarters: max } = tournament;
  const starters =
    min === max
      ? plural(max, "titulaire")
      : `${min} à ${plural(max, "titulaire")}`;
  const subs = tournament.teamMaxSubstitutes;
  return `Équipes de ${starters}${subs ? ` + ${plural(subs, "remplaçant")}` : ""}`;
}
