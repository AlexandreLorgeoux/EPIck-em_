import type { BracketMatch, BracketSlot } from "@/lib/api/models";
import { Icon } from "@/components/brand/icon";
import { buttonClass } from "@/components/styles";
import { isPlayable, slotOrigin } from "./bracket-text";

// A team in a match, with its outcome as an Oracup badge: the icon helps at
// a glance, the word is what screen readers and color-blind users get
export function TeamLabel({
  slot,
  decided,
  drops = false,
  draw = false,
}: {
  slot: BracketSlot;
  decided: boolean;
  // Round robin: the match ended level, neither team won
  draw?: boolean;
  // The loser is beaten but not out: it drops to the losers bracket
  // (double elimination) or plays on in its group (round robin)
  drops?: boolean;
}) {
  if (slot.state === "bye")
    return <span className="text-ink-soft">Exempt</span>;
  if (!slot.team)
    return <span className="text-ink-soft">{slotOrigin(slot)}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={slot.winner ? "font-bold" : undefined}>
        {slot.team.name}
      </span>
      {/* Read as two words: "Alpha Vainqueur" */}
      {decided && " "}
      {decided && draw && (
        <span className="oc-badge oc-badge--soon">
          <Icon name="equal" />
          Nul
        </span>
      )}
      {decided && !draw && slot.winner && (
        <span className="oc-badge oc-badge--win">
          <Icon name="check" />
          Vainqueur
        </span>
      )}
      {decided && !draw && !slot.winner && (
        <span className="oc-badge oc-badge--loss">
          <Icon name="close" />
          {drops ? "Défaite" : "Éliminé"}
        </span>
      )}
    </span>
  );
}

// "3 – 1", or nothing before the match is played
export const scoreText = (match: BracketMatch) =>
  match.hasResult ? match.slots.map((slot) => slot.score ?? 0).join(" – ") : "";

// Opens the result form of a match; absent when there is nothing to enter
export function MatchAction({
  match,
  onOpen,
  disabled,
}: {
  match: BracketMatch;
  onOpen: (match: BracketMatch, button: HTMLButtonElement) => void;
  disabled?: boolean;
}) {
  if (!isPlayable(match)) return null;
  const label = match.hasResult ? "Corriger" : "Saisir le résultat";
  return (
    <button
      type="button"
      className={buttonClass}
      disabled={disabled}
      aria-label={`${label} de ${match.label}`}
      data-match={match.id}
      onClick={(event) => onOpen(match, event.currentTarget)}
    >
      {label}
    </button>
  );
}
