import type { Bracket, StageState } from "@/lib/api/models";

const STATES: Record<StageState, string> = {
  waiting: "en attente",
  running: "en cours",
  complete: "terminée",
};

/**
 * The stages of a tournament, to move between them: "Poules · terminée",
 * "Phase finale · en cours". Nothing for a tournament of one stage. A
 * stage still waiting for its teams says where they come from.
 */
export function StageNav({
  bracket,
  onStage,
  busy,
}: {
  bracket: Bracket;
  onStage: (position: number) => void;
  busy?: boolean;
}) {
  const { stages, stage } = bracket;
  if (stages.length < 2) return null;
  const shown = stages.find((s) => s.position === stage.position);
  const before = stages.find((s) => s.position === stage.position - 1);
  return (
    <>
      <div role="group" aria-label="Phases" className="flex flex-wrap gap-2">
        {stages.map((s) => {
          const pressed = s.position === stage.position;
          return (
            <button
              key={s.position}
              type="button"
              aria-pressed={pressed}
              disabled={busy}
              onClick={() => {
                if (!pressed) onStage(s.position);
              }}
              // Pressed: filled like the main action, and aria-pressed
              className={`oc-btn ${pressed ? "oc-btn--primary" : "oc-btn--secondary"}`}
            >
              {s.name}
              <span className="font-normal"> · {STATES[s.state]}</span>
            </button>
          );
        })}
      </div>
      {shown?.state === "waiting" && before && (
        <p className="body-sm text-ink-soft">
          Les équipes de cette phase seront connues quand tous les matchs de la
          phase {before.name} seront joués.
        </p>
      )}
    </>
  );
}
