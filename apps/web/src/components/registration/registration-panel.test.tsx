/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { afterEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MyRegistration, RegistrationSummary } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { RegistrationPanel } from "./registration-panel";

const tournament = {
  id: "c1",
  slug: "winter-cup",
  name: "Winter Cup",
  game: { id: "g1", name: "Rocket League" },
  description: null,
  startsAt: null,
  endsAt: null,
  timezone: "Europe/Paris",
  status: "published",
  owner: { id: "u1", displayName: "admin" },
};

const rules = (
  over: Partial<RegistrationSummary> = {},
): RegistrationSummary => ({
  open: true,
  closedReason: null,
  participantKind: "team",
  capacity: 8,
  visibility: "public",
  registrationMode: "open",
  teamMinStarters: 2,
  teamMaxStarters: 3,
  teamMaxSubstitutes: 1,
  registered: 3,
  waitlisted: 0,
  pending: 0,
  ...over,
});

const captain = (
  over: Partial<MyRegistration["teams"][number]> = {},
): MyRegistration => ({
  participantKind: "team",
  player: { id: "p1", handle: "Skipper" },
  solo: null,
  teams: [
    {
      id: "t1",
      name: "Comets",
      tag: "CMT",
      starters: 2,
      substitutes: 0,
      invited: false,
      ...over,
    },
  ],
});

