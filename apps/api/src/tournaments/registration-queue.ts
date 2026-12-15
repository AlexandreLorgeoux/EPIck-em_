import type { Prisma } from '../generated/prisma/client.js';
import { COUNTED_STATUSES, hasRoom } from './registration-rules.js';

type Tx = Prisma.TransactionClient;

// Registrations that take part in the bracket
export const ACTIVE_REGISTRATION: Prisma.RegistrationWhereInput = {
  status: { in: COUNTED_STATUSES },
};

// Places taken in a tournament
export const takenPlaces = (tx: Tx, tournamentId: string) =>
  tx.registration.count({
    where: { tournamentId, status: { in: COUNTED_STATUSES } },
  });

// Moves the first waiting entries up while there is room, first come, first
// served. Run after a place is freed or the capacity grows, under the
// tournament's lock.
export async function promoteWaitlist(
  tx: Tx,
  tournamentId: string,
  capacity: number | null,
) {
  let taken = await takenPlaces(tx, tournamentId);
  while (hasRoom(capacity, taken)) {
    const next = await tx.registration.findFirst({
      where: { tournamentId, status: 'waitlisted' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    if (!next) return;
    await tx.registration.update({
      where: { id: next.id },
      data: { status: 'registered' },
    });
    taken += 1;
  }
}
