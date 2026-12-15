/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TeamRoster } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { TeamRosterView } from "./team-roster-view";

const roster = (over: Partial<TeamRoster> = {}): TeamRoster => ({
  id: "t1",
  name: "Comets",
  tag: "CMT",
  captainPlayerId: "p1",
  isCaptain: true,
  members: [
    {
      id: "p1",
      handle: "Skipper",
      isSubstitute: false,
      role: null,
      joinedOn: "2026-12-01",
    },
    {
      id: "p2",
      handle: "Rookie",
      isSubstitute: false,
      role: "Support",
      joinedOn: "2026-12-05",
    },
  ],
  requests: [
    {
      id: "q1",
      createdAt: "2026-12-10T10:00:00.000Z",
      player: { id: "p3", handle: "Asker" },
    },
  ],
  invites: [
    {
      id: "i1",
      token: "tok-abc",
      createdAt: "2026-12-10T10:00:00.000Z",
      expiresAt: "2026-12-17T10:00:00.000Z",
    },
  ],
  ...over,
});

function setup(team: TeamRoster | [number, unknown] = roster()) {
  const fake = fakeApi({
    "GET /me/teams/t1": Array.isArray(team) ? team : [200, team],
  });
  const view = render(withToasts(<TeamRosterView id="t1" />));
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);
beforeEach(() => {
  mockRouter.push.mockClear();
});

