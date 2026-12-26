import { describe, expect, it } from "@jest/globals";
import { explainFieldError, explainMessage } from "./explain";

const labels = { name: "Nom", startsAt: "Début", endsAt: "Fin prévue" };

describe("explainFieldError", () => {
  it("explains a wrong current password and a missing field", () => {
    const context = { labels: { currentPassword: "Mot de passe actuel" } };
    expect(
      explainFieldError("currentPassword", "currentPassword is wrong", context),
    ).toBe(
      "«Mot de passe actuel» ne correspond pas à ton mot de passe actuel : vérifie-le, majuscules comprises.",
    );
    expect(
      explainFieldError(
        "currentPassword",
        "currentPassword is required",
        context,
      ),
    ).toBe("«Mot de passe actuel» est obligatoire : remplis ce champ.");
  });

  it("says how many characters to add", () => {
    expect(
      explainFieldError("name", "name must be between 2 and 64 characters", {
        labels,
        values: { name: "A" },
      }),
    ).toBe(
      "«Nom» doit faire entre 2 et 64 caractères. Tu en as saisi 1 : ajoute au moins 1 caractère.",
    );
  });

  it("says how many characters to remove", () => {
    expect(
      explainFieldError("name", "name must be between 2 and 4 characters", {
        labels,
        values: { name: "Alphabet" },
      }),
    ).toBe(
      "«Nom» doit faire entre 2 et 4 caractères. Tu en as saisi 8 : retire au moins 4 caractères.",
    );
  });

  it("counts characters as the API does, without surrounding spaces", () => {
    expect(
      explainFieldError("name", "name must be between 2 and 64 characters", {
        labels,
        values: { name: "  A  " },
      }),
    ).toContain("Tu en as saisi 1");
  });

  it("names both fields of a date order error", () => {
    expect(
      explainFieldError("endsAt", "endsAt must be after startsAt", { labels }),
    ).toBe(
      "«Fin prévue» doit être après «Début» : choisis une date plus tardive.",
    );
  });

  it("explains the tournament details errors (#113)", () => {
    const context = {
      labels: {
        venue: "Adresse",
        venueMode: "Lieu",
        timezone: "Fuseau horaire",
        participantKind: "Participants",
      },
    };
    expect(
      explainFieldError(
        "venue",
        "venue is required for an onsite or mixed tournament",
        context,
      ),
    ).toBe(
      "«Adresse» est obligatoire pour un tournoi sur place ou mixte : indique l'adresse, ou choisis «En ligne».",
    );
    expect(
      explainFieldError(
        "venueMode",
        "venueMode must be one of: online, onsite, mixed",
        context,
      ),
    ).toBe("«Lieu» : choisis une option de la liste.");
    expect(
      explainFieldError(
        "timezone",
        "timezone must be a time zone such as Europe/Paris",
        context,
      ),
    ).toBe(
      "«Fuseau horaire» n'est pas un fuseau horaire connu : choisis-en un dans la liste, par exemple Europe/Paris.",
    );
    expect(
      explainFieldError(
        "participantKind",
        "participantKind cannot change once someone is registered",
        context,
      ),
    ).toBe(
      "«Participants» ne peut plus changer : des participants sont déjà inscrits. Retire-les d'abord, ou garde ce type.",
    );
  });

  it("explains an invalid email address", () => {
    expect(
      explainFieldError("email", "email must be a valid email address", {
        labels: { email: "Adresse e-mail" },
      }),
    ).toBe(
      "«Adresse e-mail» n'est pas une adresse valide : vérifie qu'elle a la forme nom@exemple.fr.",
    );
  });

  it("explains a missing field and an invalid date", () => {
    expect(explainFieldError("name", "name must be a string", { labels })).toBe(
      "«Nom» est obligatoire : remplis ce champ.",
    );
    expect(
      explainFieldError(
        "startsAt",
        "startsAt must be a date such as 2026-12-05T14:00:00Z",
        { labels },
      ),
    ).toBe("«Début» n'est pas une date valide : choisis un jour et une heure.");
  });

  it("explains the result form errors", () => {
    expect(
      explainFieldError(
        "scores",
        "A match cannot end in a tie: enter the score that decided it",
        { labels },
      ),
    ).toBe(
      "Un match ne peut pas finir à égalité : saisis le score qui a départagé les équipes.",
    );
    expect(
      explainFieldError(
        "winnerSlot",
        "winnerSlot must be the slot with the higher score",
        { labels },
      ),
    ).toBe(
      "Le vainqueur doit avoir le plus haut score : vérifie que les scores ne sont pas inversés.",
    );
    expect(
      explainFieldError(
        "scores",
        "Match 4 is a best of 5: enter the games won, the winner has 3",
        { labels },
      ),
    ).toBe(
      "Match 4 se joue en BO5 : saisis les manches gagnées, le vainqueur en a 3 (par exemple 3 – 2).",
    );
    expect(
      explainFieldError(
        "reason",
        "reason is required to correct Match 3: say why the result changes",
        { labels },
      ),
    ).toBe(
      "Ce match a déjà un résultat : explique en quelques mots pourquoi il change.",
    );
  });

  it.each([
    ["", "Saisis un nombre, par exemple 3."],
    ["-2", "Remplace -2 par 0 ou plus."],
    ["150", "Remplace 150 par 100 ou moins."],
    ["1.5", "Remplace 1,5 par 1 ou 2."],
  ])("suggests a fix for the points %p", (value, fix) => {
    // Whichever of its rules the API names first
    for (const rule of ["a whole number of points", "0 or more", "100 or less"])
      expect(
        explainFieldError("roundIncrement", `roundIncrement must be ${rule}`, {
          labels: { roundIncrement: "Points" },
          values: { roundIncrement: value },
        }),
      ).toBe(`«Points» doit être un nombre entier de 0 à 100. ${fix}`);
  });

  it("keeps a message it has no rule for", () => {
    expect(explainFieldError("name", "something new", { labels })).toBe(
      "something new",
    );
  });
});

