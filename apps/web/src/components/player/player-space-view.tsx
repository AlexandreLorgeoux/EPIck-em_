"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { api } from "@/lib/api/client";
import type { PlayerSpace } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { useApiForm } from "@/lib/forms/use-api-form";
import { registrationStatusText } from "@/lib/registration";
import { routes } from "@/lib/routes";
import { CreateTeamForm } from "./create-team-form";
import { JoinRequests } from "./join-requests";
import { TeamSearch } from "./team-search";

const handleLabels = { handle: "Pseudo de joueur" };

// Everything that concerns the user as a player, in one place. A spectator
// sees how to become one instead of an error.
export function PlayerSpaceView() {
  const [space, setSpace] = useState<PlayerSpace | null>(null);
  const [error, setError] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const found = await api.get<PlayerSpace>("/me/player", { signal });
      if (signal.aborted) return;
      setSpace(found);
      setError("");
    } catch (caught) {
      if (signal.aborted) return;
      setError(
        apiErrorMessage(
          caught,
          "Impossible de charger ton espace joueur. Réessaie dans un instant.",
        ),
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the call
    read(controller.signal);
    return () => controller.abort();
  }, [read]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Mon espace joueur</h1>
      {/* Always there: focus lands here when the retry button goes away */}
      <div ref={boxRef} tabIndex={-1} className="flex flex-col gap-8">
        {content()}
      </div>
    </div>
  );

  function content() {
    if (error) {
      return (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <button
            type="button"
            className={`${buttonClass} self-start`}
            onClick={() => {
              boxRef.current?.focus();
              setError("");
              read(new AbortController().signal);
            }}
          >
            Réessayer
          </button>
        </>
      );
    }
    if (!space) return <p role="status">Chargement de ton espace joueur…</p>;
    if (!space.player) return <BecomePlayer onDone={setSpace} />;
    return (
      <Space
        space={space}
        onChange={() => read(new AbortController().signal)}
      />
    );
  }
}

function BecomePlayer({ onDone }: { onDone: (space: PlayerSpace) => void }) {
  const { refresh } = useAuth();
  const form = useApiForm(handleLabels);

  return (
    <section aria-labelledby="become-heading" className="flex flex-col gap-3">
      <h2 id="become-heading" className="title">
        Deviens joueur
      </h2>
      <p>
        Tu n&apos;as pas encore de profil de joueur. Avec un profil, tu peux
        rejoindre ou créer une équipe et t&apos;inscrire à des tournois, avec le
        même compte que pour pronostiquer.
      </p>
      <form
        id={form.id}
        noValidate
        className="oc-card gap-4"
        onSubmit={form.onSubmit(async (values) => {
          const created = await api.post<PlayerSpace>("/me/player", {
            handle: values.handle,
          });
          // A new session carries the new role to the sidebar
          await refresh();
          onDone(created);
          return "Ton profil de joueur est créé.";
        })}
      >
        <FormField
          label={handleLabels.handle}
          hint="Le nom sous lequel les autres te voient jouer, de 2 à 32 caractères."
          error={form.fieldErrors.handle}
        >
          {(props) => (
            <input
              {...props}
              name="handle"
              autoComplete="nickname"
              required
              className={controlClass}
            />
          )}
        </FormField>
        {form.formError && (
          <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
        )}
        <button
          type="submit"
          disabled={form.pending}
          className={`${primaryButtonClass} self-start`}
        >
          {form.pending ? "Création…" : "Devenir joueur"}
        </button>
      </form>
    </section>
  );
}

function Space({
  space,
  onChange,
}: {
  space: PlayerSpace;
  onChange: () => void;
}) {
  return (
    <>
      <p>
        Tu joues sous le pseudo <strong>{space.player?.handle}</strong>.
      </p>

      <section aria-labelledby="teams-heading" className="flex flex-col gap-3">
        <h2 id="teams-heading" className="title">
          Mes équipes
        </h2>
        {space.teams.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {space.teams.map((team) => (
              <li key={team.id} className="oc-card gap-1">
                <h3 className="title break-words [overflow-wrap:anywhere]">
                  {team.name}
                  {team.tag && (
                    <span className="text-ink-soft"> [{team.tag}]</span>
                  )}
                </h3>
                <p className="text-ink-soft">
                  {team.isCaptain
                    ? "Capitaine"
                    : team.isSubstitute
                      ? "Remplaçant"
                      : "Titulaire"}
                  {team.role && ` · ${team.role}`}
                </p>
                <Link
                  href={routes.me.team(team.id)}
                  className="underline underline-offset-4"
                >
                  {team.isCaptain ? "Gérer l'équipe" : "Voir l'équipe"}
                  <span className="sr-only"> {team.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>Tu ne fais partie d&apos;aucune équipe pour l&apos;instant.</p>
        )}
      </section>

      {/* A player belongs to one team at a time */}
      {!space.teams.length && (
        <>
          <CreateTeamForm />
          <TeamSearch onRequested={onChange} />
        </>
      )}

      <JoinRequests requests={space.requests} onChange={onChange} />

      {!!space.invitations.length && (
        <section
          aria-labelledby="invitations-heading"
          className="flex flex-col gap-3"
        >
          <h2 id="invitations-heading" className="title">
            Invitations à des tournois
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {space.invitations.map((invitation) => (
              <li key={invitation.id} className="oc-card gap-1">
                <h3 className="title break-words [overflow-wrap:anywhere]">
                  {invitation.tournament.name}
                </h3>
                <p className="text-ink-soft">
                  {invitation.team
                    ? `Invitation pour ${invitation.team.name}`
                    : "Invitation pour toi"}
                </p>
                <Link
                  href={routes.tournamentRegistration(
                    invitation.tournament.slug,
                  )}
                  className="underline underline-offset-4"
                >
                  S&apos;inscrire
                  <span className="sr-only">
                    {" "}
                    à {invitation.tournament.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        aria-labelledby="registrations-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="registrations-heading" className="title">
          Mes inscriptions
        </h2>
        {space.registrations.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {space.registrations.map((entry) => (
              <li key={entry.id} className="oc-card gap-1">
                <h3 className="title break-words [overflow-wrap:anywhere]">
                  <Link
                    href={routes.tournament(entry.tournament.slug)}
                    className="underline-offset-4 hover:underline"
                  >
                    {entry.tournament.name}
                  </Link>
                </h3>
                <p className="font-bold">
                  {registrationStatusText[entry.status]}
                </p>
                <p className="text-ink-soft">
                  {entry.team ? `Avec ${entry.team.name}` : "En solo"}
                </p>
                <Link
                  href={routes.tournamentRegistration(entry.tournament.slug)}
                  className="underline underline-offset-4"
                >
                  Gérer l&apos;inscription
                  <span className="sr-only"> à {entry.tournament.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Tu n&apos;es inscrit à aucun tournoi.{" "}
            <Link
              href={routes.tournaments}
              className="underline underline-offset-4"
            >
              Choisis un tournoi
            </Link>{" "}
            pour t&apos;y inscrire.
          </p>
        )}
      </section>
    </>
  );
}
