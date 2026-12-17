/**
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ResultPlan } from "@/lib/import-results";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { ResultsImport } from "./results-import";

const PREVIEW = "POST /tournaments/t1/import/results/preview";
const IMPORT = "POST /tournaments/t1/import/results";

const valid: ResultPlan = {
  valid: true,
  issues: [],
  summary: { results: 2, recorded: 1, corrected: 1 },
  changes: [
    {
      line: 2,
      matchId: "m1",
      stage: 1,
      bracket: "winners",
      round: 1,
      match: 1,
      label: "Match 1",
      teams: ["Alpha", "Bravo"],
      scores: [2, 0],
      winnerSlot: 1,
      change: "record",
      previous: null,
    },
    {
      line: 3,
      matchId: "m2",
      stage: 1,
      bracket: "winners",
      round: 1,
      match: 2,
      label: "Match 2",
      teams: ["Charlie", "Delta"],
      scores: [0, 2],
      winnerSlot: 2,
      change: "correct",
      previous: { version: 1, scores: [2, 0] },
      reason: "Score typed the wrong way round",
    },
  ],
};

const invalid: ResultPlan = {
  valid: false,
  summary: null,
  changes: [],
  issues: [
    {
      line: 3,
      field: "winner",
      code: "rejected",
      message: "winnerSlot must be the slot with the higher score",
    },
    {
      line: 4,
      code: "unknown_match",
      message: "x",
      params: { stage: 1, bracket: "winners", round: 9, match: 1 },
    },
  ],
};

const file = (
  content = "round,match,score1,score2\n1,1,2,0",
  name = "resultats.csv",
) => new File([content], name, { type: "text/csv" });

function setup(
  over: {
    canImport?: boolean | null;
    routes?: Record<string, [number, unknown]>;
  } = {},
) {
  const fake = fakeApi({
    [PREVIEW]: [200, valid],
    [IMPORT]: [201, valid.summary],
    ...over.routes,
  });
  const onImported = jest.fn<() => Promise<void>>(async () => {});
  const view = render(
    withToasts(
      <ResultsImport
        tournamentId="t1"
        canImport={over.canImport === undefined ? true : over.canImport}
        onImported={onImported}
      />,
    ),
  );
  return { fake, onImported, ui: userEvent.setup(), ...view };
}

const choose = async (ui: ReturnType<typeof userEvent.setup>, f = file()) => {
  await ui.upload(
    screen.getByLabelText("Fichier de résultats (CSV ou JSON)"),
    f,
  );
};

afterEach(cleanup);

describe("ResultsImport", () => {
  it("documents the format and passes the axe checks", async () => {
    const { container, ui } = setup();
    await ui.click(screen.getByText("Format du fichier"));
    expect(screen.getByText("Exemple CSV")).toBeTruthy();
    expect(screen.getByText("Exemple JSON")).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("sends the file's text and format, and keeps nothing yet", async () => {
    const { fake, ui } = setup();
    await choose(ui, file('{"results": []}', "resultats.json"));
    await ui.click(
      await screen.findByRole("button", { name: "Vérifier le fichier" }),
    );
    expect(await screen.findByText("Le fichier est valable")).toBeTruthy();
    expect(fake.calls.find((c) => c.route === PREVIEW)?.body).toEqual({
      format: "json",
      content: '{"results": []}',
    });
    expect(fake.count(IMPORT)).toBe(0);
  });

  it("shows each change: the teams, the score, the winner and what it corrects", async () => {
    const { container, ui } = setup();
    await choose(ui);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Vérifier le fichier",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    expect(
      await screen.findByText(/2 résultats : 1 nouveau, 1 correction/),
    ).toBeTruthy();
    expect(screen.getByText("Ligne 2 · Match 1")).toBeTruthy();
    expect(
      screen.getByText("Alpha 2 – 0 Bravo · victoire de Alpha"),
    ).toBeTruthy();
    expect(screen.getByText("Premier résultat")).toBeTruthy();
    expect(
      screen.getByText("Charlie 0 – 2 Delta · victoire de Delta"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Correction de la version 1 (2 – 0) · raison : Score typed the wrong way round",
      ),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("imports only after the confirmation, then reads the bracket again", async () => {
    const { fake, onImported, ui } = setup();
    await choose(ui);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Vérifier le fichier",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await ui.click(
      await screen.findByRole("button", { name: "Confirmer l'import" }),
    );
    expect(fake.count(IMPORT)).toBe(0);
    await ui.click(screen.getByRole("button", { name: "Importer maintenant" }));
    await waitFor(() => expect(fake.count(IMPORT)).toBe(1));
    await waitFor(() =>
      expect(toastMessages("polite")[0]).toBe(
        "Import terminé : 2 résultats : 1 nouveau, 1 correction.",
      ),
    );
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Le fichier est valable")).toBeNull();
  });

  it("cancels without writing anything", async () => {
    const { fake, onImported, ui } = setup();
    await choose(ui);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Vérifier le fichier",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await ui.click(await screen.findByRole("button", { name: "Annuler" }));
    expect(fake.count(IMPORT)).toBe(0);
    expect(onImported).not.toHaveBeenCalled();
  });

  it("lists every problem with its line, in French, and offers no import", async () => {
    const { container, ui } = setup({ routes: { [PREVIEW]: [200, invalid] } });
    await choose(ui);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Vérifier le fichier",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    expect(
      await screen.findByText(
        "2 problèmes dans le fichier : rien n'est importé",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Ligne 3")).toBeTruthy();
    expect(
      screen.getByText(/Le vainqueur doit avoir le plus haut score/),
    ).toBeTruthy();
    expect(screen.getByText("Ligne 4")).toBeTruthy();
    expect(
      screen.getByText(
        /Aucun match à l'étape 1, tableau winners, tour 9, match 1/,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Confirmer l'import" }),
    ).toBeNull();
    await act(() => expectNoAxeViolations(container));
  });

  it("refuses a file that is too big next to the field, without calling the API", async () => {
    const { fake, ui } = setup();
    await choose(ui, file("x".repeat(100_001)));
    expect(await screen.findByText(/Ce fichier est trop gros/)).toBeTruthy();
    expect(
      screen
        .getByLabelText("Fichier de résultats (CSV ou JSON)")
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(fake.calls.length).toBe(0);
  });

  it("shows the problems again when the tournament changed since the preview", async () => {
    const { fake, ui } = setup();
    await choose(ui);
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Vérifier le fichier",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await ui.click(
      await screen.findByRole("button", { name: "Confirmer l'import" }),
    );
    fake.set(IMPORT, [
      422,
      {
        message: "The file has 2 problem(s): nothing was imported",
        issues: invalid.issues,
      },
    ]);
    fake.set(PREVIEW, [200, invalid]);
    await ui.click(screen.getByRole("button", { name: "Importer maintenant" }));
    expect(
      await screen.findByText(
        "2 problèmes dans le fichier : rien n'est importé",
      ),
    ).toBeTruthy();
  });

  it("shows no form to an admin who does not own the tournament, and nothing while unknown", () => {
    const { unmount } = setup({ canImport: false });
    expect(
      screen.getByText(/Seul l'organisateur qui a créé ce tournoi/),
    ).toBeTruthy();
    expect(
      screen.queryByLabelText("Fichier de résultats (CSV ou JSON)"),
    ).toBeNull();
    unmount();
    const { container } = setup({ canImport: null });
    expect(container.textContent).toBe("");
  });
});
