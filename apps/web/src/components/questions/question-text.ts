import type { IconName } from "@/components/brand/icon";
import type { MyAnswer, Question } from "@/lib/api/models";
import { formatInZone } from "@/lib/time/zoned";

export type QuestionState = "open" | "locked" | "cancelled";

export const questionState = ({ lock }: Question): QuestionState =>
  lock.reason === null
    ? "open"
    : lock.reason === "cancelled"
      ? "cancelled"
      : "locked";

// Each state is an icon and a word, never a color alone
export const questionStates: Record<
  QuestionState,
  { label: string; icon: IconName; badge: string }
> = {
  open: { label: "Ouverte", icon: "clock", badge: "oc-badge--soon" },
  locked: { label: "Verrouillée", icon: "lock", badge: "oc-badge--locked" },
  cancelled: { label: "Annulée", icon: "info", badge: "oc-badge--locked" },
};

// Until when the question takes answers, or why it takes none
export function lockText(
  { lock, cancelledReason }: Question,
  timeZone: string,
): string {
  switch (lock.reason) {
    case "cancelled":
      return `Question annulée : ${cancelledReason}`;
    case "closed":
      return "L'heure limite est passée : réponses verrouillées.";
    case "started":
      return "Le premier match concerné a commencé : réponses verrouillées.";
    case "played":
      return "Un match concerné est joué : réponses verrouillées.";
    case null:
      return lock.at
        ? `Réponses ouvertes jusqu'au ${formatInZone(lock.at, timeZone)}.`
        : "Réponses ouvertes jusqu'au début du premier match concerné.";
  }
}

// "Alpha et Bravo"
export const answerText = ({
  question,
  optionIds,
}: Pick<MyAnswer, "question" | "optionIds">): string =>
  question.options
    .filter((option) => optionIds.includes(option.id))
    .map((option) => option.label)
    .join(" et ");
