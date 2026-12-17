/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { TournamentForm } from "./tournament-form";

describe("TournamentForm", () => {
  beforeEach(() => {
    mockRouter.push.mockClear();
  });

  it("creates the tournament and opens its setup page", async () => {
    const fake = fakeApi({
      "POST /tournaments": [201, { id: "t1", name: "Winter Cup" }],
    });
    const ui = userEvent.setup();
    render(<TournamentForm />);

    await ui.type(screen.getByLabelText("Nom"), "Winter Cup");
    await ui.type(screen.getByLabelText("Jeu"), "Rocket League");
    await ui.type(screen.getByLabelText(/^Début/), "2026-12-05T14:00");
    await ui.click(screen.getByRole("button", { name: "Créer le tournoi" }));

    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/admin/tournaments/t1"),
    );
    expect(fake.calls[0].body).toEqual({
      name: "Winter Cup",
      game: "Rocket League",
      participantKind: "team",
      venueMode: "online",
      timezone: "Europe/Paris",
      // Typed in Paris time, sent as an instant
      startsAt: "2026-12-05T13:00:00.000Z",
    });
  });

  it("sends the team sizes, the venue, the rules and the time zone", async () => {
    const fake = fakeApi({
      "POST /tournaments": [201, { id: "t1", name: "Winter Cup" }],
    });
    const ui = userEvent.setup();
    const { container } = render(<TournamentForm />);

    await ui.type(screen.getByLabelText("Nom"), "Winter Cup");
    await ui.type(screen.getByLabelText("Jeu"), "Rocket League");
    await ui.type(screen.getByLabelText(/^Titulaires au minimum/), "3");
    await ui.type(screen.getByLabelText(/^Titulaires au maximum/), "3");
    await ui.type(screen.getByLabelText(/^Remplaçants au maximum/), "1");
    // The address only shows for a tournament on site
    expect(screen.queryByLabelText("Adresse")).toBeNull();
    await ui.click(screen.getByRole("radio", { name: "Sur place" }));
    await ui.type(screen.getByLabelText("Adresse"), "Hall 3, Lyon");
    await ui.type(screen.getByLabelText(/^Règlement/), "Best of 3");
    await ui.selectOptions(
      screen.getByLabelText("Fuseau horaire"),
      "America/New_York",
    );
    expect(screen.getAllByText("Heure de New York")).toHaveLength(2);
    await ui.type(screen.getByLabelText(/^Début/), "2026-12-05T14:00");
    await expectNoAxeViolations(container);
    await ui.click(screen.getByRole("button", { name: "Créer le tournoi" }));

    await waitFor(() => expect(fake.calls).toHaveLength(1));
    expect(fake.calls[0].body).toEqual({
      name: "Winter Cup",
      game: "Rocket League",
      participantKind: "team",
      teamMinStarters: 3,
      teamMaxStarters: 3,
      teamMaxSubstitutes: 1,
      venueMode: "onsite",
      venue: "Hall 3, Lyon",
      rulesText: "Best of 3",
      timezone: "America/New_York",
      startsAt: "2026-12-05T19:00:00.000Z",
    });
  });

  it("asks no team size for a solo tournament", async () => {
    const fake = fakeApi({
      "POST /tournaments": [201, { id: "t1", name: "Chess Open" }],
    });
    const ui = userEvent.setup();
    render(<TournamentForm />);

    await ui.type(screen.getByLabelText("Nom"), "Chess Open");
    await ui.type(screen.getByLabelText("Jeu"), "Chess");
    await ui.click(screen.getByRole("radio", { name: "En solo" }));
    expect(screen.queryByLabelText(/^Titulaires/)).toBeNull();
    await ui.click(screen.getByRole("button", { name: "Créer le tournoi" }));

    await waitFor(() => expect(fake.calls).toHaveLength(1));
    expect(fake.calls[0].body).toMatchObject({ participantKind: "player" });
    expect(fake.calls[0].body).not.toHaveProperty("teamMinStarters");
  });

  it("shows a missing venue next to its field", async () => {
    fakeApi({
      "POST /tournaments": [
        400,
        {
          message: ["venue is required for an onsite or mixed tournament"],
          errors: {
            venue: ["venue is required for an onsite or mixed tournament"],
          },
        },
      ],
    });
    const ui = userEvent.setup();
    const { container } = render(<TournamentForm />);

    await ui.type(screen.getByLabelText("Nom"), "Winter Cup");
    await ui.type(screen.getByLabelText("Jeu"), "Rocket League");
    await ui.click(screen.getByRole("radio", { name: /^Mixte/ }));
    await ui.click(screen.getByRole("button", { name: "Créer le tournoi" }));

    const venue = screen.getByLabelText("Adresse");
    await waitFor(() => expect(document.activeElement).toBe(venue));
    expect(venue.getAttribute("aria-invalid")).toBe("true");
    expect(
      screen.getByText(/«Adresse» est obligatoire pour un tournoi sur place/),
    ).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("shows each error next to its field and focuses the first one", async () => {
    fakeApi({
      "POST /tournaments": [
        400,
        {
          message: ["name must be between 3 and 80 characters"],
          errors: {
            name: ["name must be between 3 and 80 characters"],
            endsAt: ["endsAt must be after startsAt"],
          },
        },
      ],
    });
    const ui = userEvent.setup();
    const { container } = render(<TournamentForm />);

    await ui.type(screen.getByLabelText("Nom"), "WC");
    await ui.click(screen.getByRole("button", { name: "Créer le tournoi" }));

    const name = screen.getByLabelText("Nom");
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(name.getAttribute("aria-describedby")).toContain("-error");
    // In French, with how to fix it
    expect(screen.getByText(/«Nom» doit faire/).textContent).toBe(
      "«Nom» doit faire entre 3 et 80 caractères. Tu en as saisi 2 : ajoute au moins 1 caractère.",
    );
    expect(
      screen.getByText(/«Fin prévue» doit être après «Début»/),
    ).toBeTruthy();
    expect(
      screen.getByLabelText("Jeu").getAttribute("aria-invalid"),
    ).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });
});
