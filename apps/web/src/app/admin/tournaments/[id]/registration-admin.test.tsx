/**
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it } from "@jest/globals";
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  AdminRegistration,
  RegistrationSummary,
  TournamentInvite,
} from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { RegistrationAdmin } from "./registration-admin";

const rules = (
  over: Partial<RegistrationSummary> = {},
): RegistrationSummary => ({
  open: true,
  closedReason: null,
  participantKind: "team",
  capacity: 8,
  visibility: "public",
  registrationMode: "approval",
  teamMinStarters: 1,
  teamMaxStarters: 1,
  teamMaxSubstitutes: 0,
  registered: 3,
  waitlisted: 1,
  pending: 1,
  ...over,
});

const entry = (
  name: string,
  status: AdminRegistration["status"],
): AdminRegistration => ({
  id: `r-${name}`,
  status,
  createdAt: "2026-12-10T10:00:00.000Z",
  team: { id: `t-${name}`, name, tag: null, members: 5 },
  player: null,
});

function setup(
  over: {
    summary?: RegistrationSummary;
    entries?: AdminRegistration[];
    invites?: TournamentInvite[];
    editable?: boolean;
  } = {},
) {
  const fake = fakeApi({
    "GET /tournaments/c1/registration": [200, over.summary ?? rules()],
    "GET /tournaments/c1/registrations": [
      200,
      over.entries ?? [entry("Alpha", "pending"), entry("Bravo", "registered")],
    ],
    "GET /tournaments/c1/invites": [200, over.invites ?? []],
    "GET /teams": [
      200,
      [
        { id: "t-Alpha", name: "Alpha" },
        { id: "t-Bravo", name: "Bravo" },
      ],
    ],
    "GET /players": [200, [{ id: "p1", handle: "Nova" }]],
  });
  const view = render(
    withToasts(
      <RegistrationAdmin
        tournamentId="c1"
        slug="winter-cup"
        editable={over.editable ?? true}
      />,
    ),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

afterEach(cleanup);

describe("RegistrationAdmin", () => {
  it("counts the entries and passes the axe checks", async () => {
    const { container } = setup();
    expect(
      await screen.findByText(
        /3 inscrits sur 8 places, 1 sur liste d'attente, 1 à valider/,
      ),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("saves the places, the access, the validation and the roster limits", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /tournaments/c1/registration", [200, rules()]);
    const capacity = await screen.findByLabelText("Nombre de places");
    await ui.clear(capacity);
    await ui.type(capacity, "16");
    await ui.selectOptions(screen.getByLabelText("Accès"), "invite_only");
    await ui.selectOptions(screen.getByLabelText("Validation"), "open");
    await ui.clear(screen.getByLabelText("Titulaires au maximum"));
    await ui.type(screen.getByLabelText("Titulaires au maximum"), "5");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer les réglages" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain(
        "Les réglages d'inscription sont enregistrés.",
      ),
    );
    expect(
      fake.calls.find((c) => c.route === "PUT /tournaments/c1/registration")
        ?.body,
    ).toEqual({
      capacity: 16,
      visibility: "invite_only",
      registrationMode: "open",
      teamMinStarters: 1,
      teamMaxStarters: 5,
      teamMaxSubstitutes: 0,
    });
  });

  it("removes the limit when the places are left empty", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /tournaments/c1/registration", [200, rules()]);
    await ui.clear(await screen.findByLabelText("Nombre de places"));
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer les réglages" }),
    );
    await waitFor(() =>
      expect(fake.count("PUT /tournaments/c1/registration")).toBe(1),
    );
    expect(
      (
        fake.calls.find((c) => c.route === "PUT /tournaments/c1/registration")
          ?.body as { capacity: unknown }
      ).capacity,
    ).toBeNull();
  });

  it("explains next to the field that places cannot go below the ones taken", async () => {
    const { fake, ui } = setup();
    fake.set("PUT /tournaments/c1/registration", [
      400,
      {
        message: ["capacity cannot be below the 3 place(s) already taken"],
        errors: {
          capacity: ["capacity cannot be below the 3 place(s) already taken"],
        },
      },
    ]);
    const capacity = await screen.findByLabelText("Nombre de places");
    await ui.clear(capacity);
    await ui.type(capacity, "2");
    await ui.click(
      screen.getByRole("button", { name: "Enregistrer les réglages" }),
    );
    expect(
      await screen.findByText(
        /ne peut pas être sous 3 : ces places sont déjà prises/,
      ),
    ).toBeTruthy();
    expect(capacity.getAttribute("aria-invalid")).toBe("true");
  });

  it("accepts a pending entry, and refuses another after a confirmation", async () => {
    const { fake, ui } = setup({
      entries: [entry("Alpha", "pending"), entry("Charlie", "pending")],
    });
    fake.set("PATCH /tournaments/c1/registrations/r-Alpha", [200, []]);
    fake.set("PATCH /tournaments/c1/registrations/r-Charlie", [200, []]);
    await ui.click(
      await screen.findByRole("button", { name: "Accepter Alpha" }),
    );
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Alpha est acceptée."),
    );
    expect(
      fake.calls.find(
        (c) => c.route === "PATCH /tournaments/c1/registrations/r-Alpha",
      )?.body,
    ).toEqual({ decision: "accepted" });

    await ui.click(screen.getByRole("button", { name: "Refuser Charlie" }));
    expect(fake.count("PATCH /tournaments/c1/registrations/r-Charlie")).toBe(0);
    await ui.click(
      screen.getByRole("button", { name: "Refuser l'inscription" }),
    );
    await waitFor(() =>
      expect(fake.count("PATCH /tournaments/c1/registrations/r-Charlie")).toBe(
        1,
      ),
    );
    expect(
      fake.calls.find(
        (c) => c.route === "PATCH /tournaments/c1/registrations/r-Charlie",
      )?.body,
    ).toEqual({ decision: "refused" });
  });

  it("shows every status in words and offers answers for pending entries only", async () => {
    setup({
      entries: [
        entry("Alpha", "pending"),
        entry("Bravo", "registered"),
        entry("Delta", "refused"),
      ],
    });
    expect(
      await screen.findByText(/Refusée par l'organisateur · demandée le/),
    ).toBeTruthy();
    const bravo = screen.getByText("Bravo").closest("li") as HTMLElement;
    expect(within(bravo).queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Accepter / })).toHaveLength(
      1,
    );
  });

  it("has no answer to give once registration is closed", async () => {
    setup({
      summary: rules({ open: false, closedReason: "started" }),
      editable: false,
    });
    expect(
      await screen.findByText(/Les inscriptions sont fermées/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Accepter / })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Réglages" })).toBeNull();
  });

  it("invites a team from the list, in an invite-only tournament", async () => {
    const { fake, ui } = setup({
      summary: rules({ visibility: "invite_only" }),
    });
    fake.set("POST /tournaments/c1/invites", [201, []]);
    await screen.findByRole("option", { name: "Alpha" });
    await ui.selectOptions(
      screen.getByLabelText("Inviter une équipe"),
      "t-Alpha",
    );
    await ui.click(screen.getByRole("button", { name: "Inviter" }));
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Équipe invitée."),
    );
    expect(
      fake.calls.find((c) => c.route === "POST /tournaments/c1/invites")?.body,
    ).toEqual({ teamId: "t-Alpha" });
  });

  it("invites a player in a solo tournament", async () => {
    const { fake, ui } = setup({
      summary: rules({ visibility: "invite_only", participantKind: "player" }),
    });
    fake.set("POST /tournaments/c1/invites", [201, []]);
    await screen.findByRole("option", { name: "Nova" });
    await ui.selectOptions(screen.getByLabelText("Inviter un joueur"), "p1");
    await ui.click(screen.getByRole("button", { name: "Inviter" }));
    await waitFor(() =>
      expect(
        fake.calls.find((c) => c.route === "POST /tournaments/c1/invites")
          ?.body,
      ).toEqual({ playerId: "p1" }),
    );
  });

  it("makes a link, shows it for the registration page, and revokes it", async () => {
    const link: TournamentInvite = {
      id: "i1",
      token: "tok-abc",
      createdAt: "2026-12-10T10:00:00.000Z",
      state: "open",
      team: null,
      player: null,
    };
    const { fake, ui } = setup({
      summary: rules({ visibility: "invite_only" }),
      invites: [link],
    });
    fake.set("DELETE /tournaments/c1/invites/i1", [200, []]);
    const input = (await screen.findByLabelText(
      /Lien d'invitation/,
    )) as HTMLInputElement;
    expect(input.value).toBe(
      `${window.location.origin}/tournaments/winter-cup/registration?invitation=tok-abc`,
    );
    await ui.click(
      screen.getByRole("button", { name: "Révoquer l'invitation" }),
    );
    await ui.click(screen.getByRole("button", { name: "Révoquer" }));
    await waitFor(() =>
      expect(toastMessages("polite")).toContain("Invitation révoquée."),
    );
  });

  it("shows a spent invitation without a link", async () => {
    setup({
      summary: rules({ visibility: "invite_only" }),
      invites: [
        {
          id: "i2",
          token: "x",
          createdAt: "2026-12-10T10:00:00.000Z",
          state: "used",
          team: { id: "t-Alpha", name: "Alpha", tag: null },
          player: null,
        },
      ],
    });
    expect(await screen.findByText("Pour Alpha")).toBeTruthy();
    expect(screen.getByText("Utilisée")).toBeTruthy();
    expect(screen.queryByLabelText(/Lien d'invitation/)).toBeNull();
  });

  it("says invitations need an invite-only tournament", async () => {
    setup();
    expect(
      await screen.findByText(
        /Les invitations servent aux tournois sur invitation/,
      ),
    ).toBeTruthy();
  });
});
