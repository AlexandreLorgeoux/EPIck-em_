import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LogoMark } from "@/components/brand/logo";
import { IntroFilm, ReplayFilmButton } from "@/components/intro/intro-film";
import { MatchCard } from "@/components/match/match-card";
import { TournamentCard } from "@/components/match/tournament-card";
import { ResultsRecap } from "@/components/predictions/results-recap";
import { CardsSkeleton } from "@/components/skeleton";
import { primaryButtonClass } from "@/components/styles";
import { getPublicFeed, type FeedMatch } from "@/lib/api/public-feed";
import { routes } from "@/lib/routes";

function MatchCards({ items }: { items: FeedMatch[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <li key={item.match.id}>
          <MatchCard
            item={item}
            tournament={item.tournament.name}
            timeZone={item.tournament.timezone}
            href={routes.tournament(item.tournament.slug)}
          />
        </li>
      ))}
    </ul>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="title">
        {title}
      </h2>
      {children}
    </section>
  );
}

async function Feed() {
  // Read at request time, not at build time when the API is not there;
  // the answers are still cached between visitors
  await connection();
  const feed = await getPublicFeed();
  if (!feed.running.length && !feed.finished.length) {
    return <p>Aucun tournoi pour l&apos;instant. Reviens bientôt.</p>;
  }
  return (
    <>
      <Section id="live-heading" title="En direct">
        {feed.live.length ? (
          <MatchCards items={feed.live} />
        ) : (
          <p className="text-ink-soft">
            Aucun match en direct pour l&apos;instant.
          </p>
        )}
        {feed.running.length > 0 && (
          <>
            <h3 className="heading">Tournois en cours</h3>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {feed.running.map((s) => (
                <li key={s.tournament.id}>
                  <TournamentCard tournament={s.tournament} live={s.live} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section id="next-heading" title="À venir">
        {feed.upcoming.length ? (
          <MatchCards items={feed.upcoming} />
        ) : (
          <p className="text-ink-soft">
            Aucun match prévu pour l&apos;instant.
          </p>
        )}
      </Section>

      {feed.finished.length > 0 && (
        <Section id="finished-heading" title="Terminés">
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {feed.finished.map((s) => (
              <li key={s.tournament.id}>
                <TournamentCard
                  tournament={s.tournament}
                  champion={s.champion}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

// What is happening now, first: live matches, then the next ones, then the
// finished tournaments. Public, no account needed to follow.
export default function Home() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10">
      <IntroFilm />
      <ResultsRecap />
      <div className="flex flex-col items-start gap-4">
        <div className="flex items-center gap-4">
          <LogoMark size={56} />
          <h1 className="display-xl">Oracup</h1>
        </div>
        <p className="body-lg max-w-2xl text-ink-soft">
          Suis les tournois en direct et pronostique chaque match. Des points,
          des classements, aucune mise.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={routes.tournaments} className={primaryButtonClass}>
            Voir tous les tournois
          </Link>
          <ReplayFilmButton />
        </div>
      </div>
      <Suspense
        fallback={<CardsSkeleton label="Chargement des matchs…" count={3} />}
      >
        <Feed />
      </Suspense>
    </div>
  );
}
