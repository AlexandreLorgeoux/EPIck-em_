/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { describe, expect, it, jest } from "@jest/globals";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  BracketPlanReply,
  RegistrationSummary,
  Tournament,
  TournamentTeam,
} from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { TournamentSetup } from "./tournament-setup";
import { toastMessages, withToasts } from "@/test/toasts";

const draft: Tournament = {
  id: "t1",
  slug: "winter-cup",
  name: "Winter Cup",
  game: { id: "g1", name: "Rocket League" },
  description: null,
  rulesText: null,
  venueMode: "online",
  venue: null,
  participantKind: "team",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  startsAt: null,
  endsAt: null,
  timezone: "Europe/Paris",
  status: "draft",
  owner: { id: "u1", displayName: "admin" },
  origin: "internal",
  readOnly: false,
  source: null,
};

const rules: RegistrationSummary = {
  open: true,
  closedReason: null,
  participantKind: "team",
  capacity: null,
  visibility: "public",
  registrationMode: "open",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  registered: 0,
  waitlisted: 0,
  pending: 0,
};

const entry = (name: string, seed: number | null = null): TournamentTeam => ({
  id: `id-${name}`,
  name,
  tag: null,
  seed,
});

const teamsOf = (...names: string[]) =>
  names.map((name) => ({
    id: `id-${name}`,
    name,
    tag: null,
    captainPlayerId: null,
    members: [],
  }));

const noPlan: BracketPlanReply = { source: null, plan: null };

// A draft with the given teams in it, out of Alpha, Bravo, Charlie and Delta
function setup(
  inTournament: TournamentTeam[],
  tournament = draft,
  plan = noPlan,
) {
  const fake = fakeApi({
    "GET /tournaments/t1": [200, tournament],
    "GET /tournaments/t1/teams": [200, inTournament],
    "GET /teams": [200, teamsOf("Alpha", "Bravo", "Charlie", "Delta")],
    // The registration section has its own tests (registration-admin.test)
    "GET /tournaments/t1/registration": [200, rules],
    "GET /tournaments/t1/registrations": [200, []],
    "GET /tournaments/t1/invites": [200, []],
    "GET /tournaments/t1/bracket/plan": [200, plan],
  });
  const started = jest.fn<(slug: string) => Promise<void>>(async () => {});
  const view = render(
    withToasts(<TournamentSetup id="t1" onStarted={started} />),
  );
  return { fake, started, ui: userEvent.setup(), ...view };
}

const listed = () =>
  within(
    within(screen.getByRole("region", { name: /^Équipes/ })).getByRole("list"),
  )
    .getAllByRole("listitem")
    .map((item) => item.firstChild?.textContent);

