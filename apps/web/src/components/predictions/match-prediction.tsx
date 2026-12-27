"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/styles";
import type { BracketMatch, Prediction } from "@/lib/api/models";
import { useMotion, whenSeen, type Point } from "@/lib/motion";
import { formatInZone, zoneName } from "@/lib/time/zoned";
import { PredictionBadge } from "./prediction-badge";
import { PredictionForm } from "./prediction-form";
import {
  isExactScore,
  lockText,
  matchPredictionState,
  pickText,
  pointsText,
} from "./prediction-text";

/**
 * The user's prediction on a match: its state, their pick and, while the
 * match is open, a button that turns into the form. Focus goes into the
 * form, then back to the button, or to the text when the match locked.
 * A prediction being saved and a result coming in are animated, over a page
 * that already shows them.
 */
export function MatchPrediction({
  match,
  prediction,
  onSaved,
  onRefused,
  timeZone,
  byPlacement,
  canPredict = true,
}: {
  match: BracketMatch;
  timeZone: string;
  // An FFA lobby: its winner only, no exact score
  byPlacement?: boolean;
  // False for an admin on a tournament they run: no button to predict
  canPredict?: boolean;
  prediction?: Prediction;
  onSaved: (prediction: Prediction) => void;
  onRefused: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const open = match.predictionLock === null;
  const showForm = editing && open && canPredict;
  const formShown = useRef(false);
  const motion = useMotion();
  const dotRef = useRef<HTMLSpanElement>(null);
  const badgeRef = useRef<HTMLSpanElement>(null);
  const exactRef = useRef<HTMLParagraphElement>(null);
  // Where the dot was in the form that was just saved
  const pickedAt = useRef<Point | null>(null);

  const state = matchPredictionState(match, prediction);
  const resolved = state === "correct" || state === "wrong";
  const exact = state === "correct" && isExactScore(match, prediction);
  // Once resolved, always: a correction does not celebrate again
  const known = useRef({ id: prediction?.id, resolved });

  // The form closed, or a live update locked the match: focus, if it was
  // in the form, is not lost
  useEffect(() => {
    if (formShown.current && !showForm) {
      const focused = document.activeElement;
      if (!focused || focused === document.body)
        (buttonRef.current ?? textRef.current)?.focus();
    }
    formShown.current = showForm;
  }, [showForm]);

  // Saved: the dot goes from the picked team to "Mon pronostic"
  useLayoutEffect(() => {
    const from = pickedAt.current;
    pickedAt.current = null;
    if (showForm || !from || !dotRef.current) return;
    motion.stop();
    motion.fly(from, dotRef.current);
    motion.ring(dotRef.current, 40, { duration: 380, delay: 380 });
  }, [showForm, motion]);

  // The result came while the page was open
  useLayoutEffect(() => {
    const before = known.current;
    const same = before.id === prediction?.id;
    known.current = {
      id: prediction?.id,
      resolved: resolved || (same && before.resolved),
    };
    if (!resolved || !same || before.resolved) return;
    // Not while the match is out of sight: it would be missed
    return whenSeen(badgeRef.current, () => {
      motion.stop();
      // Quiet on purpose
      if (state === "wrong") {
        motion.animate(badgeRef.current, [{ opacity: 0 }, { opacity: 1 }], {
          duration: 500,
        });
        return;
      }
      motion.animate(
        badgeRef.current,
        [
          { opacity: 0, transform: "scale(1.9) rotate(-8deg)" },
          { opacity: 1, transform: "scale(.94)", offset: 0.7 },
          { opacity: 1, transform: "none" },
        ],
        { duration: 340 },
      );
      if (dotRef.current)
        motion.ring(dotRef.current, exact ? 150 : 70, {
          duration: exact ? 800 : 500,
        });
      if (exact && exactRef.current) {
        motion.burst(exactRef.current);
        motion.animate(
          exactRef.current,
          [
            { opacity: 0, transform: "scale(.5)" },
            { opacity: 1, transform: "scale(1.08)", offset: 0.55 },
            { opacity: 1, transform: "none" },
          ],
          { duration: 550 },
        );
      }
    });
  }, [prediction?.id, resolved, state, exact, motion]);

  const close = () => setEditing(false);

  if (match.predictionLock === "bye") return null;

  if (showForm) {
    return (
      <PredictionForm
        match={match}
        prediction={prediction}
        byPlacement={byPlacement}
        onSaved={(saved, from) => {
          pickedAt.current = from;
          onSaved(saved);
          close();
        }}
        onRefused={() => {
          // Closed once the new state is known, so the button does not
          // come back for a match that just locked
          void onRefused().finally(close);
        }}
        onCancel={close}
      />
    );
  }

  const label = prediction ? "Modifier mon pronostic" : "Pronostiquer";
  return (
    <div
      ref={textRef}
      tabIndex={-1}
      className="flex flex-col items-start gap-2"
    >
      <span ref={badgeRef} className="inline-flex">
        <PredictionBadge state={state} />
      </span>
      {exact && (
        <p ref={exactRef} className="heading text-brand">
          Score exact !
        </p>
      )}
      {prediction ? (
        <p className="body-sm">
          <span ref={dotRef} className="oc-pick-dot mr-2" aria-hidden="true" />
          Mon pronostic : <strong>{pickText(prediction)}</strong>
          {resolved && `, ${pointsText(prediction.points)}`}
        </p>
      ) : (
        !open && <p className="body-sm text-ink-soft">{lockText(match)}</p>
      )}
      {open && match.scheduledAt && (
        <p className="body-sm">
          Pronostics ouverts jusqu&apos;au{" "}
          <time dateTime={match.scheduledAt}>
            {formatInZone(match.scheduledAt, timeZone)}
          </time>
          <span className="sr-only"> (heure de {zoneName(timeZone)})</span>
        </p>
      )}
      {open && canPredict && (
        <button
          ref={buttonRef}
          type="button"
          className={buttonClass}
          aria-label={`${label}, ${match.label}`}
          onClick={() => setEditing(true)}
        >
          {prediction ? "Modifier" : "Pronostiquer"}
        </button>
      )}
    </div>
  );
}
