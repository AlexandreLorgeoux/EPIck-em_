/**
 * @jest-environment jsdom
 */
import { mockRouter } from "@/test/mock-navigation";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type {
  SourceEventSummary,
  SourceTournamentSummary,
} from "@/lib/import-source";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { toastMessages, withToasts } from "@/test/toasts";
import { SourceImport } from "./source-import";

const SOURCES = "GET /import/sources";
const SEARCH = "POST /import/sources/startgg/search";
const IMPORT = "POST /import/sources/startgg/events";

const event = (over: Partial<SourceEventSummary> = {}): SourceEventSummary => ({
  ref: "tournament/coupe-test/event/principal",
  name: "Simple Messieurs",
  game: "Jeu Test",
  entrants: 8,
  startsAt: "2027-02-06T10:00:00.000Z",
  url: "https://www.start.gg/tournament/coupe-test/event/principal",
  phases: [
    {
      name: "Bracket",
      format: "single_elim",
      sourceFormat: "SINGLE_ELIMINATION",
      supported: true,
    },
  ],
  importable: true,
  problems: [],
  imported: null,
  ...over,
});

const found = (...events: SourceEventSummary[]): SourceTournamentSummary => ({
  ref: "tournament/coupe-test",
  name: "Coupe Test",
  url: "https://www.start.gg/tournament/coupe-test",
  startsAt: "2027-02-06T10:00:00.000Z",
  endsAt: null,
  venue: "Lyon, FR",
  events,
});

const configured = [{ name: "startgg", label: "start.gg", configured: true }];

function setup(routes: Record<string, [number, unknown]> = {}) {
  const fake = fakeApi({
    [SOURCES]: [200, configured],
    [SEARCH]: [200, { source: "startgg", results: [found(event())] }],
    ...routes,
  });
  const view = render(withToasts(<SourceImport />));
  return { fake, ui: userEvent.setup(), ...view };
}

const search = async (
  ui: ReturnType<typeof userEvent.setup>,
  text = "coupe test",
) => {
  await ui.type(
    await screen.findByLabelText("Lien start.gg ou nom du tournoi"),
    text,
  );
  await ui.click(screen.getByRole("button", { name: "Rechercher" }));
};

beforeEach(() => {
  mockRouter.push.mockClear();
});
afterEach(cleanup);

describe("SourceImport", () => {
  it("says the import is not configured, and offers no search", async () => {
    setup({ [SOURCES]: [200, [{ ...configured[0], configured: false }]] });
    expect(await screen.findByText(/n'est pas configuré/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rechercher" })).toBeNull();
  });

  it("asks for at least 3 characters, next to the field", async () => {
    const { fake, ui } = setup();
    await search(ui, "ab");
    expect(await screen.findByText(/au moins 3 caractères/)).toBeTruthy();
    expect(fake.count(SEARCH)).toBe(0);
    expect(
      screen
        .getByLabelText("Lien start.gg ou nom du tournoi")
        .getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("shows the tournament, its source link and its events, and passes axe", async () => {
    const { container, fake, ui } = setup();
    await search(ui, "https://www.start.gg/tournament/coupe-test");
    expect(
      await screen.findByRole("heading", { name: "Coupe Test" }),
    ).toBeTruthy();
    expect(fake.calls.find((c) => c.route === SEARCH)?.body).toEqual({
      query: "https://www.start.gg/tournament/coupe-test",
    });
    expect(screen.getByText(/Jeu Test · 8 inscrits/)).toBeTruthy();
    expect(screen.getByText("Bracket : élimination directe")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Voir sur start.gg/ });
    expect(link.getAttribute("href")).toBe(
      "https://www.start.gg/tournament/coupe-test",
    );
    expect(link.getAttribute("rel")).toContain("noopener");
    await act(() => expectNoAxeViolations(container));
  });

  it("imports the chosen event and opens its tournament", async () => {
    const { fake, ui } = setup({
      [IMPORT]: [
        201,
        {
          tournament: { id: "t9", slug: "coupe", name: "Coupe" },
          summary: { entrants: 8, matches: 7, results: 7, upcoming: false },
        },
      ],
    });
    await search(ui);
    await ui.click(
      await screen.findByRole("button", { name: "Importer Simple Messieurs" }),
    );
    await waitFor(() =>
      expect(mockRouter.push).toHaveBeenCalledWith("/admin/tournaments/t9"),
    );
    expect(fake.calls.find((c) => c.route === IMPORT)?.body).toEqual({
      ref: "tournament/coupe-test/event/principal",
    });
    expect(toastMessages("polite")).toEqual([
      "Import terminé : 8 inscrits, 7 matchs et 7 résultats importés.",
    ]);
  });

  it("says an event without a bracket is imported as upcoming", async () => {
    setup({
      [SEARCH]: [
        200,
        { source: "startgg", results: [found(event({ phases: [] }))] },
      ],
    });
    await search(userEvent.setup());
    expect(await screen.findByText(/comme tournoi à venir/)).toBeTruthy();
  });

  it("explains a format that is not imported, and blocks the button", async () => {
    setup({
      [SEARCH]: [
        200,
        {
          source: "startgg",
          results: [
            found(
              event({
                importable: false,
                phases: [
                  {
                    name: "Poules",
                    format: "other",
                    sourceFormat: "MATCHMAKING",
                    supported: false,
                  },
                ],
                problems: [
                  {
                    code: "unsupported_format",
                    message: "x",
                    params: { phase: "Poules", format: "MATCHMAKING" },
                  },
                ],
              }),
            ),
          ],
        },
      ],
    });
    await search(userEvent.setup());
    expect(
      await screen.findByText(
        /La phase « Poules » est en matchmaking : ce format n'est pas importé/,
      ),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Importer Simple Messieurs",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("links an event that is already imported instead of offering it", async () => {
    setup({
      [SEARCH]: [
        200,
        {
          source: "startgg",
          results: [found(event({ imported: { id: "t3", slug: "deja-la" } }))],
        },
      ],
    });
    await search(userEvent.setup());
    const link = await screen.findByRole("link", {
      name: /ouvrir le tournoi/,
    });
    expect(link.getAttribute("href")).toBe("/admin/tournaments/t3");
    expect(screen.queryByRole("button", { name: /Importer/ })).toBeNull();
  });

  it("explains what the API refused when the import is refused", async () => {
    const { ui } = setup({
      [IMPORT]: [
        422,
        {
          message: "This event cannot be imported",
          code: "import_refused",
          issues: [
            {
              code: "unknown_structure",
              message: "x",
              params: { set: "Winners Round 2" },
            },
          ],
        },
      ],
    });
    await search(ui);
    await ui.click(
      await screen.findByRole("button", { name: "Importer Simple Messieurs" }),
    );
    expect(
      await screen.findByText(
        /« Winners Round 2 » ne correspond pas à l'arbre/,
      ),
    ).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("says nothing was found when the source has no such tournament", async () => {
    const { ui } = setup({ [SEARCH]: [404, { message: "none" }] });
    await search(ui, "inconnu");
    expect(await screen.findByText(/Aucun tournoi trouvé/)).toBeTruthy();
  });
});
