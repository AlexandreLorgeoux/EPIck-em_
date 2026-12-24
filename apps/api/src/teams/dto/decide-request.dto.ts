import { IsIn } from 'class-validator';

export const DECISIONS = ['accepted', 'refused'] as const;

export class DecideRequestDto {
  /** @example "accepted" */
  @IsIn(DECISIONS, {
    message: `decision must be one of: ${DECISIONS.join(', ')}`,
  })
  decision: (typeof DECISIONS)[number];
}
