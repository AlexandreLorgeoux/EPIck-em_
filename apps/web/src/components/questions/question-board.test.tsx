/**
 * @jest-environment jsdom
 */
import "@/test/mock-navigation";
import { beforeEach, describe, expect, it } from "@jest/globals";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MyAnswer, Question } from "@/lib/api/models";
import { AuthProvider } from "@/lib/auth/auth-provider";
import { expectNoAxeViolations } from "@/test/axe";
import { fakeApi, signedOut, user } from "@/test/fake-api";
import { FakeEventSource } from "@/test/fake-event-source";
import { question } from "@/test/questions";
import { toastMessages, withToasts } from "@/test/toasts";
import { QuestionBoard } from "./question-board";

const tournament = {
  id: "t1",
  slug: "coupe",
  timezone: "Europe/Paris",
  owner: { id: "u0", displayName: "Organisateur" },
};

const teams = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `o${i + 1}`,
    label: `Équipe ${i + 1}`,
  }));

const answer = (of: Question, ...optionIds: string[]): MyAnswer => ({
  tournament: { id: "t1", slug: "coupe", name: "Coupe" },
  question: of,
  optionIds,
  submittedAt: "2026-12-30T10:00:00.000Z",
});

async function setup(
  questions: Question[],
  {
    answers = [],
    me = user,
    owner = tournament.owner,
  }: {
    answers?: MyAnswer[];
    me?: typeof user | null;
    owner?: typeof tournament.owner;
  } = {},
) {
  const fake = fakeApi({
    "GET /auth/me": me ? [200, me] : [401, signedOut],
    "POST /auth/refresh": [401, signedOut],
    "GET /tournaments/t1/questions": [200, questions],
    "GET /me/answers": [200, answers],
  });
  const view = render(
    withToasts(
      <AuthProvider>
        <QuestionBoard tournament={{ ...tournament, owner }} />
      </AuthProvider>,
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText("Chargement des questions…")).toBeNull(),
  );
  return { fake, ui: userEvent.setup(), ...view };
}

const save = () =>
  screen.getByRole("button", { name: "Enregistrer ma réponse" });

beforeEach(() => FakeEventSource.install());

describe("QuestionBoard", () => {
  it("answers with the keyboard, then changes the answer", async () => {
    const q = question();
    const { fake, ui, container } = await setup([q]);
    expect(screen.getByText("5 points")).toBeTruthy();
    expect(screen.getByText("Ouverte")).toBeTruthy();
    fake.set("PUT /questions/q1/answer", (body) => [
      200,
      answer(q, ...(body as { optionIds: string[] }).optionIds),
    ]);
    // Arrow keys between radios are the browser's: jsdom has none
    screen.getByRole("radio", { name: "Bravo" }).focus();
    await ui.keyboard(" {Enter}");
    await waitFor(() =>
      expect(toastMessages("polite")).toEqual(["Réponse enregistrée."]),
    );
    expect(fake.calls.at(-1)?.body).toEqual({ optionIds: ["Bravo"] });
    expect(screen.getByText(/Ta réponse :/).textContent).toBe(
      "Ta réponse : Bravo",
    );
    expect(
      screen.getByRole("button", { name: "Changer ma réponse" }),
    ).toBeTruthy();
    await act(() => expectNoAxeViolations(container));
  });

  it("takes two finalists with checkboxes, and explains a wrong count", async () => {
    const q = question({
      template: "finalists",
      prompt: "Quels seront les deux finalistes ?",
      picks: 2,
      options: teams(4),
    });
    const { fake, ui, container } = await setup([q]);
    fake.set("PUT /questions/q1/answer", [
      400,
      {
        message: ["optionIds must have exactly 2 option(s)"],
        errors: { optionIds: ["optionIds must have exactly 2 option(s)"] },
      },
    ]);
    await ui.click(screen.getByRole("checkbox", { name: "Équipe 1" }));
    expect(screen.getByText("1 sur 2 choisis")).toBeTruthy();
    await ui.click(save());
    expect(
      await screen.findByText("Choisis exactement 2 réponses."),
    ).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("checkbox", { name: "Équipe 1" }),
      ),
    );
    await act(() => expectNoAxeViolations(container));

    fake.set("PUT /questions/q1/answer", [200, answer(q, "o1", "o3")]);
    await ui.click(screen.getByRole("checkbox", { name: "Équipe 3" }));
    await ui.click(save());
    expect(await screen.findByText("Équipe 1 et Équipe 3")).toBeTruthy();
    expect(fake.calls.at(-1)?.body).toEqual({ optionIds: ["o1", "o3"] });
  });

  it("uses a list when there are many options", async () => {
    const q = question({ options: teams(16) });
    const { fake, ui, container } = await setup([q]);
    fake.set("PUT /questions/q1/answer", [200, answer(q, "o9")]);
    await ui.selectOptions(screen.getByLabelText("Ta réponse"), "Équipe 9");
    await ui.click(save());
    await waitFor(() =>
      expect(fake.calls.at(-1)?.body).toEqual({ optionIds: ["o9"] }),
    );
    await act(() => expectNoAxeViolations(container));
  });

  it("explains a late answer and shows the question locked", async () => {
    const { fake, ui } = await setup([question()]);
    const message =
      "The first match of this question has started: answers are locked";
    fake.set("PUT /questions/q1/answer", [
      409,
      { code: "question_locked", reason: "started", message },
    ]);
    fake.set("GET /tournaments/t1/questions", [
      200,
      [question({ lock: { reason: "started", at: null } })],
    ]);
    await ui.click(screen.getByRole("radio", { name: "Alpha" }));
    await ui.click(save());
    await waitFor(() =>
      expect(toastMessages("error")).toEqual([
        "Réponse refusée : le premier match concerné a commencé, les réponses sont verrouillées.",
      ]),
    );
    expect(await screen.findByText("Verrouillée")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Tu n'as pas répondu.")).toBeTruthy();
  });

  it("says why a question was cancelled", async () => {
    const q = question({
      lock: { reason: "cancelled", at: null },
      cancelledReason: "Question en double",
    });
    await setup([q], { answers: [answer(q, "Alpha")] });
    expect(
      screen.getByText("Question annulée : Question en double"),
    ).toBeTruthy();
    expect(screen.getByText("Alpha")).toBeTruthy();
  });

  it("lets visitors read, and asks them to sign in", async () => {
    const { fake } = await setup([question()], { me: null });
    expect(
      screen.getByRole("link", { name: "Connecte-toi" }).getAttribute("href"),
    ).toContain("/login");
    expect(screen.getByText("Réponses possibles : Alpha, Bravo.")).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(fake.count("GET /me/answers")).toBe(0);
  });

  it("tells an admin they cannot answer on their tournament", async () => {
    await setup([question()], { owner: { id: user.id, displayName: "Zywoo" } });
    expect(screen.getByText(/Tu organises ce tournoi/)).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("says there is no question yet", async () => {
    await setup([]);
    expect(screen.getByText(/Pas encore de question/)).toBeTruthy();
  });

  it("explains a failed read and retries", async () => {
    const { fake, ui } = await setup([question()], { me: null });
    cleanup();
    fake.set("GET /tournaments/t1/questions", [503, { message: "Down" }]);
    render(
      withToasts(
        <AuthProvider>
          <QuestionBoard tournament={tournament} />
        </AuthProvider>,
      ),
    );
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    fake.set("GET /tournaments/t1/questions", [200, [question()]]);
    await ui.click(retry);
    expect(
      await screen.findByText("Qui va remporter le tournoi ?"),
    ).toBeTruthy();
  });
});
