import type { PrismaService } from '../prisma/prisma.service.js';

/**
 * Removes the tournaments the demo organizer owns, with everything they
 * hold: results, history and predictions included, so a new run starts
 * over without duplicating them. Results and history are append-only for
 * the application; only this transaction sets `app.purge`, which lets the
 * database delete them (migration 20261209100000_allow_demo_purge).
 * Games, teams, players and accounts stay: the seed finds them by name.
 * Returns how many tournaments were removed.
 */
export async function purgeDemoTournaments(
  prisma: PrismaService,
  organizerEmail: string,
) {
  const tournaments = await prisma.tournament.findMany({
    where: { owner: { email: organizerEmail } },
    select: { id: true },
  });
  const ids = tournaments.map((t) => t.id);
  if (!ids.length) return 0;

  const inTournament = { stage: { tournamentId: { in: ids } } };
  const ofMatch = { match: inTournament };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.purge', 'on', true)`;
    await tx.$executeRaw`SELECT set_config('app.recompute', 'on', true)`;
    // Children first, the foreign keys refuse orphans
    const ofQuestion = { question: { tournamentId: { in: ids } } };
    await tx.answerChoice.deleteMany({ where: { answer: ofQuestion } });
    await tx.answer.deleteMany({ where: ofQuestion });
    await tx.question.deleteMany({ where: { tournamentId: { in: ids } } });
    await tx.prediction.deleteMany({ where: ofMatch });
    await tx.scoreAuditLog.deleteMany({ where: { tournamentId: { in: ids } } });
    await tx.matchOutcome.deleteMany({ where: ofMatch });
    await tx.slotAssignment.deleteMany({ where: { matchSlot: ofMatch } });
    await tx.roundStat.deleteMany({
      where: { round: { matchResult: ofMatch } },
    });
    await tx.roundScore.deleteMany({
      where: { round: { matchResult: ofMatch } },
    });
    await tx.round.deleteMany({ where: { matchResult: ofMatch } });
    await tx.matchResultEntrant.deleteMany({ where: { matchResult: ofMatch } });
    await tx.matchResult.deleteMany({ where: ofMatch });
    await tx.stageStanding.deleteMany({
      where: { stage: { tournamentId: { in: ids } } },
    });
    await tx.poolMember.deleteMany({
      where: { pool: { stage: { tournamentId: { in: ids } } } },
    });
    await tx.matchSlot.deleteMany({ where: ofMatch });
    await tx.match.deleteMany({ where: inTournament });
    await tx.pool.deleteMany({
      where: { stage: { tournamentId: { in: ids } } },
    });
    await tx.scoringConfig.deleteMany({ where: { tournamentId: { in: ids } } });
    await tx.tournamentInvite.deleteMany({
      where: { tournamentId: { in: ids } },
    });
    await tx.registration.deleteMany({ where: { tournamentId: { in: ids } } });
    await tx.stage.deleteMany({ where: { tournamentId: { in: ids } } });
    await tx.tournament.deleteMany({ where: { id: { in: ids } } });
  });
  return ids.length;
}