describe("explainMessage", () => {
  it.each([
    [
      "4 teams play 3 rounds at most without meeting twice",
      "Avec 4 équipes, 3 rondes au plus : au-delà, deux équipes se rencontreraient deux fois.",
    ],
    [
      "Round 1 is not finished: 1 match left to play",
      "La ronde 1 n'est pas terminée : encore 1 match à jouer avant d'apparier la suivante.",
    ],
    [
      "5 teams per group cannot go through: the smallest group has 4 teams",
      "5 qualifiés par groupe, c'est trop : le plus petit groupe n'a que 4 équipes. Choisis 4 qualifiés au plus.",
    ],
    [
      "At least 2 teams must go through to play a final bracket",
      "Il faut au moins 2 qualifiés pour jouer une phase finale : augmente le nombre de qualifiés par groupe.",
    ],
    [
      "placements must list at least 2 different ranks, each in group A, B and within its number of teams",
      "Chaque tête de série de la phase finale doit être une place différente, d'un groupe qui existe et dans la limite de ses équipes.",
    ],
    [
      "Only a round robin or a Swiss stage can lead to a final bracket: their standings say who goes through",
      "Seules les poules ou une phase suisse peuvent mener à une phase finale : leur classement désigne les qualifiés.",
    ],
    [
      "Round 1 is not finished: 2 lobbies left to play",
      "La manche 1 n'est pas terminée : encore 2 lobbies à jouer avant de générer la suivante.",
    ],
    [
      "placementPoints must never grow: a place is worth at least as many points as the next one",
      "Les points par place ne peuvent pas augmenter : chaque place vaut au moins autant que la suivante, par exemple 10, 7, 5.",
    ],
    [
      "The cut after round 1 must keep fewer than the 4 teams playing it",
      "La coupure après la manche 1 doit garder moins de 4 équipes : 4 la jouent.",
    ],
    [
      "All 3 rounds are paired: the Swiss stage has no next round",
      "Les 3 rondes sont déjà générées : la phase suisse n'en a pas d'autre.",
    ],
    [
      "Each group needs at least 2 teams: 5 teams make 2 groups at most",
      "Chaque groupe doit avoir au moins 2 équipes : avec 5 équipes, choisis 2 groupes au plus.",
    ],
    [
      "groupTeams must list every team of the tournament once, in groups of at least 2: this tournament has 5 teams",
      "Place chaque équipe dans un groupe, avec au moins 2 équipes par groupe.",
    ],
    [
      "This team is registered in 2 tournament(s): withdraw the registrations before deleting the team",
      "Cette équipe est inscrite à 2 tournois : retire-la de ces tournois avant de supprimer.",
    ],
    [
      "This player is registered in 1 tournament(s): withdraw the registrations before deleting the player",
      "Ce joueur est inscrit à 1 tournoi : retire-le de ce tournoi avant de supprimer.",
    ],
    [
      "Kestrel already belongs to Marmottes: remove them from that team first",
      "Kestrel fait déjà partie de Marmottes : retire-le de cette équipe d'abord.",
    ],
    [
      "Match 4 cannot be played yet: both teams are not known",
      "Match 4 ne peut pas encore être joué : ses deux équipes ne sont pas connues.",
    ],
    [
      "This tournament is running: only a draft tournament can be started",
      "Ce tournoi est en cours : seul un brouillon peut encore changer.",
    ],
    [
      "This tournament is finished: only a draft tournament can be deleted",
      "Ce tournoi est terminé : seul un brouillon peut encore changer.",
    ],
    [
      "Team 0f3a is not in this tournament",
      "Cette équipe n'est plus inscrite à ce tournoi : recharge la page pour voir la liste à jour.",
    ],
    [
      "An admin cannot predict on a tournament they run",
      "Tu organises ce tournoi : un administrateur ne fait pas de pronostics sur un tournoi qu'il organise.",
    ],
    [
      "You already predicted Match 1: change that prediction instead",
      "Tu as déjà un pronostic sur Match 1 : modifie-le plutôt que d'en créer un autre.",
    ],
    [
      "No tournament 0f3a",
      "Ce tournoi n'existe plus : il a peut-être été supprimé. Retourne à la liste des tournois.",
    ],
  ])("translates %p", (message, french) => {
    expect(explainMessage(message)).toBe(french);
  });

  it("keeps a message it has no rule for", () => {
    expect(explainMessage("Internal server error")).toBe(
      "Internal server error",
    );
  });
});

