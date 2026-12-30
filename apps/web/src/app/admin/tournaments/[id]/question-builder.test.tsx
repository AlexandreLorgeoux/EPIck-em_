/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Question, QuestionOffers } from "@/lib/api/models";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi } from "@/test/fake-api";
import { question } from "@/test/questions";
import { toastMessages, withToasts } from "@/test/toasts";
import { QuestionBuilder } from "./question-builder";

const offers: QuestionOffers = {
  hasBracket: true,
  templates: [
    {
      template: "tournament_winner",
      name: "Vainqueur du tournoi",
      participants: [],
      stats: [],
    },
    {
      template: "final_place",
      name: "Place finale d'un participant",
      participants: [
        { id: "r1", name: "Alpha" },
        { id: "r2", name: "Bravo" },
      ],
      stats: [],
    },
  ],
};

function setup(questions: Question[] = [], offered = offers) {
  const fake = fakeApi({
    "GET /tournaments/t1": [200, { id: "t1", timezone: "Europe/Paris" }],
    "GET /tournaments/t1/question-templates": [200, offered],
    "GET /tournaments/t1/questions": [200, questions],
  });
  const view = render(withToasts(<QuestionBuilder tournamentId="t1" />));
  return { fake, ui: userEvent.setup(), ...view };
}

const add = () => screen.getByRole("button", { name: "Ajouter la question" });

describe("QuestionBuilder", () => {
  it("asks an offered question, with its points and lock", async () => {
    const { fake, ui, container } = setup();
    const template = await screen.findByLabelText("Question");
    expect([...template.children].map((o) => o.textContent)).toEqual([
      "Vainqueur du tournoi",
      "Place finale d'un participant",
    ]);
    expect(screen.queryByLabelText("Participant")).toBeNull();
    await ui.selectOptions(template, "final_place");
    await ui.selectOptions(screen.getByLabelText("Participant"), "Bravo");
    await ui.clear(screen.getByLabelText("Points"));
    await ui.type(screen.getByLabelText("Points"), "8");
    await ui.type(
      screen.getByLabelText("Verrouillage (facultatif)"),
      "2027-01-09T14:00",
    );
    await act(() => expectNoAxeViolations(container));
    fake.set("POST /tournaments/t1/questions", [201, question()]);
    fake.set("GET /tournaments/t1/questions", [200, [question()]]);
    await ui.click(add());
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Question ajoutée."]),
    );
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      template: "final_place",
      participantId: "r2",
      points: 8,
      // 14:00 in Paris
      locksAt: "2027-01-09T13:00:00.000Z",
    });
    expect(screen.getByText("Qui va remporter le tournoi ?")).toBeTruthy();
  });

  it("explains a lock that is too late, next to the field", async () => {
    const { fake, ui } = setup();
    await screen.findByLabelText("Question");
    const message =
      "locksAt must not be after the start of the first match concerned";
    fake.set("POST /tournaments/t1/questions", [
      400,
      { message: [message], errors: { locksAt: [message] } },
    ]);
    await ui.click(add());
    expect(
      await screen.findByText(/doit être avant le début du premier match/),
    ).toBeTruthy();
    expect(document.activeElement).toBe(
      screen.getByLabelText("Verrouillage (facultatif)"),
    );
  });

  it("says why nothing can be asked", async () => {
    const { unmount } = setup([], { hasBracket: false, templates: [] });
    expect(await screen.findByText(/Génère d'abord l'arbre/)).toBeTruthy();
    unmount();
    setup([], { hasBracket: true, templates: [] });
    expect(await screen.findByText(/Aucune question à proposer/)).toBeTruthy();
  });

  it("changes a question nobody answered", async () => {
    const { fake, ui, container } = setup([question()]);
    await ui.click(await screen.findByRole("button", { name: /^Modifier/ }));
    const form = screen.getByRole("form", { name: /^Modifier/ });
    const points = form.querySelector<HTMLInputElement>("[name=points]")!;
    expect(document.activeElement).toBe(points);
    await act(() => expectNoAxeViolations(container));
    await ui.clear(points);
    fake.set("PATCH /questions/q1", [200, question({ points: 9 })]);
    await ui.type(points, "9{Enter}");
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Question modifiée."]),
    );
    expect(fake.calls.find((c) => c.route.startsWith("PATCH"))?.body).toEqual({
      points: 9,
      locksAt: null,
    });
  });

  it("deletes a question nobody answered, once confirmed", async () => {
    const { fake, ui } = setup([question()]);
    await ui.click(await screen.findByRole("button", { name: "Supprimer" }));
    fake.set("DELETE /questions/q1", [204]);
    fake.set("GET /tournaments/t1/questions", [200, []]);
    await ui.click(
      screen.getByRole("button", { name: "Supprimer la question" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("list", { name: "Questions posées" }),
      ).toBeNull(),
    );
  });

  it("only cancels an answered question, with a reason", async () => {
    const { fake, ui, container } = setup([question({ answered: true })]);
    await ui.click(
      await screen.findByRole("button", { name: /^Annuler la question/ }),
    );
    expect(screen.queryByRole("button", { name: /^Modifier/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Supprimer" })).toBeNull();
    await act(() => expectNoAxeViolations(container));
    const cancelled = question({
      answered: true,
      lock: { reason: "cancelled", at: null },
      cancelledReason: "Question en double",
    });
    fake.set("POST /questions/q1/cancel", [200, cancelled]);
    fake.set("GET /tournaments/t1/questions", [200, [cancelled]]);
    await ui.type(screen.getByLabelText("Raison"), "Question en double");
    await ui.click(
      screen.getByRole("button", { name: "Confirmer l'annulation" }),
    );
    expect(
      await screen.findByText("Question annulée : Question en double"),
    ).toBeTruthy();
    expect(fake.calls.find((c) => c.route.startsWith("POST"))?.body).toEqual({
      reason: "Question en double",
    });
    expect(screen.queryByRole("button", { name: /^Annuler/ })).toBeNull();
    expect(screen.queryByLabelText("Raison")).toBeNull();
  });
});