describe("TournamentSetup", () => {
  it("says an imported tournament is read-only, and offers no change", async () => {
    const { container } = setup([entry("Alpha"), entry("Bravo")], {
      ...draft,
      status: "published",
      origin: "imported",
      readOnly: true,
      source: {
        name: "startgg",
        label: "start.gg",
        url: "https://www.start.gg/tournament/coupe-test",
      },
    });
    const note = await screen.findByRole("note");
    expect(note.textContent).toMatch(/importé de start.gg/);
    expect(
      within(note)
        .getByRole("link", { name: /start.gg/ })
        .getAttribute("href"),
    ).toBe("https://www.start.gg/tournament/coupe-test");
    expect(note.textContent).toMatch(/seulement régler le barème/);
    // Nothing to add, seed or publish
    expect(screen.queryByLabelText("Équipe à ajouter")).toBeNull();
    expect(screen.queryByRole("button", { name: "Publier" })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("shows the status in words", async () => {
    setup([]);
    const status = await screen.findByText("Statut :");
    expect(status.parentElement?.textContent).toBe("Statut : Brouillon");
  });

  it("sums up the venue, the participants and the time zone", async () => {
    setup([], {
      ...draft,
      venueMode: "onsite",
      venue: "Hall 3, Lyon",
      teamMinStarters: 5,
      teamMaxStarters: 5,
      teamMaxSubstitutes: 2,
    });
    expect(
      await screen.findByText(
        "Sur place · Hall 3, Lyon · Équipes de 5 titulaires + 2 remplaçants · horaires de Paris",
      ),
    ).toBeTruthy();
  });

  it("adds a team and only offers teams not in yet", async () => {
    const { fake, ui } = setup([entry("Alpha")]);
    const select = await screen.findByLabelText("Équipe à ajouter");
    expect(
      within(select)
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Bravo", "Charlie", "Delta"]);

    fake.set("POST /tournaments/t1/teams", [
      201,
      [entry("Alpha"), entry("Charlie")],
    ]);
    await ui.selectOptions(select, "Charlie");
    await ui.click(screen.getByRole("button", { name: "Ajouter" }));

    await waitFor(() => expect(listed()).toEqual(["Alpha", "Charlie"]));
    expect(fake.calls.at(-1)?.body).toEqual({ teamId: "id-Charlie" });
    expect(toastMessages("polite")).toEqual(["Charlie ajoutée au tournoi."]);
  });

  it("removes a team once confirmed, saying what it changes", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    await ui.click(
      await screen.findByRole("button", { name: "Retirer Alpha" }),
    );
    const question = screen.getByRole("group", {
      name: "Retirer Alpha du tournoi ?",
    });
    expect(document.activeElement?.textContent).toBe(
      "Retirer Alpha du tournoi ?",
    );
    expect(question.textContent).toContain("Son inscription est supprimée");
    expect(fake.count("DELETE /tournaments/t1/teams/id-Alpha")).toBe(0);

    fake.set("DELETE /tournaments/t1/teams/id-Alpha", [204]);
    fake.set("GET /tournaments/t1/teams", [200, [entry("Bravo")]]);
    await ui.click(
      within(question).getByRole("button", { name: "Retirer l'équipe" }),
    );

    await waitFor(() => expect(listed()).toEqual(["Bravo"]));
    expect(fake.count("DELETE /tournaments/t1/teams/id-Alpha")).toBe(1);
    expect(toastMessages("polite")).toEqual(["Alpha retirée du tournoi."]);
  });

  it("keeps the team when the removal is cancelled", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    await ui.click(
      await screen.findByRole("button", { name: "Retirer Alpha" }),
    );
    await ui.click(screen.getByRole("button", { name: "Annuler" }));
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Retirer Alpha" }),
    );
    expect(fake.count("DELETE /tournaments/t1/teams/id-Alpha")).toBe(0);
  });

  it("explains a team the server no longer has", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    fake.set("DELETE /tournaments/t1/teams/id-Alpha", [
      404,
      { message: "Team id-Alpha is not in this tournament" },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Retirer Alpha" }),
    );
    await ui.click(screen.getByRole("button", { name: "Retirer l'équipe" }));
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Cette équipe n'est plus inscrite à ce tournoi : recharge la page pour voir la liste à jour.",
      ]),
    );
  });

  it("orders the seeds by hand, then saves them and generates after confirmation", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
    ]);
    await ui.click(await screen.findByLabelText(/^Manuel/));
    await ui.click(screen.getByRole("button", { name: "Monter Charlie" }));
    await ui.click(screen.getByRole("button", { name: "Monter Charlie" }));
    expect(listed()).toEqual(["1. Charlie", "2. Alpha", "3. Bravo"]);
    // Not saved yet: said by the page itself, not by a toast
    expect(
      screen.getByText("Charlie est tête de série 1.").getAttribute("role"),
    ).toBe("status");
    expect(toastMessages("polite")).toEqual([]);

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    // Nothing is sent before the confirmation
    expect(fake.count("POST /tournaments/t1/bracket")).toBe(0);
    const confirm = screen.getByRole("group", {
      name: "Générer l'arbre et démarrer le tournoi ?",
    });
    expect(document.activeElement).toBe(within(confirm).getByRole("heading"));

    const seeded = [entry("Charlie", 1), entry("Alpha", 2), entry("Bravo", 3)];
    fake.set("PUT /tournaments/t1/seeding", [200, seeded]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    fake.set("GET /tournaments/t1", [200, { ...draft, status: "running" }]);
    fake.set("GET /tournaments/t1/teams", [200, seeded]);
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );

    await waitFor(() =>
      expect(screen.getByText("Statut :").parentElement?.textContent).toBe(
        "Statut : En cours",
      ),
    );
    expect(
      fake.calls
        .filter((c) => c.route.startsWith("P"))
        .map((c) => [c.route, c.body]),
    ).toEqual([
      [
        "PUT /tournaments/t1/seeding",
        { teamIds: ["id-Charlie", "id-Alpha", "id-Bravo"] },
      ],
      [
        "POST /tournaments/t1/bracket",
        { seeding: "manual", format: "single_elim", bestOf: 1 },
      ],
    ]);
    // Frozen once started: no more changes offered
    expect(screen.queryByRole("button", { name: /Retirer/ })).toBeNull();
    expect(screen.queryByLabelText("Équipe à ajouter")).toBeNull();
    expect(toastMessages("polite")).toEqual([
      "Arbre généré : le tournoi est en cours.",
    ]);
  });

  it("draws the seeds when seeding is automatic", async () => {
    const { fake, started, ui } = setup([entry("Alpha"), entry("Bravo")]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await ui.click(
      await screen.findByRole("button", { name: "Générer l'arbre" }),
    );
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(fake.count("POST /tournaments/t1/bracket")).toBe(1),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      seeding: "auto",
      format: "single_elim",
      bestOf: 1,
    });
    expect(fake.count("PUT /tournaments/t1/seeding")).toBe(0);
    // Now public: its page and the list are refreshed for visitors
    await waitFor(() => expect(started).toHaveBeenCalledWith("winter-cup"));
  });

  it("generates a double elimination with the chosen reset and best-of", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    // The reset is only offered for double elimination
    await screen.findByRole("button", { name: "Générer l'arbre" });
    expect(screen.queryByLabelText("Revanche en grande finale")).toBeNull();
    await ui.click(screen.getByLabelText(/^Double élimination/));
    const reset = screen.getByLabelText("Revanche en grande finale");
    expect(reset).toHaveProperty("checked", true);
    await ui.click(reset);
    await ui.selectOptions(
      screen.getByLabelText("Format des matchs"),
      "BO3 : deux manches gagnantes",
    );

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    expect(screen.getByText(/en double élimination et en BO3/)).toBeTruthy();
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(fake.count("POST /tournaments/t1/bracket")).toBe(1),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      seeding: "auto",
      format: "double_elim",
      bestOf: 3,
      grandFinalReset: false,
    });
  });

  it("generates groups dealt by a snake, with the points of the stage", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
      entry("Delta"),
    ]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await screen.findByRole("button", { name: "Générer l'arbre" });
    expect(screen.queryByLabelText("Nombre de groupes")).toBeNull();
    await ui.click(screen.getByLabelText(/^Poules/));
    const groups = screen.getByLabelText("Nombre de groupes");
    expect(groups.getAttribute("max")).toBe("2");
    await ui.clear(groups);
    await ui.type(groups, "2");
    await ui.clear(screen.getByLabelText("Nul"));
    await ui.type(screen.getByLabelText("Nul"), "2");

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Poules générées : le tournoi est en cours.",
      ]),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      seeding: "auto",
      format: "round_robin",
      bestOf: 1,
      groups: 2,
      groupDraw: "snake",
      points: { win: 3, draw: 2, loss: 0 },
    });
  });

  it("generates a Swiss stage with its number of rounds", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
      entry("Delta"),
      entry("Echo"),
    ]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await screen.findByRole("button", { name: "Générer l'arbre" });
    await ui.click(screen.getByLabelText(/^Système suisse/));
    const rounds = screen.getByLabelText("Nombre de rondes");
    // ⌈log2(5)⌉ by default, 4 at most
    expect((rounds as HTMLInputElement).value).toBe("3");
    expect(rounds.getAttribute("max")).toBe("4");
    await ui.clear(rounds);
    await ui.type(rounds, "4");

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Ronde 1 générée : le tournoi est en cours.",
      ]),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      seeding: "auto",
      format: "swiss",
      bestOf: 1,
      rounds: 4,
    });
  });

  it("adds a final stage fed by the first of each group", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
      entry("Delta"),
    ]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await screen.findByRole("button", { name: "Générer l'arbre" });
    // An elimination bracket says nothing of who goes through
    expect(screen.queryByLabelText("Ajouter une phase finale")).toBeNull();
    await ui.click(screen.getByLabelText(/^Poules/));
    const groups = screen.getByLabelText("Nombre de groupes");
    await ui.clear(groups);
    await ui.type(groups, "2");
    await ui.click(screen.getByLabelText("Ajouter une phase finale"));
    await ui.click(screen.getByLabelText("Double élimination"));
    const perGroup = screen.getByLabelText("Qualifiés par groupe");
    // Groups of 2: 2 at most
    expect(perGroup.getAttribute("max")).toBe("2");

    await ui.click(
      screen.getByLabelText("Je choisis la place de chaque tête de série"),
    );
    // In the auto order until changed: 1st of A, 1st of B, 2nd of A...
    const seed2 = screen.getByLabelText("Tête de série 2");
    expect((seed2 as HTMLSelectElement).value).toBe("B:1");
    await ui.selectOptions(seed2, "2e du groupe B");
    await ui.selectOptions(
      screen.getByLabelText("Tête de série 4"),
      "1er du groupe B",
    );

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    expect(
      screen.getByText(/puis une phase finale en double élimination/),
    ).toBeTruthy();
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Poules générées : le tournoi est en cours.",
      ]),
    );
    expect(
      (
        fake.calls.find((c) => c.route.startsWith("POST"))?.body as {
          finalStage: unknown;
        }
      ).finalStage,
    ).toEqual({
      format: "double_elim",
      seeding: "manual",
      bestOf: 1,
      grandFinalReset: true,
      placements: [
        { group: "A", rank: 1 },
        { group: "B", rank: 2 },
        { group: "A", rank: 2 },
        { group: "B", rank: 1 },
      ],
    });
  });

  it("generates an FFA stage with its lobbies, points and cut", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
      entry("Delta"),
      entry("Echo"),
    ]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await screen.findByRole("button", { name: "Générer l'arbre" });
    await ui.click(screen.getByLabelText(/^FFA/));
    // A lobby is one game: no best-of to choose
    expect(screen.queryByLabelText("Format des matchs")).toBeNull();
    const rounds = screen.getByLabelText("Nombre de manches");
    await ui.clear(rounds);
    await ui.type(rounds, "2");
    const size = screen.getByLabelText("Équipes par lobby");
    await ui.clear(size);
    await ui.type(size, "3");
    expect(
      screen.getByText(/Avec 5 équipes : 2 lobbies à la première manche/),
    ).toBeTruthy();
    const points = screen.getByLabelText("Points par place");
    await ui.clear(points);
    await ui.type(points, "8, 4, 2");
    await ui.type(
      screen.getByLabelText("Équipes gardées après la manche 1"),
      "3",
    );

    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual([
        "Manche 1 générée : le tournoi est en cours.",
      ]),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      seeding: "auto",
      format: "ffa",
      bestOf: 1,
      rounds: 2,
      lobbySize: 3,
      placementPoints: [8, 4, 2],
      cuts: [{ afterRound: 1, keep: 3 }],
    });
  });

  it("lets the admin pick the group of each team", async () => {
    const { fake, ui } = setup([
      entry("Alpha"),
      entry("Bravo"),
      entry("Charlie"),
      entry("Delta"),
    ]);
    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    await screen.findByRole("button", { name: "Générer l'arbre" });
    await ui.click(screen.getByLabelText(/^Poules/));
    const groups = screen.getByLabelText("Nombre de groupes");
    await ui.clear(groups);
    await ui.type(groups, "2");
    await ui.click(screen.getByLabelText(/^Je choisis le groupe/));
    await ui.selectOptions(
      screen.getByLabelText("Groupe de Bravo"),
      "Groupe B",
    );
    await ui.selectOptions(
      screen.getByLabelText("Groupe de Delta"),
      "Groupe B",
    );
    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(fake.count("POST /tournaments/t1/bracket")).toBe(1),
    );
    expect(
      fake.calls.find((c) => c.route.startsWith("POST"))?.body,
    ).toMatchObject({
      groupDraw: "manual",
      groupTeams: [
        ["id-Alpha", "id-Charlie"],
        ["id-Bravo", "id-Delta"],
      ],
    });
  });

  it("cancels the generation and returns to the button", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    await ui.click(
      await screen.findByRole("button", { name: "Générer l'arbre" }),
    );
    await ui.click(screen.getByRole("button", { name: "Annuler" }));

    const generate = screen.getByRole("button", { name: "Générer l'arbre" });
    await waitFor(() => expect(document.activeElement).toBe(generate));
    expect(fake.count("POST /tournaments/t1/bracket")).toBe(0);
  });

  it("needs two teams before generating", async () => {
    setup([entry("Alpha")]);
    const generate = await screen.findByRole("button", {
      name: "Générer l'arbre",
    });
    expect(generate).toHaveProperty("disabled", true);
    expect(
      screen.getByText("Il faut au moins 2 équipes pour générer l'arbre."),
    ).toBeTruthy();
  });

  it("explains a refused change", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")]);
    fake.set("POST /tournaments/t1/bracket", [
      409,
      {
        message:
          "This tournament is running: only a draft tournament can be started",
      },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Générer l'arbre" }),
    );
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Ce tournoi est en cours : seul un brouillon peut encore changer.",
      ]),
    );
  });

  it("shows the seeds of a started tournament, read-only", async () => {
    setup([entry("Bravo", 1), entry("Alpha", 2)], {
      ...draft,
      status: "running",
    });
    await screen.findByText(
      "Le tournoi a démarré : les équipes et le seeding ne peuvent plus changer.",
    );
    expect(listed()).toEqual(["1. Bravo", "2. Alpha"]);
    expect(
      screen
        .getByRole("link", { name: "Saisir les résultats" })
        .getAttribute("href"),
    ).toBe("/admin/tournaments/t1/results");
    expect(
      screen.queryByRole("button", { name: "Générer l'arbre" }),
    ).toBeNull();
  });

  it("links a started tournament to its public page", async () => {
    setup([], { ...draft, status: "running" });
    const link = await screen.findByRole("link", {
      name: "Voir la page publique",
    });
    expect(link.getAttribute("href")).toBe("/tournaments/winter-cup");
  });

  it("says a draft has no public page yet", async () => {
    setup([]);
    await screen.findByText(/Le tournoi est privé/);
    expect(
      screen.queryByRole("link", { name: "Voir la page publique" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Publier le tournoi" }),
    ).toBeTruthy();
  });

  it("publishes the draft, which opens its page and its registration", async () => {
    const { fake, started, ui } = setup([]);
    fake.set("POST /tournaments/t1/publish", [
      200,
      { ...draft, status: "published" },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Publier le tournoi" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Le tournoi est publié : ses inscriptions sont ouvertes.",
      ),
    );
    expect(started).toHaveBeenCalledWith("winter-cup");
    expect(
      screen.getByRole("link", { name: "Voir la page publique" }),
    ).toBeTruthy();
    // Still set up: its teams can change until the bracket exists
    expect(screen.queryByText(/Le tournoi a démarré/)).toBeNull();
  });

  it("starts a copy from the format of its source", async () => {
    const { fake, ui } = setup([entry("Alpha"), entry("Bravo")], draft, {
      source: { id: "t0", name: "Winter Cup 2026" },
      plan: {
        format: "double_elim",
        seeding: "auto",
        bestOf: 3,
        grandFinalReset: false,
      },
    });
    expect(
      await screen.findByText(
        "Format repris de « Winter Cup 2026 » : vérifie-le avant de générer l'arbre.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText(/^Double élimination/)).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.getByLabelText("Revanche en grande finale")).toHaveProperty(
      "checked",
      false,
    );
    expect(screen.getByLabelText("Format des matchs")).toHaveProperty(
      "value",
      "3",
    );

    fake.set("POST /tournaments/t1/bracket", [201, {}]);
    fake.set("GET /tournaments/t1", [200, { ...draft, status: "running" }]);
    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await ui.click(
      screen.getByRole("button", { name: "Confirmer la génération" }),
    );
    await waitFor(() =>
      expect(fake.count("POST /tournaments/t1/bracket")).toBe(1),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /tournaments/t1/bracket")?.body,
    ).toEqual({
      seeding: "auto",
      format: "double_elim",
      bestOf: 3,
      grandFinalReset: false,
    });
  });

  it("keeps the usual defaults when the plan cannot be read", async () => {
    const { fake } = setup([entry("Alpha"), entry("Bravo")]);
    fake.set("GET /tournaments/t1/bracket/plan", [500, {}]);
    expect(await screen.findByLabelText(/^Élimination simple/)).toHaveProperty(
      "checked",
      true,
    );
    expect(screen.queryByText(/Format repris de/)).toBeNull();
  });

  it("offers a started tournament for duplication", async () => {
    setup([], { ...draft, status: "finished" });
    expect(
      await screen.findByRole("button", { name: "Créer la copie" }),
    ).toBeTruthy();
  });

  it("passes the axe checks, removal and deletion confirmations shown", async () => {
    const { ui, container } = setup([entry("Alpha"), entry("Bravo")]);
    await ui.click(
      await screen.findByRole("button", { name: "Retirer Alpha" }),
    );
    await ui.click(
      screen.getByRole("button", { name: "Supprimer le tournoi" }),
    );
    await expectNoAxeViolations(container);
  });

  it("passes the axe checks, manual seeding and confirmation shown", async () => {
    const { ui, container } = setup([entry("Alpha"), entry("Bravo")]);
    await ui.click(await screen.findByLabelText(/^Manuel/));
    await ui.click(screen.getByRole("button", { name: "Générer l'arbre" }));
    await expectNoAxeViolations(container);
  });
});

describe("TournamentSetup next step and navigation (#115)", () => {
  const nextStep = async () =>
    within(await screen.findByRole("region", { name: "Prochaine étape" }));

  it("asks a draft to be published", async () => {
    setup([]);
    const step = await nextStep();
    expect(step.getByText(/Le tournoi est privé/)).toBeTruthy();
    expect(
      step.getByRole("button", { name: "Publier le tournoi" }),
    ).toBeTruthy();
  });

  it("asks for two teams before the bracket", async () => {
    setup([entry("Alpha")], { ...draft, status: "published" });
    const step = await nextStep();
    expect(step.getByText(/il y en a 1/)).toBeTruthy();
    expect(
      step
        .getByRole("link", { name: "Voir les participants" })
        .getAttribute("href"),
    ).toBe("/admin/tournaments/t1#participants");
  });

  it("points to the bracket once teams are in", async () => {
    setup([entry("Alpha"), entry("Bravo")], { ...draft, status: "published" });
    const step = await nextStep();
    expect(step.getByText(/2 équipes sont inscrites/)).toBeTruthy();
    expect(
      step.getByRole("link", { name: "Aller à l'arbre" }).getAttribute("href"),
    ).toBe("/admin/tournaments/t1#arbre");
    expect(document.getElementById("arbre")).toBeTruthy();
  });

  it("says a running tournament finishes with its last result", async () => {
    setup([entry("Alpha", 1), entry("Bravo", 2)], {
      ...draft,
      status: "running",
    });
    const step = await nextStep();
    expect(step.getByText(/se termine de lui-même/)).toBeTruthy();
    expect(
      step
        .getByRole("link", { name: "Saisir les résultats" })
        .getAttribute("href"),
    ).toBe("/admin/tournaments/t1/results");
  });

  it("offers corrections once finished", async () => {
    setup([], { ...draft, status: "finished" });
    const step = await nextStep();
    expect(
      step.getByRole("link", { name: "Corriger un résultat" }),
    ).toBeTruthy();
  });

  it("links the sections of a draft, and the results once started", async () => {
    const { unmount } = setup([]);
    const nav = await screen.findByRole("navigation", {
      name: "Administration du tournoi",
    });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Configuration", "Participants", "Barème", "Arbre"]);
    expect(
      within(nav)
        .getByRole("link", { name: "Configuration" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(document.getElementById("participants")).toBeTruthy();
    unmount();

    setup([], { ...draft, status: "running" });
    const started = await screen.findByRole("navigation", {
      name: "Administration du tournoi",
    });
    expect(
      within(started)
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual([
      "Configuration",
      "Participants",
      "Horaires",
      "Barème",
      "Résultats",
    ]);
  });

  it("deletes a draft once confirmed, then goes back to the list", async () => {
    mockRouter.push.mockClear();
    const { fake, started, ui } = setup([]);
    await ui.click(
      await screen.findByRole("button", { name: "Supprimer le tournoi" }),
    );
    const question = screen.getByRole("group", {
      name: "Supprimer Winter Cup ?",
    });
    expect(question.textContent).toContain(
      "Cette action ne peut pas être annulée.",
    );
    fake.set("DELETE /tournaments/t1", [204]);
    await ui.click(
      within(question).getByRole("button", {
        name: "Supprimer définitivement",
      }),
    );
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/admin/tournaments"),
    );
    expect(fake.count("DELETE /tournaments/t1")).toBe(1);
    expect(toastMessages("polite")).toEqual(["Tournoi Winter Cup supprimé."]);
    // A draft has no public page to refresh
    expect(started).not.toHaveBeenCalled();
  });

  it("warns that a published tournament loses its registrations", async () => {
    const { fake, started, ui } = setup([entry("Alpha"), entry("Bravo")], {
      ...draft,
      status: "published",
    });
    await ui.click(
      await screen.findByRole("button", { name: "Supprimer le tournoi" }),
    );
    expect(
      screen.getByRole("group", { name: "Supprimer Winter Cup ?" }).textContent,
    ).toContain("ses 2 inscriptions, ses invitations et sa page publique");
    fake.set("DELETE /tournaments/t1", [204]);
    await ui.click(
      screen.getByRole("button", { name: "Supprimer définitivement" }),
    );
    await waitFor(() => expect(started).toHaveBeenCalledWith("winter-cup"));
  });

  it("explains why a started tournament cannot be deleted", async () => {
    setup([], { ...draft, status: "running" });
    expect(
      await screen.findByText(/Un tournoi démarré ne peut plus être supprimé/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Supprimer le tournoi" }),
    ).toBeNull();
  });

  it("explains a deletion the server refuses", async () => {
    mockRouter.push.mockClear();
    const { fake, ui } = setup([]);
    fake.set("DELETE /tournaments/t1", [
      409,
      {
        message:
          "This tournament is running: only a draft tournament can be deleted",
      },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Supprimer le tournoi" }),
    );
    await ui.click(
      screen.getByRole("button", { name: "Supprimer définitivement" }),
    );
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Ce tournoi est en cours : seul un brouillon peut encore changer.",
      ]),
    );
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