describe("TeamRosterView, as the captain", () => {
  it("shows the roster in words, the requests and the links, with no axe violation", async () => {
    const { container } = setup();
    expect(
      await screen.findByRole("heading", { name: "Comets [CMT]", level: 1 }),
    ).toBeTruthy();
    const skipper = screen.getByText("Skipper").closest("li") as HTMLElement;
    expect(within(skipper).getByText("Capitaine")).toBeTruthy();
    const rookie = screen.getByText("Rookie").closest("li") as HTMLElement;
    expect(within(rookie).getByText("Titulaire · Support")).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Demandes pour rejoindre (1)" }),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(/Lien valable jusqu'au 17 décembre 2026/),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("marks a member as a substitute, then back as a starter", async () => {
    const { fake, ui } = setup();
    fake.set("PATCH /me/teams/t1/members/p2", (body) => [
      200,
      roster({
        members: [
          roster().members[0],
          {
            ...roster().members[1],
            isSubstitute: (body as { isSubstitute: boolean }).isSubstitute,
          },
        ],
      }),
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Passer Rookie remplaçant" }),
    );
    const rookie = (await screen.findByText(/Remplaçant · Support/)).closest(
      "li",
    ) as HTMLElement;
    expect(
      fake.calls.find((c) => c.route === "PATCH /me/teams/t1/members/p2")?.body,
    ).toEqual({ isSubstitute: true });
    expect(toastMessages("polite")).toContain("Rookie est remplaçant.");
    await ui.click(
      within(rookie).getByRole("button", { name: "Passer Rookie titulaire" }),
    );
    expect(await screen.findByText("Titulaire · Support")).toBeTruthy();
  });

  it("asks before removing a member, then removes them", async () => {
    const { fake, ui } = setup();
    fake.set("DELETE /me/teams/t1/members/p2", [
      200,
      roster({ members: [roster().members[0]] }),
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Retirer Rookie" }),
    );
    expect(fake.count("DELETE /me/teams/t1/members/p2")).toBe(0);
    await ui.click(screen.getByRole("button", { name: "Retirer de l'équipe" }));
    await waitFor(() => expect(screen.queryByText("Rookie")).toBeNull());
    expect(toastMessages("polite")).toContain(
      "Rookie ne fait plus partie de l'équipe.",
    );
  });

  it("hands over the captain role after a confirmation", async () => {
    const { fake, ui } = setup();
    fake.set("POST /me/teams/t1/captain", [
      200,
      roster({
        captainPlayerId: "p2",
        isCaptain: false,
        requests: [],
        invites: [],
      }),
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Nommer Rookie capitaine" }),
    );
    await ui.click(screen.getByRole("button", { name: "Nommer capitaine" }));
    await waitFor(() =>
      expect(screen.getByText(/Tu fais partie de cette équipe/)).toBeTruthy(),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /me/teams/t1/captain")?.body,
    ).toEqual({ playerId: "p2" });
    // The former captain no longer manages
    expect(screen.queryByRole("button", { name: /Retirer/ })).toBeNull();
  });

  it("accepts and refuses requests", async () => {
    const { fake, ui } = setup(
      roster({
        requests: [
          {
            id: "q1",
            createdAt: "2026-12-10T10:00:00.000Z",
            player: { id: "p3", handle: "Asker" },
          },
          {
            id: "q2",
            createdAt: "2026-12-11T10:00:00.000Z",
            player: { id: "p4", handle: "Other" },
          },
        ],
      }),
    );
    fake.set("PATCH /me/teams/t1/requests/q1", [
      200,
      roster({
        requests: [
          {
            id: "q2",
            createdAt: "2026-12-11T10:00:00.000Z",
            player: { id: "p4", handle: "Other" },
          },
        ],
      }),
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Accepter Asker" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Asker a rejoint l'équipe."),
    );
    expect(
      fake.calls.find((c) => c.route === "PATCH /me/teams/t1/requests/q1")
        ?.body,
    ).toEqual({ decision: "accepted" });

    fake.set("PATCH /me/teams/t1/requests/q2", [200, roster({ requests: [] })]);
    await ui.click(screen.getByRole("button", { name: "Refuser Other" }));
    expect(await screen.findByText("Aucune demande en attente.")).toBeTruthy();
    expect(
      fake.calls.find((c) => c.route === "PATCH /me/teams/t1/requests/q2")
        ?.body,
    ).toEqual({ decision: "refused" });
  });

  it("creates a link with the chosen duration and revokes it", async () => {
    const { fake, ui } = setup(roster({ invites: [] }));
    fake.set("POST /me/teams/t1/invites", [201, roster()]);
    await ui.selectOptions(await screen.findByLabelText("Durée du lien"), "30");
    await ui.click(
      screen.getByRole("button", { name: "Créer un lien d'invitation" }),
    );
    const input = (await screen.findByLabelText(
      /Lien valable jusqu'au/,
    )) as HTMLInputElement;
    expect(
      fake.calls.find((c) => c.route === "POST /me/teams/t1/invites")?.body,
    ).toEqual({ expiresInDays: 30 });
    expect(input.value).toBe(`${window.location.origin}/join/tok-abc`);
    expect(input.readOnly).toBe(true);

    fake.set("DELETE /me/teams/t1/invites/i1", [200, roster({ invites: [] })]);
    await ui.click(screen.getByRole("button", { name: "Révoquer le lien" }));
    await ui.click(screen.getByRole("button", { name: "Révoquer le lien" }));
    expect(
      await screen.findByText("Aucun lien ouvert pour l'instant."),
    ).toBeTruthy();
  });

  it("leaves the team after a confirmation and goes back to the player space", async () => {
    const { fake, ui } = setup();
    fake.set("POST /me/teams/t1/leave", [204]);
    await ui.click(
      await screen.findByRole("button", { name: "Quitter l'équipe" }),
    );
    await ui.click(screen.getByRole("button", { name: "Quitter l'équipe" }));
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/me/player"),
    );
  });

  it("explains in French why a captain cannot leave", async () => {
    const { fake, ui } = setup();
    fake.set("POST /me/teams/t1/leave", [
      409,
      {
        message:
          "The captain must hand over the captain role before leaving the team",
      },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Quitter l'équipe" }),
    );
    await ui.click(screen.getByRole("button", { name: "Quitter l'équipe" }));
    await waitFor(() =>
      expect(toastMessages("error")[0]).toMatch(
        /passe d'abord le rôle à un autre membre/,
      ),
    );
  });
});

describe("TeamRosterView, as a member", () => {
  const member = roster({ isCaptain: false, requests: [], invites: [] });

  it("reads the roster without any captain control", async () => {
    const { container } = setup(member);
    expect(await screen.findByText(/Seul le capitaine la gère/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Passer|Retirer|Nommer/ }),
    ).toBeNull();
    expect(
      screen.queryByRole("heading", { name: /Liens d'invitation/ }),
    ).toBeNull();
    expect(screen.queryByRole("heading", { name: /Demandes/ })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Quitter l'équipe" }),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });
});

describe("TeamRosterView, when it cannot be read", () => {
  it("says so and leads back to the player space", async () => {
    setup([403, { message: "Only the members of a team can open it" }]);
    expect(
      await screen.findByText(/Seuls les membres|Tu n'as pas les droits/),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Retour à mon espace joueur" })
        .getAttribute("href"),
    ).toBe("/me/player");
  });
});
