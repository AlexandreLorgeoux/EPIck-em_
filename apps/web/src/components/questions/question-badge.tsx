import { Icon } from "@/components/brand/icon";
import type { Question } from "@/lib/api/models";
import { questionState, questionStates } from "./question-text";

export function QuestionBadge({ question }: { question: Question }) {
  const { label, icon, badge } = questionStates[questionState(question)];
  return (
    <span className={`oc-badge ${badge}`}>
      <Icon name={icon} />
      {label}
    </span>
  );
}
