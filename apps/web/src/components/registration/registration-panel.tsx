"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type {
  MyRegistration,
  RegistrationSummary,
  Tournament,
} from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { explainFieldError } from "@/lib/forms/explain";
import {
  closedText,
  registrationStatusText,
  rosterProblem,
  rosterRule,
} from "@/lib/registration";
import { routes } from "@/lib/routes";

type Entry = { id: string; status: keyof typeof registrationStatusText };

// What the status means for the team, said once registered
const doneText = {
  registered: "L'inscription est confirmée.",
  waitlisted: "Le tournoi est complet : elle est sur liste d'attente.",
  pending: "Demande envoyée : l'organisateur doit la valider.",
} as const;

// The Inscription tab: the rules, then what the signed-in player can do
export function RegistrationPanel({
  slug,
  inviteToken,
}: {
  slug: string;
  // From the invitation link, for an invite-only tournament
  inviteToken?: string;
}) {
  const { user, loading } = useAuth();
  const toast = useToast();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [rules, setRules] = useState<RegistrationSummary | null>(null);
  const [mine, setMine] = useState<MyRegistration | null>(null);
  const [error, setError] = useState("");
  // A roster that does not fit is said next to the team, by team
  const [teamError, setTeamError] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const t = await api.get<Tournament>(
        `/tournaments/${encodeURIComponent(slug)}`,
      );
      setTournament(t);
      setRules(
        await api.get<RegistrationSummary>(`/tournaments/${t.id}/registration`),
      );
      setMine(
        user
          ? await api.get<MyRegistration>(
              `/tournaments/${t.id}/registration/me`,
            )
          : null,
      );
      setError("");
    } catch (caught) {
      setError(
        apiErrorMessage(
          caught,
          "Impossible de charger les inscriptions. Réessaie dans un instant.",
        ),
      );
    }
  }, [slug, user]);

  useEffect(() => {
    if (loading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the calls
    load();
  }, [load, loading]);

  async function register(teamId?: string) {
    if (!tournament) return;
    setTeamError({});
    try {
      const entry = await api.post<Entry>(
        `/tournaments/${tournament.id}/registrations`,
        {
          ...(teamId ? { teamId } : {}),
          ...(inviteToken ? { inviteToken } : {}),
        },
      );
      toast.success(
        `${teamId ? "Ton équipe est inscrite." : "Tu es inscrit."} ${doneText[entry.status as keyof typeof doneText] ?? ""}`.trim(),
      );
      await load();
    } catch (caught) {
      const onTeam = isApiError(caught)
        ? caught.fieldError("teamId")
        : undefined;
      if (teamId && onTeam) {
        setTeamError({
          [teamId]: explainFieldError("teamId", onTeam, {
            labels: { teamId: "Équipe" },
          }),
        });
      } else toast.apiError(caught);
    }
  }

  async function withdraw(entry: Entry) {
    if (!tournament) return;
    try {
      await api.delete(
        `/tournaments/${tournament.id}/registrations/${entry.id}`,
      );
      toast.success("L'inscription est retirée.");
      await load();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!tournament || !rules || loading) {
    return <p role="status">Chargement des inscriptions…</p>;
  }

  const invited = !!inviteToken;
  // An imported tournament is only followed: its entrants come from its source
  if (tournament.readOnly) {
    return (
      <section aria-labelledby="rules-heading" className="flex flex-col gap-3">
        <h2 id="rules-heading" className="title">
          Inscription
        </h2>
        <p>
          Ce tournoi a été importé
          {tournament.source ? ` de ${tournament.source.label}` : ""} : on ne
          s&apos;y inscrit pas ici, ses participants viennent de la source. Tu
          peux le suivre et pronostiquer sur ses matchs.
        </p>
      </section>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="rules-heading" className="flex flex-col gap-3">
        <h2 id="rules-heading" className="title">
          Inscription
        </h2>
        <RulesList rules={rules} />
        <p>
          {rules.open ? (
            <strong>Les inscriptions sont ouvertes.</strong>
          ) : (
            <strong>{closedText[rules.closedReason ?? "started"]}</strong>
          )}
        </p>
      </section>

      {rules.open && rules.visibility === "invite_only" && !invited && (
        <p>
          Ce tournoi est sur invitation : seules les équipes et les joueurs
          invités par l&apos;organisateur peuvent s&apos;inscrire.
        </p>
      )}

      {!user ? (
        <p>
          <Link
            href={loginPath(routes.tournamentRegistration(slug))}
            className="underline underline-offset-4"
          >
            Connecte-toi
          </Link>{" "}
          pour inscrire ton équipe ou t&apos;inscrire.
        </p>
      ) : !mine?.player ? (
        <p>
          Il te faut un profil de joueur pour t&apos;inscrire.{" "}
          <Link
            href={routes.me.player}
            className="underline underline-offset-4"
          >
            Crée-le dans ton espace joueur
          </Link>
          .
        </p>
      ) : mine.solo ? (
        <Solo
          mine={mine}
          open={rules.open}
          onRegister={() => register()}
          onWithdraw={withdraw}
        />
      ) : (
        <Teams
          mine={mine}
          rules={rules}
          teamError={teamError}
          onRegister={register}
          onWithdraw={withdraw}
        />
      )}
    </div>
  );
}

function RulesList({ rules }: { rules: RegistrationSummary }) {
  return (
    <ul className="flex flex-col gap-1">
      <li>
        {rules.capacity === null
          ? `${rules.registered} inscrit${rules.registered > 1 ? "s" : ""}, nombre de places illimité.`
          : `${rules.registered} place${rules.registered > 1 ? "s" : ""} prise${rules.registered > 1 ? "s" : ""} sur ${rules.capacity}.`}
        {rules.waitlisted > 0 && ` ${rules.waitlisted} sur liste d'attente.`}
      </li>
      <li>
        {rules.registrationMode === "approval"
          ? "L'organisateur valide chaque inscription."
          : "Inscription directe, sans validation."}
        {rules.visibility === "invite_only" && " Sur invitation."}
      </li>
      {rules.participantKind === "team" ? (
        <li>Équipes : {rosterRule(rules)}.</li>
      ) : (
        <li>Tournoi en solo : chaque joueur s&apos;inscrit seul.</li>
      )}
    </ul>
  );
}

function Solo({
  mine,
  open,
  onRegister,
  onWithdraw,
}: {
  mine: MyRegistration;
  open: boolean;
  onRegister: () => void;
  onWithdraw: (entry: Entry) => void;
}) {
  const entry = mine.solo?.registration;
  return (
    <section aria-labelledby="mine-heading" className="flex flex-col gap-3">
      <h2 id="mine-heading" className="title">
        Mon inscription
      </h2>
      <div className="oc-card gap-2">
        <p className="font-bold break-words [overflow-wrap:anywhere]">
          {mine.player?.handle}
        </p>
        <Standing entry={entry} />
        <Actions
          entry={entry}
          open={open}
          registerLabel="S'inscrire"
          withdrawLabel="Retirer mon inscription"
          who="Tu"
          onRegister={onRegister}
          onWithdraw={onWithdraw}
        />
      </div>
    </section>
  );
}

function Teams({
  mine,
  rules,
  teamError,
  onRegister,
  onWithdraw,
}: {
  mine: MyRegistration;
  rules: RegistrationSummary;
  teamError: Record<string, string>;
  onRegister: (teamId: string) => void;
  onWithdraw: (entry: Entry) => void;
}) {
  if (!mine.teams.length) {
    return (
      <p>
        Seul le capitaine inscrit son équipe, et tu n&apos;es capitaine
        d&apos;aucune équipe.{" "}
        <Link href={routes.me.player} className="underline underline-offset-4">
          Crée ou rejoins une équipe dans ton espace joueur
        </Link>
        .
      </p>
    );
  }
  return (
    <section aria-labelledby="mine-heading" className="flex flex-col gap-3">
      <h2 id="mine-heading" className="title">
        Mon équipe
      </h2>
      <ul className="flex flex-col gap-4">
        {mine.teams.map((team) => {
          const problem = rosterProblem(team, rules);
          return (
            <li key={team.id} className="oc-card gap-2">
              <h3 className="title break-words [overflow-wrap:anywhere]">
                {team.name}
                {team.tag && (
                  <span className="text-ink-soft"> [{team.tag}]</span>
                )}
              </h3>
              <p className="text-ink-soft">
                {team.starters} titulaire{team.starters > 1 ? "s" : ""},{" "}
                {team.substitutes} remplaçant{team.substitutes > 1 ? "s" : ""}
                {team.invited && " · Invitée par l'organisateur"}
              </p>
              <Standing entry={team.registration} />
              {!team.registration && problem && (
                <ErrorMessage announce={false}>{problem}</ErrorMessage>
              )}
              {teamError[team.id] && (
                <ErrorMessage>{teamError[team.id]}</ErrorMessage>
              )}
              <Actions
                entry={team.registration}
                open={rules.open}
                disabledReason={problem}
                registerLabel={`Inscrire ${team.name}`}
                withdrawLabel={`Retirer ${team.name}`}
                who="L'équipe"
                onRegister={() => onRegister(team.id)}
                onWithdraw={onWithdraw}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Said in words, as a status: no information by color alone
function Standing({ entry }: { entry?: Entry }) {
  return (
    <p>
      {entry ? (
        <>
          Statut : <strong>{registrationStatusText[entry.status]}</strong>
        </>
      ) : (
        "Pas encore inscrit."
      )}
    </p>
  );
}

function Actions({
  entry,
  open,
  disabledReason,
  registerLabel,
  withdrawLabel,
  who,
  onRegister,
  onWithdraw,
}: {
  entry?: Entry;
  open: boolean;
  disabledReason?: string | null;
  registerLabel: string;
  withdrawLabel: string;
  who: string;
  onRegister: () => void;
  onWithdraw: (entry: Entry) => void;
}) {
  const active =
    entry && !["withdrawn", "refused", "disqualified"].includes(entry.status);
  if (!open) return null;
  if (active) {
    return (
      <ConfirmAction
        label={withdrawLabel}
        question={`${withdrawLabel} ?`}
        confirmLabel="Retirer l'inscription"
        onConfirm={() => onWithdraw(entry)}
      >
        <p>
          {who} perd sa place
          {entry.status === "registered" || entry.status === "checked_in"
            ? " : la première équipe en liste d'attente la prend"
            : ""}
          . {who} pourra se réinscrire, en fin de liste d&apos;attente si le
          tournoi est complet.
        </p>
      </ConfirmAction>
    );
  }
  if (entry && entry.status !== "withdrawn") return null;
  return (
    <button
      type="button"
      className={`${primaryButtonClass} self-start`}
      disabled={!!disabledReason}
      onClick={onRegister}
    >
      {registerLabel}
    </button>
  );
}
