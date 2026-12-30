"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useState } from "react";
import { ErrorMessage } from "@/components/messages";
import { QuestionBadge } from "@/components/questions/question-badge";
import {
  answerText,
  questionState,
} from "@/components/questions/question-text";
import { buttonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type {
  Leaderboard,
  MyAnswer,
  Prediction,
  PredictionStatus,
} from "@/lib/api/models";
import { useOptionalAuth } from "@/lib/auth/auth-provider";
import { useAnnouncer } from "@/lib/live/use-announcer";
import { useTournamentStream } from "@/lib/live/use-tournament-stream";
import { routes } from "@/lib/routes";
import { addSeenResults } from "@/lib/seen-results";
import { PredictionBadge } from "./prediction-badge";
import {
  pickText,
  pointsText,
  predictionState,
  totalPoints,
} from "./prediction-text";

type Filter = "all" | PredictionStatus;

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "pending", label: "En attente" },
  { value: "correct", label: "Justes" },
  { value: "wrong", label: "Faux" },
  { value: "cancelled", label: "Annulés" },
];

interface Group {
  tournament: Prediction["tournament"];
  predictions: Prediction[];
  // Answers to its Pick'em questions
  answers: MyAnswer[];
  // The user's place in the tournament leaderboard; null when unknown
  rank: number | null;
}

type Loaded =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; groups: Group[] };

// An answer waits for its result, unless its question is cancelled
const answerStatus = ({ question }: MyAnswer): PredictionStatus =>
  questionState(question) === "cancelled" ? "cancelled" : "pending";

const statusesOf = (group: Group) => [
  ...group.predictions.map((p) => p.status),
  ...group.answers.map(answerStatus),
];

// Each tournament's predictions and answers, newest tournament first (the API gives
// the oldest first), with the user's rank
async function load(tournament?: string): Promise<Group[]> {
  const query = tournament ? { tournament } : undefined;
  const [predictions, answers] = await Promise.all([
    api.get<Prediction[]>("/me/predictions", { query }),
    api.get<MyAnswer[]>("/me/answers", { query }),
  ]);
  const groups = new Map<string, Group>();
  const groupOf = (of: Prediction["tournament"]) => {
    const group = groups.get(of.id) ?? {
      tournament: of,
      predictions: [],
      answers: [],
      rank: null,
    };
    groups.set(of.id, group);
    return group;
  };
  for (const prediction of predictions)
    groupOf(prediction.tournament).predictions.push(prediction);
  for (const answer of answers) groupOf(answer.tournament).answers.push(answer);
  // Ids grow with time
  const list = [...groups.values()].sort((a, b) =>
    a.tournament.id < b.tournament.id ? 1 : -1,
  );
  // The rank is a bonus: a failed read leaves it out, not the predictions
  await Promise.all(
    list.map(async (group) => {
      try {
        const board = await api.get<Leaderboard>(
          `/tournaments/${group.tournament.id}/leaderboard`,
          { query: { page: 1, pageSize: 1 } },
        );
        group.rank = board.me?.rank ?? null;
      } catch {
        group.rank = null;
      }
    }),
  );
  return list;
}

// Follows one tournament with pending predictions: a result there changes
// them. Renders nothing.
function FollowTournament({
  id,
  onChange,
}: {
  id: string;
  onChange: () => Promise<void>;
}) {
  useTournamentStream(id, onChange);
  return null;
}

/**
 * Every prediction of the signed-in user, by tournament, with what each
 * earned and what is still pending; or one tournament's only (its "Mes
 * pronostics" tab). Pending predictions update live when a result comes.
 */