describe("games and round statistics (#74)", () => {
  const labels = {
    logoUrl: "Adresse du logo",
    "rounds.0.stats.k.p1": "Kills, Nova",
    "rounds.0.stats.map": "Carte",
  };
  it.each([
    [
      "logoUrl",
      "logoUrl must be a web address starting with https://",
      "«Adresse du logo» doit être une adresse web complète, par exemple https://exemple.fr/logo.png.",
    ],
    [
      "rounds.0.stats.k.p1",
      "Kills must be a whole number",
      "«Kills, Nova» doit être un nombre entier, par exemple 12.",
    ],
    [
      "rounds.0.stats.map",
      "Carte must be one of its listed values",
      "«Carte» : choisis une valeur de la liste.",
    ],
    [
      "scores",
      "scores must match the rounds: 2-1",
      "Le score doit correspondre au détail des manches : 2 – 1. Corrige le score ou les manches.",
    ],
    [
      "rounds.2.scores",
      "round 3 was not played: the match was over after round 2",
      "Le match était fini après la manche 2 : vide la manche 3.",
    ],
  ])("explains %p: %p", (field, message, french) => {
    expect(explainFieldError(field, message, { labels })).toBe(french);
  });

  it.each([
    [
      "This game has 2 tournament(s): a game with tournaments cannot be deleted",
      "Ce jeu a 2 tournois : un jeu utilisé par un tournoi ne peut pas être supprimé.",
    ],
    [
      "Carte is used by match results: hide it instead of deleting it",
      "Carte est utilisée dans des résultats : masque-la plutôt que de la supprimer, les résultats passés la gardent.",
    ],
  ])("translates %p", (message, french) => {
    expect(explainMessage(message)).toBe(french);
  });
});
