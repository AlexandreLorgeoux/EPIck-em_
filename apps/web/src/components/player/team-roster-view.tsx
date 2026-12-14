"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { ErrorMessage } from "@/components/messages";
import {
  buttonClass,
  controlClass,
  primaryButtonClass,
} from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import type { TeamRoster } from "@/lib/api/models";
import { routes } from "@/lib/routes";

const dayText = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const DURATIONS = [
  { days: 1, label: "1 jour" },
  { days: 7, label: "7 jours" },
  { days: 30, label: "30 jours" },
];

// A team as its members see it. The captain also manages it: starters and
// substitutes, requests, invitation links, who leads.
export function TeamRosterView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [team, setTeam] = useState<TeamRoster | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const found = await api.get<TeamRoster>(`/me/teams/${id}`, { signal });
        if (signal?.aborted) return;
        setTeam(found);
        setError("");
      } catch (caught) {
        if (signal?.aborted) return;
        setError(
          apiErrorMessage(
            caught,
            "Impossible de charger cette équipe. Réessaie dans un instant.",
          ),
        );
      }
    },
    [id],
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the call
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  // Runs a change; the API answers with the team as it now stands
  async function change(
    action: () => Promise<TeamRoster | void>,
    done: string,
  ) {
    try {
      const next = await action();
      if (next) setTeam(next);
      toast.success(done);
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  async function leave() {
    try {
      await api.post(`/me/teams/${id}/leave`);
      toast.success("Tu as quitté l'équipe.");
      router.push(routes.me.player);
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  if (error) {
    return (
      <Shell>
        <ErrorMessage>{error}</ErrorMessage>
        <Link href={routes.me.player} className="underline underline-offset-4">
          Retour à mon espace joueur
        </Link>
      </Shell>
    );
  }
  if (!team) {
    return (
      <Shell>
        <p role="status">Chargement de l&apos;équipe…</p>
      </Shell>
    );
  }

  return (
    <Shell title={team.tag ? `${team.name} [${team.tag}]` : team.name}>
      <p>
        {team.isCaptain
          ? "Tu es le capitaine : tu gères les membres et les invitations."
          : "Tu fais partie de cette équipe. Seul le capitaine la gère."}
      </p>

      <section
        aria-labelledby="members-heading"
        className="flex flex-col gap-3"
      >
        <h2 id="members-heading" className="title">
          Membres ({team.members.length})
        </h2>
        <ul className="flex flex-col gap-3">
          {team.members.map((member) => {
            const leader = member.id === team.captainPlayerId;
            return (
              <li key={member.id} className="oc-card gap-2">
                <p className="break-words font-bold [overflow-wrap:anywhere]">
                  {member.handle}
                </p>
                <p className="text-ink-soft">
                  {leader
                    ? "Capitaine"
                    : member.isSubstitute
                      ? "Remplaçant"
                      : "Titulaire"}
                  {leader && member.isSubstitute && " · Remplaçant"}
                  {member.role && ` · ${member.role}`}
                </p>
                {team.isCaptain && (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        change(
                          () =>
                            api.patch<TeamRoster>(
                              `/me/teams/${id}/members/${member.id}`,
                              { isSubstitute: !member.isSubstitute },
                            ),
                          member.isSubstitute
                            ? `${member.handle} est titulaire.`
                            : `${member.handle} est remplaçant.`,
                        )
                      }
                    >
                      {member.isSubstitute
                        ? `Passer ${member.handle} titulaire`
                        : `Passer ${member.handle} remplaçant`}
                    </button>
                    {!leader && (
                      <>
                        <ConfirmAction
                          label={`Nommer ${member.handle} capitaine`}
                          question={`Nommer ${member.handle} capitaine ?`}
                          confirmLabel="Nommer capitaine"
                          onConfirm={() =>
                            change(
                              () =>
                                api.post<TeamRoster>(
                                  `/me/teams/${id}/captain`,
                                  { playerId: member.id },
                                ),
                              `${member.handle} est le nouveau capitaine.`,
                            )
                          }
                        >
                          <p>
                            Tu ne pourras plus gérer l&apos;équipe : seul le
                            nouveau capitaine le pourra.
                          </p>
                        </ConfirmAction>
                        <ConfirmAction
                          label={`Retirer ${member.handle}`}
                          question={`Retirer ${member.handle} de l'équipe ?`}
                          confirmLabel="Retirer de l'équipe"
                          onConfirm={() =>
                            change(
                              () =>
                                api.delete<TeamRoster>(
                                  `/me/teams/${id}/members/${member.id}`,
                                ),
                              `${member.handle} ne fait plus partie de l'équipe.`,
                            )
                          }
                        >
                          <p>
                            Il garde sa place dans l&apos;historique des matchs
                            déjà joués.
                          </p>
                        </ConfirmAction>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {team.isCaptain && (
        <>
          <Requests team={team} onChange={change} />
          <Invites team={team} onChange={change} />
        </>
      )}

      <ConfirmAction
        label="Quitter l'équipe"
        question="Quitter cette équipe ?"
        confirmLabel="Quitter l'équipe"
        onConfirm={leave}
      >
        <p>
          {team.isCaptain
            ? "Tu es capitaine : passe d'abord le rôle à un autre membre, sauf si tu es le dernier."
            : "Tu pourras rejoindre une autre équipe. L'historique de tes matchs reste."}
        </p>
      </ConfirmAction>
    </Shell>
  );
}

type Change = (
  action: () => Promise<TeamRoster | void>,
  done: string,
) => Promise<void>;

function Requests({ team, onChange }: { team: TeamRoster; onChange: Change }) {
  return (
    <section aria-labelledby="requests-heading" className="flex flex-col gap-3">
      <h2 id="requests-heading" className="title">
        Demandes pour rejoindre ({team.requests.length})
      </h2>
      {team.requests.length ? (
        <ul className="flex flex-col gap-3">
          {team.requests.map((request) => (
            <li key={request.id} className="oc-card gap-2">
              <p className="break-words font-bold [overflow-wrap:anywhere]">
                {request.player.handle}
              </p>
              <div className="flex flex-wrap gap-3">
                {(["accepted", "refused"] as const).map((decision) => (
                  <button
                    key={decision}
                    type="button"
                    className={
                      decision === "accepted" ? primaryButtonClass : buttonClass
                    }
                    onClick={() =>
                      onChange(
                        () =>
                          api.patch<TeamRoster>(
                            `/me/teams/${team.id}/requests/${request.id}`,
                            { decision },
                          ),
                        decision === "accepted"
                          ? `${request.player.handle} a rejoint l'équipe.`
                          : `Demande de ${request.player.handle} refusée.`,
                      )
                    }
                  >
                    {decision === "accepted" ? "Accepter" : "Refuser"}
                    <span className="sr-only"> {request.player.handle}</span>
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>Aucune demande en attente.</p>
      )}
    </section>
  );
}

function Invites({ team, onChange }: { team: TeamRoster; onChange: Change }) {
  const toast = useToast();
  const durationId = useId();
  const [days, setDays] = useState(7);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Lien copié.");
    } catch {
      toast.info("Sélectionne le lien et copie-le avec ton clavier.");
    }
  }

  return (
    <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
      <h2 id="invites-heading" className="title">
        Liens d&apos;invitation
      </h2>
      <p>
        Envoie un lien aux joueurs que tu veux dans l&apos;équipe : ils
        l&apos;ouvrent et confirment. Un lien sert à plusieurs joueurs
        jusqu&apos;à son expiration, ou jusqu&apos;à ce que tu le révoques.
      </p>
      <div className="oc-card gap-4">
        <div className="oc-field">
          <label htmlFor={durationId} className="oc-field__label">
            Durée du lien
          </label>
          <select
            id={durationId}
            className={controlClass}
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            {DURATIONS.map((d) => (
              <option key={d.days} value={d.days}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className={`${primaryButtonClass} self-start`}
          onClick={() =>
            onChange(
              () =>
                api.post<TeamRoster>(`/me/teams/${team.id}/invites`, {
                  expiresInDays: days,
                }),
              "Lien d'invitation créé.",
            )
          }
        >
          Créer un lien d&apos;invitation
        </button>
      </div>
      {team.invites.length ? (
        <ul className="flex flex-col gap-3">
          {team.invites.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              url={`${window.location.origin}${routes.join(invite.token)}`}
              onCopy={copy}
              onRevoke={() =>
                onChange(
                  () =>
                    api.delete<TeamRoster>(
                      `/me/teams/${team.id}/invites/${invite.id}`,
                    ),
                  "Lien révoqué : il ne marche plus.",
                )
              }
            />
          ))}
        </ul>
      ) : (
        <p>Aucun lien ouvert pour l&apos;instant.</p>
      )}
    </section>
  );
}

function InviteRow({
  invite,
  url,
  onCopy,
  onRevoke,
}: {
  invite: TeamRoster["invites"][number];
  url: string;
  onCopy: (url: string) => void;
  onRevoke: () => void;
}) {
  const id = useId();
  return (
    <li className="oc-card gap-2">
      <div className="oc-field">
        <label htmlFor={id} className="oc-field__label">
          Lien valable jusqu&apos;au {dayText(invite.expiresAt)}
        </label>
        <input
          id={id}
          readOnly
          value={url}
          className={controlClass}
          onFocus={(event) => event.currentTarget.select()}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={buttonClass}
          onClick={() => onCopy(url)}
        >
          Copier le lien
          <span className="sr-only">
            {" "}
            valable jusqu&apos;au {dayText(invite.expiresAt)}
          </span>
        </button>
        <ConfirmAction
          label="Révoquer le lien"
          question="Révoquer ce lien ?"
          confirmLabel="Révoquer le lien"
          onConfirm={onRevoke}
        >
          <p>
            Il ne marchera plus pour personne. Les joueurs déjà dans
            l&apos;équipe y restent.
          </p>
        </ConfirmAction>
      </div>
    </li>
  );
}

function Shell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-12">
      <Link
        href={routes.me.player}
        className="underline underline-offset-4 self-start"
      >
        Mon espace joueur
      </Link>
      <h1 className="display break-words [overflow-wrap:anywhere]">
        {title ?? "Équipe"}
      </h1>
      {children}
    </div>
  );
}
