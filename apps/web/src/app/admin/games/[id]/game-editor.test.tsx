/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Game, GameStat } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { GameEditor } from "./game-editor";

const stat = (fields: Partial<GameStat> & { id: string; name: string }) =>
  ({
    type: "number",
    scope: "player",
    options: [],
    position: 1,
    hidden: false,
    inUse: false,
    ...fields,
  }) as GameStat;

const map = stat({
  id: "s1",
  name: "Carte",
  type: "choice",
  scope: "round",
  options: ["Ascent", "Bind"],
  inUse: true,
});
const kills = stat({ id: "s2", name: "Éliminations", position: 2 });

const game: Game = {
  id: "g1",
  slug: "valorant",
  name: "Valorant",
  description: null,
  kind: "esport",
  logoUrl: null,
  tournaments: 1,
  stats: [map, kills],
};

function setup(current: Game = game) {
  const fake = fakeApi({ "GET /games/g1": [200, current] });
  const view = render(withToasts(<GameEditor id="g1" />));
  return { fake, ui: userEvent.setup(), ...view };
}

const statNames = () =>
  within(screen.getByRole("region", { name: /^Statistiques/ }))
    .getAllByRole("listitem")
    .map((item) => item.querySelector("h3")?.textContent);

describe("GameEditor", () => {
  beforeEach(() => {
    mockRouter.push.mockClear();
  });

  it("lists the statistics, and has no accessibility violations", async () => {
    const { container } = setup();
    await screen.findByRole("heading", { level: 1, name: "Valorant" });
    expect(statNames()).toEqual(["Carte", "Éliminations"]);
    expect(
      screen.getByText(
        "Choix dans une liste · Par manche · utilisée par des résultats",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Valeurs : Ascent, Bind")).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("only hides a statistic in use, and deletes the others", async () => {
    const { fake, ui } = setup();
    await screen.findByText("Valeurs : Ascent, Bind");
    expect(
      screen.queryByRole("button", { name: "Supprimer Carte" }),
    ).toBeNull();
    expect(
      screen.getByText(
        "Utilisée par des résultats : elle peut être masquée, pas supprimée.",
      ),
    ).toBeTruthy();

    fake.set("PATCH /games/g1/stats/s1", [
      200,
      { ...game, stats: [{ ...map, hidden: true }, kills] },
    ]);
    await ui.click(screen.getByRole("button", { name: "Masquer Carte" }));
    expect(fake.calls.at(-1)?.body).toEqual({ hidden: true });
    expect(
      await screen.findByRole("button", { name: "Afficher Carte" }),
    ).toBeTruthy();
    expect(toastMessages("polite")).toEqual([
      "Carte est masquée : elle n'est plus demandée avec les résultats.",
    ]);

    fake.set("DELETE /games/g1/stats/s2", [200, { ...game, stats: [map] }]);
    await ui.click(
      screen.getByRole("button", { name: "Supprimer Éliminations" }),
    );
    await waitFor(() => expect(statNames()).toEqual(["Carte"]));
    // Focus goes back to the list, not to the page body
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: /^Statistiques/ }),
    );
  });

  it("adds a choice with its values, one a line", async () => {
    const { fake, ui } = setup({ ...game, stats: [] });
    const add = await screen.findByRole("heading", {
      name: "Ajouter une statistique",
    });
    const form = within(add.parentElement!);
    await ui.type(form.getByLabelText("Nom de la statistique"), "Agent");
    // The list of values shows for a choice only
    expect(form.queryByLabelText("Valeurs proposées")).toBeNull();
    await ui.click(form.getByLabelText(/^Choix dans une liste/));
    await ui.click(form.getByLabelText("Par joueur"));
    await ui.type(form.getByLabelText("Valeurs proposées"), "Jett\n\n Sova ");
    fake.set("POST /games/g1/stats", [
      200,
      {
        ...game,
        stats: [
          stat({
            id: "s3",
            name: "Agent",
            type: "choice",
            options: ["Jett", "Sova"],
          }),
        ],
      },
    ]);
    await ui.click(
      form.getByRole("button", { name: "Ajouter la statistique" }),
    );
    expect(fake.calls.at(-1)?.body).toEqual({
      name: "Agent",
      type: "choice",
      scope: "player",
      options: ["Jett", "Sova"],
    });
    await waitFor(() => expect(statNames()).toEqual(["Agent"]));
    // The form is empty again for the next one
    expect(
      (form.getByLabelText("Nom de la statistique") as HTMLInputElement).value,
    ).toBe("");
  });

  it("shows the API's error next to the field, in French", async () => {
    const { fake, ui } = setup({ ...game, stats: [] });
    const add = await screen.findByRole("heading", {
      name: "Ajouter une statistique",
    });
    const form = within(add.parentElement!);
    await ui.type(form.getByLabelText("Nom de la statistique"), "Carte");
    await ui.click(form.getByLabelText(/^Choix dans une liste/));
    fake.set("POST /games/g1/stats", [
      400,
      {
        message: ["options must list at least one value for a choice"],
        errors: {
          options: ["options must list at least one value for a choice"],
        },
      },
    ]);
    await ui.click(
      form.getByRole("button", { name: "Ajouter la statistique" }),
    );
    const field = await form.findByLabelText("Valeurs proposées");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toContain("-error");
    expect(
      form.getByText(
        "Une liste de choix a besoin d'au moins une valeur : saisis-en une par ligne.",
      ),
    ).toBeTruthy();
  });

  it("keeps the type of a statistic in use, but edits its values", async () => {
    const { fake, ui } = setup();
    await ui.click(
      await screen.findByRole("button", { name: "Modifier Carte" }),
    );
    const edit = within(
      screen.getByRole("heading", { name: "Modifier Carte" }).parentElement!,
    );
    expect(
      (edit.getByLabelText(/^Choix dans une liste/) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    await ui.type(edit.getByLabelText("Valeurs proposées"), "\nHaven");
    fake.set("PATCH /games/g1/stats/s1", [
      200,
      {
        ...game,
        stats: [{ ...map, options: ["Ascent", "Bind", "Haven"] }, kills],
      },
    ]);
    await ui.click(
      edit.getByRole("button", { name: "Enregistrer la statistique" }),
    );
    expect(fake.calls.at(-1)?.body).toEqual({
      name: "Carte",
      options: ["Ascent", "Bind", "Haven"],
    });
    await screen.findByText("Valeurs : Ascent, Bind, Haven");
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Modifier Carte" }),
    );
  });

  it("saves the description, emptying the logo", async () => {
    const { fake, ui } = setup({
      ...game,
      logoUrl: "https://example.test/v.png",
    });
    const logo = await screen.findByLabelText(/^Adresse du logo/);
    await ui.clear(logo);
    await ui.selectOptions(screen.getByLabelText("Type de jeu"), "Autre");
    fake.set("PATCH /games/g1", [200, { ...game, kind: "other" }]);
    await ui.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(fake.calls.at(-1)?.body).toEqual({
      name: "Valorant",
      kind: "other",
      description: null,
      logoUrl: null,
    });
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Jeu enregistré."]),
    );
  });

  it("explains why a game with tournaments cannot be deleted", async () => {
    const { fake, ui } = setup();
    await ui.click(
      await screen.findByRole("button", { name: "Supprimer le jeu" }),
    );
    fake.set("DELETE /games/g1", [
      409,
      {
        message:
          "This game has 1 tournament(s): a game with tournaments cannot be deleted",
      },
    ]);
    await ui.click(
      screen.getByRole("button", { name: "Supprimer définitivement" }),
    );
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Ce jeu a 1 tournoi : un jeu utilisé par un tournoi ne peut pas être supprimé.",
      ]),
    );
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
