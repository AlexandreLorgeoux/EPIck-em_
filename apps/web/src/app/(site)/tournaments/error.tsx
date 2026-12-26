"use client";

import { ErrorMessage } from "@/components/messages";
import { buttonClass } from "@/components/styles";

export default function TournamentsError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-12">
      <h1 className="display">Tournois</h1>
      <ErrorMessage>
        Impossible de charger les tournois. Réessaie dans un instant.
      </ErrorMessage>
      <button
        type="button"
        className={`${buttonClass} self-start`}
        onClick={reset}
      >
        Réessayer
      </button>
    </div>
  );
}