export function MyPredictionsView({
  tournament,
}: {
  // Only this tournament, without its heading
  tournament?: { id: string; slug: string };
}) {
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  const [filter, setFilter] = useState<Filter>("all");
  const { message, announce } = useAnnouncer();
  const filterId = useId();
  const userId = useOptionalAuth()?.user?.id;

  // On screen now: not news for the recap of the home page
  useEffect(() => {
    if (userId && loaded.kind === "ready")
      addSeenResults(
        userId,
        loaded.groups.flatMap((group) => group.predictions),
      );
  }, [userId, loaded]);

  const read = useCallback(
    () =>
      load(tournament?.id).then(
        (groups) => setLoaded({ kind: "ready", groups }),
        (caught: unknown) =>
          // A failed update keeps the list on screen
          setLoaded((before) =>
            before.kind === "ready"
              ? before
              : {
                  kind: "error",
                  message: apiErrorMessage(
                    caught,
                    "Impossible de charger tes pronostics. Réessaie dans un instant.",
                  ),
                },
          ),
      ),
    [tournament?.id],
  );

  useEffect(() => {
    read();
  }, [read]);

  const onChange = useCallback(async () => {
    await read();
    announce(() => "Tes pronostics sont à jour.");
  }, [read, announce]);

  if (loaded.kind === "loading") {
    return (
      <p role="status" className="text-ink-soft">
        Chargement de tes pronostics…
      </p>
    );
  }
  if (loaded.kind === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorMessage>{loaded.message}</ErrorMessage>
        <button
          type="button"
          className={buttonClass}
          onClick={() => {
            setLoaded({ kind: "loading" });
            read();
          }}
        >
          Réessayer
        </button>
      </div>
    );
  }

  const all = loaded.groups.flatMap((g) => g.predictions);
  const statuses = loaded.groups.flatMap(statusesOf);
  if (!statuses.length) {
    return (
      <div className="oc-card justify-items-start">
        <p>
          Tu n&apos;as pas encore de pronostic
          {tournament ? " sur ce tournoi" : ""}. Choisis un match ouvert et
          appuie sur « Pronostiquer ».
        </p>
        <Link
          href={
            tournament
              ? routes.tournamentBracket(tournament.slug)
              : routes.tournaments
          }
          className="oc-btn oc-btn--primary"
        >
          {tournament ? "Voir les matchs" : "Voir les tournois"}
        </Link>
      </div>
    );
  }

  const shown = loaded.groups
    .map((group) => ({
      ...group,
      predictions: group.predictions.filter(
        (p) => filter === "all" || p.status === filter,
      ),
      answers: group.answers.filter(
        (a) => filter === "all" || answerStatus(a) === filter,
      ),
    }))
    .filter((group) => statusesOf(group).length > 0);

  return (
    <div className="flex flex-col gap-6">
      {loaded.groups
        .filter((g) => statusesOf(g).includes("pending"))
        .map((g) => (
          <FollowTournament
            key={g.tournament.id}
            id={g.tournament.id}
            onChange={onChange}
          />
        ))}
      <p role="status" aria-label="Mises à jour" className="sr-only">
        {message}
      </p>

      {!tournament && (
        <p className="heading">Total : {pointsText(totalPoints(all))}</p>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="oc-field__label">Afficher</legend>
        <div className="oc-tabbar flex flex-wrap gap-2">
          {filters.map(({ value, label }) => {
            const count =
              value === "all"
                ? statuses.length
                : statuses.filter((status) => status === value).length;
            return (
              <label
                key={value}
                className={`oc-btn ${filter === value ? "oc-btn--primary" : "oc-btn--secondary"}`}
              >
                <input
                  type="radio"
                  name={filterId}
                  value={value}
                  checked={filter === value}
                  onChange={() => setFilter(value)}
                  className="sr-only"
                />
                {label} ({count})
              </label>
            );
          })}
        </div>
      </fieldset>

      {!shown.length && (
        <p className="text-ink-soft">Aucun pronostic dans cette catégorie.</p>
      )}

      {shown.map((group) => (
        <TournamentPredictions
          key={group.tournament.id}
          group={group}
          titled={!tournament}
        />
      ))}
    </div>
  );
}

function TournamentPredictions({
  group: { tournament, predictions, answers, rank },
  titled,
}: {
  group: Group;
  titled: boolean;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className={titled ? "title" : "sr-only"}>
          {titled ? (
            <Link
              href={routes.tournament(tournament.slug)}
              className="underline underline-offset-4"
            >
              {tournament.name}
            </Link>
          ) : (
            `Pronostics, ${tournament.name}`
          )}
        </h2>
        <p className="flex flex-wrap gap-x-4">
          <span className="font-bold">
            {pointsText(totalPoints(predictions))}
          </span>
          {rank !== null && (
            <Link
              href={routes.leaderboard(tournament.slug)}
              className="underline underline-offset-4"
            >
              {rank}
              <sup>{rank === 1 ? "er" : "e"}</sup> au classement
            </Link>
          )}
        </p>
      </div>
      {predictions.length > 0 && (
        <div
          role="region"
          aria-label={`Tableau des pronostics, ${tournament.name}`}
          tabIndex={0}
          className="relative overflow-x-auto"
        >
          <table className="oc-table max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
            <thead>
              <tr>
                {["Match", "Pronostic", "Statut", "Points"].map((title) => (
                  <th key={title} scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {predictions.map((prediction) => (
                <tr key={prediction.id} className="align-top">
                  <th scope="row" className="text-ink">
                    {prediction.match.label}
                    <span className="block font-normal">
                      {prediction.match.teams
                        .map((team) => team?.name ?? "À déterminer")
                        .join(" contre ")}
                    </span>
                  </th>
                  <td>
                    {pickText(prediction)}
                    {!prediction.locked && prediction.status === "pending" && (
                      <Link
                        href={routes.tournamentBracket(tournament.slug)}
                        className="block underline underline-offset-4"
                        aria-label={`Modifier mon pronostic sur ${prediction.match.label}`}
                      >
                        Modifier
                      </Link>
                    )}
                  </td>
                  <td>
                    <PredictionBadge
                      state={predictionState(prediction, prediction.locked)}
                    />
                  </td>
                  <td className="tabular">{prediction.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {answers.length > 0 && (
        <div
          role="region"
          aria-label={`Tableau des réponses Pick'em, ${tournament.name}`}
          tabIndex={0}
          className="relative overflow-x-auto"
        >
          <table className="oc-table max-sm:[&_td]:px-1 max-sm:[&_th]:px-1">
            <thead>
              <tr>
                {["Question", "Ta réponse", "Statut"].map((title) => (
                  <th key={title} scope="col">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {answers.map(({ question, optionIds }) => (
                <tr key={question.id} className="align-top">
                  <th scope="row" className="text-ink">
                    {question.prompt}
                    <span className="block font-normal">
                      {pointsText(question.points)} à gagner
                    </span>
                  </th>
                  <td>
                    {answerText({ question, optionIds })}
                    {questionState(question) === "open" && (
                      <Link
                        href={routes.tournamentQuestions(tournament.slug)}
                        className="block underline underline-offset-4"
                        aria-label={`Modifier ma réponse : ${question.prompt}`}
                      >
                        Modifier
                      </Link>
                    )}
                  </td>
                  <td>
                    <QuestionBadge question={question} />
                    {question.cancelledReason && (
                      <span className="body-sm block text-ink-soft">
                        {question.cancelledReason}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
