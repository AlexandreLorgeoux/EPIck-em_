import type { QuestionTemplateCode, Range } from '../engine/questions.js';

// The French texts of the questions, written when one is created: they are
// shown as they are, like the stage names

const place = (n: number) => (n === 1 ? '1re' : `${n}e`);

const placeLabel = ({ min, max }: Range) =>
  max === null || max === min
    ? `${place(min)} place`
    : `${place(min)} à ${place(max)} place`;

const countLabel = ({ min, max }: Range) =>
  max === null
    ? min === 0
      ? '0 ou plus'
      : `${min} ou plus`
    : max === min
      ? `${min}`
      : `${min} à ${max}`;

export const rangeLabel = (template: QuestionTemplateCode, range: Range) =>
  template === 'final_place' ? placeLabel(range) : countLabel(range);

export function promptOf(
  template: QuestionTemplateCode,
  subject: { participant?: string; stat?: string },
): string {
  switch (template) {
    case 'tournament_winner':
      return 'Qui va remporter le tournoi ?';
    case 'finalists':
      return 'Quels seront les deux finalistes ?';
    case 'final_place':
      return `À quelle place va finir ${subject.participant} ?`;
    case 'last_round_matches':
      return "Combien de matchs iront jusqu'à la dernière manche ?";
    case 'most_chosen_stat':
      return `« ${subject.stat} » : quel choix reviendra le plus souvent ?`;
  }
}
