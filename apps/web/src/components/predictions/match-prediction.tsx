"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/styles";
import type { BracketMatch, Prediction } from "@/lib/api/models";
import { formatInZone, zoneName } from "@/lib/time/zoned";
import { PredictionBadge } from "./prediction-badge";
import { PredictionForm } from "./prediction-form";
import {
  lockText,
  matchPredictionState,
  pickText,
  pointsText,
} from "./prediction-text";

/**
 * The user's prediction on a match: its state, their pick and, while the
 * match is open, a button that turns into the form. Focus goes into the
 * form, then back to the button, or to the text when the match locked.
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

  const close = () => setEditing(false);

  if (match.predictionLock === "bye") return null;

  if (showForm) {
    return (
      <PredictionForm
        match={match}
        prediction={prediction}
        byPlacement={byPlacement}
        onSaved={(saved) => {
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

  const state = matchPredictionState(match, prediction);
  const label = prediction ? "Modifier mon pronostic" : "Pronostiquer";
  return (
    <div
      ref={textRef}
      tabIndex={-1}
      className="flex flex-col items-start gap-2"
    >
      <PredictionBadge state={state} />
      {prediction ? (
        <p className="body-sm">
          Mon pronostic : <strong>{pickText(prediction)}</strong>
          {(state === "correct" || state === "wrong") &&
            `, ${pointsText(prediction.points)}`}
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
