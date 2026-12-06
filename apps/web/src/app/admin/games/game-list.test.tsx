/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { describe, expect, it } from "@jest/globals";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameSummary } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { GameList } from "./game-list";
import { NewGame } from "./new/new-game";

const games: GameSummary[] = [
  {
    id: "g1",
    slug: "echecs",
    name: "Échecs",
    description: null,
    kind: "board_game",
    logoUrl: null,
    tournaments: 0,
    stats: 0,
  },
  {
    id: "g2",
    slug: "valorant",
    name: "Valorant",
    description: null,
    kind: "esport",
    logoUrl: null,
    tournaments: 2,
    stats: 4,
  },
];

describe("GameList", () => {
  it("lists the games with their statistics and tournaments", async () => {
    fakeApi({ "GET /games": [200, games] });
    const { container } = render(<GameList />);
    const table = await screen.findByRole("table");
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual(["ÉchecsJeu de société00", "ValorantEsport42"]);
    expect(
      screen.getByRole("link", { name: "Valorant" }).getAttribute("href"),
    ).toBe("/admin/games/g2");
    await expectNoAxeViolations(container);
  });

  it("says when there is no game yet", async () => {
    fakeApi({ "GET /games": [200, []] });
    render(<GameList />);
    expect(await screen.findByText(/Aucun jeu pour l'instant/)).toBeTruthy();
  });
});

describe("NewGame", () => {
  it("adds a game, then opens it to choose its statistics", async () => {
    const fake = fakeApi({
      "POST /games": [201, { ...games[1], stats: [] }],
    });
    const ui = userEvent.setup();
    const { container } = render(withToasts(<NewGame />));
    await expectNoAxeViolations(container);
    await ui.type(screen.getByLabelText("Nom"), "Valorant");
    await ui.click(screen.getByRole("button", { name: "Ajouter le jeu" }));
    expect(fake.calls[0].body).toEqual({ name: "Valorant", kind: "esport" });
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/admin/games/g2"),
    );
    expect(toastMessages("polite")).toEqual([
      "Jeu Valorant ajouté : choisis maintenant ses statistiques.",
    ]);
  });

  it("shows each error next to its field", async () => {
    fakeApi({
      "POST /games": [
        400,
        {
          message: [
            "name is already used by another game",
            "logoUrl must be a web address starting with https://",
          ],
          errors: {
            name: ["name is already used by another game"],
            logoUrl: ["logoUrl must be a web address starting with https://"],
          },
        },
      ],
    });
    const ui = userEvent.setup();
    const { container } = render(withToasts(<NewGame />));
    await ui.type(screen.getByLabelText("Nom"), "Valorant");
    await ui.type(screen.getByLabelText(/^Adresse du logo/), "logo.png");
    await ui.click(screen.getByRole("button", { name: "Ajouter le jeu" }));
    expect(
      await screen.findByText(
        "Un jeu porte déjà ce nom : choisis-en un autre.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "«Adresse du logo» doit être une adresse web complète, par exemple https://exemple.fr/logo.png.",
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("Nom")),
    );
    await expectNoAxeViolations(container);
  });
});