function setup(
  mine: MyRegistration | null,
  summary = rules(),
  props: { inviteToken?: string } = {},
) {
  const fake = fakeApi({
    "GET /auth/me": mine ? [200, user] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "GET /tournaments/winter-cup": [200, tournament],
    "GET /tournaments/c1/registration": [200, summary],
    ...(mine
      ? {
          "GET /tournaments/c1/registration/me": [200, mine] as [
            number,
            unknown,
          ],
        }
      : {}),
  });
  const view = render(
    withToasts(
      <AuthProvider>
        <RegistrationPanel slug="winter-cup" {...props} />
      </AuthProvider>,
    ),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);

describe("RegistrationPanel", () => {
  it("tells the rules of the tournament in words", async () => {
    const { container } = setup(captain());
    expect(await screen.findByText(/3 places prises sur 8/)).toBeTruthy();
    expect(
      screen.getByText("Inscription directe, sans validation."),
    ).toBeTruthy();
    expect(
      screen.getByText(/Équipes : de 2 à 3 titulaires, 1 remplaçant au plus/),
    ).toBeTruthy();
    expect(screen.getByText("Les inscriptions sont ouvertes.")).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("registers the team of the captain", async () => {
    const { fake, ui } = setup(captain());
    fake.set("POST /tournaments/c1/registrations", [
      201,
      { id: "r1", status: "registered", team: { id: "t1", name: "Comets" } },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Inscrire Comets" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")[0]).toBe(
        "Ton équipe est inscrite. L'inscription est confirmée.",
      ),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /tournaments/c1/registrations")
        ?.body,
    ).toEqual({ teamId: "t1" });
    // The page reads the entry again
    expect(fake.count("GET /tournaments/c1/registration/me")).toBe(2);
  });

  it("says the entry waits for the organizer, or for a free place", async () => {
    const { fake, ui } = setup(
      captain(),
      rules({ registrationMode: "approval" }),
    );
    fake.set("POST /tournaments/c1/registrations", [
      201,
      { id: "r1", status: "pending", team: null },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Inscrire Comets" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")[0]).toMatch(
        /l'organisateur doit la valider/,
      ),
    );
  });

  it("shows each status in words, and withdraws after a confirmation", async () => {
    const { fake, ui } = setup(
      captain({ registration: { id: "r1", status: "waitlisted" } }),
      rules({ registered: 8, waitlisted: 1 }),
    );
    fake.set("DELETE /tournaments/c1/registrations/r1", [204]);
    expect(await screen.findByText("Sur liste d'attente")).toBeTruthy();
    expect(screen.getByText(/1 sur liste d'attente/)).toBeTruthy();
    await ui.click(screen.getByRole("button", { name: "Retirer Comets" }));
    expect(fake.count("DELETE /tournaments/c1/registrations/r1")).toBe(0);
    await ui.click(
      screen.getByRole("button", { name: "Retirer l'inscription" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("L'inscription est retirée."),
    );
  });

  it("shows a refusal and offers no way back", async () => {
    setup(captain({ registration: { id: "r1", status: "refused" } }));
    expect(await screen.findByText("Refusée par l'organisateur")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /Inscrire|Retirer/ }),
    ).toBeNull();
  });

  it("explains a roster that does not fit and blocks the button", async () => {
    setup(captain({ starters: 1 }));
    expect(
      await screen.findByText("L'équipe a 1 titulaire : il en faut de 2 à 3."),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Inscrire Comets",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("shows the roster error the server gives, next to the team", async () => {
    const { fake, ui } = setup(captain());
    fake.set("POST /tournaments/c1/registrations", [
      400,
      {
        message: ["The roster needs between 2 and 3 starter(s): it has 1"],
        errors: {
          teamId: ["The roster needs between 2 and 3 starter(s): it has 1"],
        },
      },
    ]);
    await ui.click(
      await screen.findByRole("button", { name: "Inscrire Comets" }),
    );
    expect(
      await screen.findByText(
        /L'équipe compte 1 titulaire : il en faut de 2 à 3/,
      ),
    ).toBeTruthy();
  });

  it("says why registration is closed, and offers no button", async () => {
    setup(captain(), rules({ open: false, closedReason: "started" }));
    expect(
      await screen.findByText(
        "Les inscriptions sont fermées : le tournoi a commencé.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Inscrire/ })).toBeNull();
  });

  it("sends the invitation of the link, and says an invite-only tournament", async () => {
    const { fake, ui } = setup(
      captain(),
      rules({ visibility: "invite_only" }),
      { inviteToken: "tok-1" },
    );
    fake.set("POST /tournaments/c1/registrations", [
      201,
      { id: "r1", status: "registered", team: null },
    ]);
    expect(screen.queryByText(/Ce tournoi est sur invitation/)).toBeNull();
    await ui.click(
      await screen.findByRole("button", { name: "Inscrire Comets" }),
    );
    await waitFor(() =>
      expect(
        fake.calls.find((c) => c.route === "POST /tournaments/c1/registrations")
          ?.body,
      ).toEqual({
        teamId: "t1",
        inviteToken: "tok-1",
      }),
    );
  });

  it("tells a visitor without an invitation that the tournament is invite-only", async () => {
    setup(captain(), rules({ visibility: "invite_only" }));
    expect(
      await screen.findByText(/Ce tournoi est sur invitation/),
    ).toBeTruthy();
  });

  it("registers a player alone in a solo tournament", async () => {
    const solo: MyRegistration = {
      participantKind: "player",
      player: { id: "p1", handle: "Nova" },
      teams: [],
      solo: { invited: false },
    };
    const { fake, ui } = setup(solo, rules({ participantKind: "player" }));
    fake.set("POST /tournaments/c1/registrations", [
      201,
      { id: "r1", status: "registered", team: null },
    ]);
    expect(await screen.findByText(/Tournoi en solo/)).toBeTruthy();
    await ui.click(screen.getByRole("button", { name: "S'inscrire" }));
    await waitFor(() =>
      expect(toastMessages("polite")[0]).toMatch(/Tu es inscrit/),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /tournaments/c1/registrations")
        ?.body,
    ).toEqual({});
  });

  it("sends a visitor to sign in, and a spectator to create a player profile", async () => {
    const out = setup(null);
    expect(
      await screen.findByRole("link", { name: "Connecte-toi" }),
    ).toBeTruthy();
    out.unmount();
    setup({ participantKind: "team", player: null, teams: [], solo: null });
    expect(
      await screen.findByRole("link", {
        name: "Crée-le dans ton espace joueur",
      }),
    ).toBeTruthy();
  });

  it("explains that only a captain registers a team", async () => {
    setup({ ...captain(), teams: [] });
    expect(
      await screen.findByText(/Seul le capitaine inscrit son équipe/),
    ).toBeTruthy();
  });
});
