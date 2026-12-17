import { describe, expect, it } from "@jest/globals";
import { participantsText, venueText } from "./tournament-details";

const team = {
  participantKind: "team" as const,
  teamMinStarters: 5,
  teamMaxStarters: 5,
  teamMaxSubstitutes: 2,
};

describe("tournament details in words", () => {
  it("names the venue when there is one", () => {
    expect(venueText({ venueMode: "online", venue: null })).toBe("En ligne");
    expect(venueText({ venueMode: "onsite", venue: "Hall 3, Lyon" })).toBe(
      "Sur place · Hall 3, Lyon",
    );
  });

  it("says who plays: solo, or teams and their size", () => {
    expect(participantsText({ ...team, participantKind: "player" })).toBe(
      "En solo",
    );
    expect(participantsText(team)).toBe(
      "Équipes de 5 titulaires + 2 remplaçants",
    );
    expect(
      participantsText({
        ...team,
        teamMinStarters: 1,
        teamMaxStarters: 3,
        teamMaxSubstitutes: 0,
      }),
    ).toBe("Équipes de 1 à 3 titulaires");
    expect(
      participantsText({
        ...team,
        teamMinStarters: 1,
        teamMaxStarters: 1,
        teamMaxSubstitutes: 1,
      }),
    ).toBe("Équipes de 1 titulaire + 1 remplaçant");
  });
});
