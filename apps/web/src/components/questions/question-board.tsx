"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorMessage } from "@/components/messages";
import { pointsText } from "@/components/predictions/prediction-text";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type { MyAnswer, Question, Tournament } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { useTournamentStream } from "@/lib/live/use-tournament-stream";
import { routes } from "@/lib/routes";
import { zoneName } from "@/lib/time/zoned";
import { AnswerForm } from "./answer-form";
import { QuestionBadge } from "./question-badge";
import { answerText, lockText, questionState } from "./question-text";

interface Loaded {
  // Whose answers they are; undefined for a visitor
  userId: string | undefined;
  questions: Question[];
  answers: Map<string, MyAnswer>;
}

// A longer wait overflows setTimeout, and fires at once
const MAX_WAIT_MS = 2 ** 31 - 1;

/**
 * The Pick'em questions of a tournament, with the signed-in user's answer
 * to each. Read again when a result comes or a question locks.
 */
export function QuestionBoard({
  tournament,
}: {
  tournament: Pick<Tournament, "id" | "slug" | "timezone" | "owner">;
}) {
  const { user, loading } = useAuth();
  const userId = user?.id;
  const { id, slug, timezone } = tournament;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // The last call wins: an older answer never replaces a newer one
  const running = useRef<AbortController>(undefined);
  // An admin does not answer on a tournament they run
  const owns = user?.role === "admin" && user.id === tournament.owner.id;

  const read = useCallback(() => {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;
    return Promise.all([
      api.get<Question[]>(`/tournaments/${id}/questions`, { signal }),
      userId
        ? api.get<MyAnswer[]>("/me/answers", {
            query: { tournament: id },
            signal,
          })
        : [],
    ]).then(
      ([questions, answers]) => {
        if (signal.aborted) return;
        setLoaded({
          userId,
          questions,
          answers: new Map(answers.map((a) => [a.question.id, a])),
        });
        setError("");
      },
      (caught: unknown) => {
        if (signal.aborted) return;
        setError(
          apiErrorMessage(
            caught,
            "Impossible de charger les questions. Réessaie dans un instant.",
          ),
        );
        throw caught;
      },
    );
  }, [id, userId]);

  useEffect(() => {
    if (loading) return;
    // The error is on screen, with a button to retry
    read().catch(() => {});
    return () => running.current?.abort();
  }, [read, loading]);

  useTournamentStream(id, read);

  // No event comes when a question locks: read again then. The server
  // decides; if it still says open, ask again a few seconds later.
  useEffect(() => {
    const now = Date.now();
    const locks = (loaded?.questions ?? [])
      .filter((q) => q.lock.reason === null && q.lock.at)
      .map((q) => Date.parse(q.lock.at!) - now);
    if (!locks.length) return;
    const next = Math.min(...locks);
    const timer = setTimeout(
      () => read().catch(() => {}),
      next > 0 ? Math.min(next + 1000, MAX_WAIT_MS) : 5000,
    );
    return () => clearTimeout(timer);
  }, [loaded, read]);

  // Never the answers of the user signed in before
  const current =
    !loading && loaded && loaded.userId === userId ? loaded : null;

  return (
    <div className="flex flex-col gap-4">
      <h2 ref={heading} tabIndex={-1} className="title">
        Questions Pick&apos;em
      </h2>
      <p>
        Réponds avant le verrouillage : une bonne réponse rapporte les points
        indiqués, une erreur n&apos;en retire aucun. Heures de{" "}
        {zoneName(timezone)}.
      </p>
      {!loading && !user && (
        <p>
          <Link
            href={loginPath(routes.tournamentQuestions(slug))}
            className="underline underline-offset-4"
          >
            Connecte-toi
          </Link>{" "}
          pour répondre aux questions.
        </p>
      )}
      {owns && (
        <p className="body-sm text-ink-soft">
          Tu organises ce tournoi : en tant qu&apos;administrateur, tu ne peux
          pas répondre à ses questions.
        </p>
      )}
      {error && !current && (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              // This button goes away: focus what stays
              heading.current?.focus();
              setError("");
              read().catch(() => {});
            }}
          >
            Réessayer
          </button>
        </>
      )}
      {!current && !error && (
        <p role="status" className="text-ink-soft">
          Chargement des questions…
        </p>
      )}
      {current && !current.questions.length && (
        <p className="oc-card">
          Pas encore de question sur ce tournoi. Reviens avant le premier match.
        </p>
      )}
      {current && current.questions.length > 0 && (
        <ul className="grid gap-4">
          {current.questions.map((question) => {
            const mine = current.answers.get(question.id);
            const open = questionState(question) === "open";
            return (
              <li key={question.id} className="oc-card">
                <div className="oc-match__head flex-wrap">
                  <span>{pointsText(question.points)}</span>
                  <QuestionBadge question={question} />
                </div>
                <h3 className="heading break-words">{question.prompt}</h3>
                <p className="body-sm text-ink-soft">
                  {lockText(question, timezone)}
                </p>
                {mine && (
                  <p>
                    Ta réponse :{" "}
                    <strong>
                      {answerText({ question, optionIds: mine.optionIds })}
                    </strong>
                  </p>
                )}
                {user && !owns && open ? (
                  <AnswerForm
                    question={question}
                    optionIds={mine?.optionIds}
                    onSaved={(answer) =>
                      setLoaded(
                        (before) =>
                          before && {
                            ...before,
                            answers: new Map(before.answers).set(
                              question.id,
                              answer,
                            ),
                          },
                      )
                    }
                    onRefused={() => read().catch(() => {})}
                  />
                ) : (
                  !mine && (
                    <p className="text-ink-soft">
                      {user && !owns
                        ? "Tu n'as pas répondu."
                        : `Réponses possibles : ${question.options.map((o) => o.label).join(", ")}.`}
                    </p>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
