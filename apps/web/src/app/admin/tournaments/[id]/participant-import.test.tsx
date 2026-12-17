/**
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ImportPreview } from "@/lib/import";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { ParticipantImport } from "./participant-import";

const PREVIEW = "POST /tournaments/t1/import/participants/preview";
const IMPORT = "POST /tournaments/t1/import/participants";

const valid: ImportPreview = {
  valid: true,
  issues: [],
  summary: {
    teams: { created: 1, reused: 1 },
    players: { created: 2, reused: 1 },
    registrations: { created: 1, updated: 1 },
  },
  rows: [
    {
      line: 2,
      kind: "team",
      name: "Alpha",
      tag: "ALP",
      seed: 1,
      action: "create",
      registration: "create",
      players: [
        {
          handle: "nova",
          substitute: false,
          action: "create",
          membership: "join",
        },
        {
          handle: "orion",
          substitute: true,
          action: "create",
          membership: "join",
        },
      ],
    },
    {
      line: 4,
      kind: "team",
      name: "Bravo",
      action: "reuse",
      registration: "update",
      players: [
        {
          handle: "vega",
          substitute: false,
          action: "reuse",
          membership: "already_member",
        },
      ],
    },
  ],
};

const invalid: ImportPreview = {
  valid: false,
  summary: null,
  rows: [],
  issues: [
    {
      line: 3,
      field: "seed",
      code: "seed_invalid",
      message: "bad",
      params: { max: 9999 },
    },
    {
      line: 5,
      field: "player",
      code: "name_length",
      message: "bad",
      params: { min: 2, max: 32, length: 1 },
    },
  ],
};

const file = (content = "team,player\nAlpha,nova", name = "equipes.csv") =>
  new File([content], name, { type: "text/csv" });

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
      <ParticipantImport
        tournamentId="t1"
        canImport={over.canImport === undefined ? true : over.canImport}
        onImported={onImported}
      />,
    ),
  );
  return { fake, onImported, ui: userEvent.setup(), ...view };
}

const choose = async (ui: ReturnType<typeof userEvent.setup>, f = file()) => {
  await ui.upload(screen.getByLabelText("Fichier à importer (CSV ou JSON)"), f);
};

afterEach(cleanup);

describe("ParticipantImport", () => {
  it("documents the format and passes the axe checks", async () => {
    const { container, ui } = setup();
    await ui.click(screen.getByText("Format du fichier"));
    expect(screen.getByText("Exemple CSV")).toBeTruthy();
    expect(screen.getByText("Exemple JSON")).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("offers the check only once a file is chosen", async () => {
    const { ui } = setup();
    const check = screen.getByRole("button", {
      name: "Vérifier le fichier",
    }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);
    await choose(ui);
    // The file is read first, then the button comes
    await waitFor(() => expect(check.disabled).toBe(false));
  });

  it("sends the file's text and its format, and writes nothing yet", async () => {
    const { fake, ui } = setup();
    await choose(ui, file('{"teams": []}', "equipes.json"));
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    expect(await screen.findByText("Le fichier est valable")).toBeTruthy();
    expect(fake.calls.find((c) => c.route === PREVIEW)?.body).toEqual({
      format: "json",
      content: '{"teams": []}',
    });
    expect(fake.count(IMPORT)).toBe(0);
  });

  it("shows what will be created or updated, in words, and the counts", async () => {
    const { container, ui } = setup();
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    expect(
      await screen.findByText(/2 équipes \(dont 1 déjà connue\)/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Équipe créée · inscription créée · tête de série 1/),
    ).toBeTruthy();
    expect(
      screen.getByText(/Équipe déjà connue · inscription mise à jour/),
    ).toBeTruthy();
    expect(screen.getByText(/orion \(remplaçant\) : créé/)).toBeTruthy();
    expect(
      screen.getByText(/vega : déjà connu, déjà dans l'équipe/),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("imports only after the confirmation, then refreshes the teams", async () => {
    const { fake, onImported, ui } = setup();
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await ui.click(
      await screen.findByRole("button", { name: "Confirmer l'import" }),
    );
    // Asked first: nothing is written by the first click
    expect(fake.count(IMPORT)).toBe(0);
    await ui.click(screen.getByRole("button", { name: "Importer maintenant" }));
    await waitFor(() => expect(fake.count(IMPORT)).toBe(1));
    await waitFor(() =>
      expect(toastMessages("polite")[0]).toMatch(/^Import terminé : 2 équipes/),
    );
    expect(onImported).toHaveBeenCalledTimes(1);
    // Ready for another file
    expect(
      (
        screen.getByRole("button", {
          name: "Vérifier le fichier",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.queryByText("Le fichier est valable")).toBeNull();
  });

  it("cancels without writing anything", async () => {
    const { fake, onImported, ui } = setup();
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await ui.click(await screen.findByRole("button", { name: "Annuler" }));
    expect(screen.queryByText("Le fichier est valable")).toBeNull();
    expect(fake.count(IMPORT)).toBe(0);
    expect(onImported).not.toHaveBeenCalled();
  });

  it("lists every problem with its line, in French, and offers no import", async () => {
    const { container, ui } = setup({ routes: { [PREVIEW]: [200, invalid] } });
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    expect(
      await screen.findByText(
        "2 problèmes dans le fichier : rien n'est importé",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Ligne 3")).toBeTruthy();
    expect(
      screen.getByText(/« seed » doit être un nombre entier de 1 à 9999/),
    ).toBeTruthy();
    expect(screen.getByText("Ligne 5")).toBeTruthy();
    expect(
      screen.getByText(
        "« player » doit faire entre 2 et 32 caractères : il en a 1.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Confirmer l'import" }),
    ).toBeNull();
    await act(() => expectNoAxeViolations(container));
    await ui.click(
      screen.getByRole("button", { name: "Choisir un autre fichier" }),
    );
    expect(screen.queryByText(/problèmes dans le fichier/)).toBeNull();
  });

  it("puts the keyboard on the result", async () => {
    const { ui } = setup();
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await screen.findByText("Le fichier est valable");
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("role")).toBe("status"),
    );
  });

  it("refuses a file that is too big next to the field, without calling the API", async () => {
    const { fake, ui } = setup();
    await choose(ui, file("x".repeat(100_001)));
    expect(await screen.findByText(/Ce fichier est trop gros/)).toBeTruthy();
    expect(
      screen
        .getByLabelText("Fichier à importer (CSV ou JSON)")
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(
      (
        screen.getByRole("button", {
          name: "Vérifier le fichier",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(fake.calls.length).toBe(0);
  });

  it("shows the problems again when the tournament changed since the preview", async () => {
    const { fake, ui } = setup();
    await choose(ui);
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

  it("says the owner only imports, in French, when the API refuses", async () => {
    const { ui } = setup({
      routes: {
        [PREVIEW]: [
          403,
          { message: "Only the owner of this tournament can import into it" },
        ],
      },
    });
    await choose(ui);
    await ui.click(screen.getByRole("button", { name: "Vérifier le fichier" }));
    await waitFor(() =>
      expect(toastMessages("error")[0]).toMatch(
        /Tu n'as pas les droits|Seul l'organisateur/,
      ),
    );
  });

  it("shows nothing while it is not known who is signed in", () => {
    const { container } = setup({ canImport: null });
    expect(container.textContent).toBe("");
  });

  it("shows no form to an admin who does not own the tournament", () => {
    setup({ canImport: false });
    expect(
      screen.getByText(/Seul l'organisateur qui a créé ce tournoi/),
    ).toBeTruthy();
    expect(
      screen.queryByLabelText("Fichier à importer (CSV ou JSON)"),
    ).toBeNull();
  });
});
