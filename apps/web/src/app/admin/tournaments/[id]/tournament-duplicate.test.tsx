/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Tournament } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { TournamentDuplicate, copyName } from "./tournament-duplicate";

const tournament: Tournament = {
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
  status: "finished",
  owner: { id: "u1", displayName: "admin" },
  origin: "internal",
  readOnly: false,
  source: null,
};

function setup(canDuplicate: boolean | null = true) {
  const fake = fakeApi({});
  const view = render(
    withToasts(
      <TournamentDuplicate
        tournament={tournament}
        canDuplicate={canDuplicate}
      />,
    ),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

describe("TournamentDuplicate", () => {
  beforeEach(() => {
    mockRouter.push.mockClear();
  });

  it("names the copy after the tournament, cut to 80 characters", () => {
    expect(copyName("Winter Cup")).toBe("Copie de Winter Cup");
    expect(copyName("N".repeat(80))).toHaveLength(80);
  });

  it("says what the copy keeps and what it leaves", () => {
    setup();
    expect(
      screen.getByText(/reprend les réglages, le barème et le format/),
    ).toBeTruthy();
    expect(screen.getByText(/ni dates, ni participants/)).toBeTruthy();
  });

  it("creates the copy under the name typed, then opens it", async () => {
    const { fake, ui } = setup();
    const name = screen.getByLabelText("Nom de la copie");
    expect((name as HTMLInputElement).value).toBe("Copie de Winter Cup");

    fake.set("POST /tournaments/t1/duplicate", [
      201,
      { ...tournament, id: "t2", name: "Winter Cup 2027", status: "draft" },
    ]);
    await ui.clear(name);
    await ui.type(name, "Winter Cup 2027");
    await ui.click(screen.getByRole("button", { name: "Créer la copie" }));

    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/admin/tournaments/t2"),
    );
    expect(fake.calls.at(-1)?.body).toEqual({ name: "Winter Cup 2027" });
    expect(toastMessages("polite")).toEqual([
      "Copie créée en brouillon : Winter Cup 2027.",
    ]);
  });

  it("puts a refused name next to its field, in French", async () => {
    const { fake, ui } = setup();
    fake.set("POST /tournaments/t1/duplicate", [
      400,
      {
        message: ["name must be between 3 and 80 characters"],
        errors: { name: ["name must be between 3 and 80 characters"] },
      },
    ]);
    const name = screen.getByLabelText("Nom de la copie");
    await ui.clear(name);
    await ui.type(name, "W");
    await ui.click(screen.getByRole("button", { name: "Créer la copie" }));

    await waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    expect(
      screen.getByText(/«Nom de la copie» doit faire entre 3 et 80 caractères/),
    ).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("tells an admin who does not own the tournament who may copy it", () => {
    setup(false);
    expect(
      screen.getByText(
        "Seul l'organisateur qui a créé ce tournoi peut le dupliquer.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Créer la copie" })).toBeNull();
  });

  it("passes the axe checks", async () => {
    const { container } = setup();
    await expectNoAxeViolations(container);
  });
});
