"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { formatDate } from "@/components/tournament-status";
import { api } from "@/lib/api/client";
import type {
  AdminRegistration,
  Player,
  RegistrationSummary,
  Team,
  TournamentInvite,
} from "@/lib/api/models";
import { useApiForm } from "@/lib/forms/use-api-form";
import { registrationStatusText } from "@/lib/registration";
import { routes } from "@/lib/routes";

const labels = {
  capacity: "Nombre de places",
  visibility: "Accès",
  registrationMode: "Validation",
  teamMinStarters: "Titulaires au minimum",
  teamMaxStarters: "Titulaires au maximum",
  teamMaxSubstitutes: "Remplaçants au maximum",
};

const inviteState = {
  open: "Ouverte",
  used: "Utilisée",
  revoked: "Révoquée",
} as const;

// Registration of one tournament, for the admin: the places and who may
// enter, the entries to answer, and the invitations
export function RegistrationAdmin({
  tournamentId,
  slug,
  // The settings and invitations can change until the tournament starts
  editable,
}: {
  tournamentId: string;
  slug: string;
  editable: boolean;
}) {
  const [rules, setRules] = useState<RegistrationSummary | null>(null);
  const [entries, setEntries] = useState<AdminRegistration[]>([]);
  const [invites, setInvites] = useState<TournamentInvite[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [summary, list, made] = await Promise.all([
        api.get<RegistrationSummary>(
          `/tournaments/${tournamentId}/registration`,
        ),
        api.get<AdminRegistration[]>(
          `/tournaments/${tournamentId}/registrations`,
        ),
        api.get<TournamentInvite[]>(`/tournaments/${tournamentId}/invites`),
      ]);
      setRules(summary);
      setEntries(list);
      setInvites(made);
      setError("");
    } catch (caught) {
      setError(
        apiErrorMessage(
          caught,
          "Impossible de charger les inscriptions. Réessaie dans un instant.",
        ),
      );
    }
  }, [tournamentId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the calls
    load();
  }, [load]);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!rules) return <p role="status">Chargement des inscriptions…</p>;

  return (
    <section
      aria-labelledby="registration-heading"
      className="flex flex-col gap-6"
    >
      <h2 id="registration-heading" className="title">
        Inscriptions
      </h2>
      <p>
        {rules.registered} inscrit{rules.registered > 1 ? "s" : ""}
        {rules.capacity !== null &&
          ` sur ${rules.capacity} place${rules.capacity > 1 ? "s" : ""}`}
        , {rules.waitlisted} sur liste d&apos;attente, {rules.pending} à
        valider.
        {!rules.open && " Les inscriptions sont fermées."}
      </p>
      {editable && (
        <Settings rules={rules} tournamentId={tournamentId} onSaved={load} />
      )}
      <Entries
        entries={entries}
        tournamentId={tournamentId}
        canAnswer={rules.open}
        onChanged={load}
      />
      {editable && (
        <Invites
          rules={rules}
          invites={invites}
          tournamentId={tournamentId}
          slug={slug}
          onChanged={load}
        />
      )}
    </section>
  );
}

function Settings({
  rules,
  tournamentId,
  onSaved,
}: {
  rules: RegistrationSummary;
  tournamentId: string;
  onSaved: () => Promise<void>;
}) {
  const form = useApiForm(labels);
  const team = rules.participantKind === "team";
  return (
    <form
      id={form.id}
      noValidate
      className="oc-card gap-4"
      onSubmit={form.onSubmit(async (values) => {
        const whole = (value: string) =>
          value.trim() ? Number(value) : undefined;
        await api.put(`/tournaments/${tournamentId}/registration`, {
          capacity: values.capacity.trim() ? Number(values.capacity) : null,
          visibility: values.visibility,
          registrationMode: values.registrationMode,
          ...(team
            ? {
                teamMinStarters: whole(values.teamMinStarters),
                teamMaxStarters: whole(values.teamMaxStarters),
                teamMaxSubstitutes: whole(values.teamMaxSubstitutes),
              }
            : {}),
        });
        await onSaved();
        return "Les réglages d'inscription sont enregistrés.";
      })}
    >
      <h3 className="heading">Réglages</h3>
      <FormField
        label={labels.capacity}
        hint="Laisse vide pour ne pas limiter. Au-delà, les équipes vont sur liste d'attente."
        error={form.fieldErrors.capacity}
      >
        {(props) => (
          <input
            {...props}
            name="capacity"
            type="number"
            inputMode="numeric"
            min={1}
            defaultValue={rules.capacity ?? ""}
            className={controlClass}
          />
        )}
      </FormField>
      <FormField label={labels.visibility} error={form.fieldErrors.visibility}>
        {(props) => (
          <select
            {...props}
            name="visibility"
            defaultValue={rules.visibility}
            className={controlClass}
          >
            <option value="public">
              Public : tout le monde peut s&apos;inscrire
            </option>
            <option value="invite_only">Sur invitation seulement</option>
          </select>
        )}
      </FormField>
      <FormField
        label={labels.registrationMode}
        error={form.fieldErrors.registrationMode}
      >
        {(props) => (
          <select
            {...props}
            name="registrationMode"
            defaultValue={rules.registrationMode}
            className={controlClass}
          >
            <option value="open">Directe : sans validation</option>
            <option value="approval">Je valide chaque inscription</option>
          </select>
        )}
      </FormField>
      {team &&
        (
          ["teamMinStarters", "teamMaxStarters", "teamMaxSubstitutes"] as const
        ).map((name) => (
          <FormField
            key={name}
            label={labels[name]}
            error={form.fieldErrors[name]}
          >
            {(props) => (
              <input
                {...props}
                name={name}
                type="number"
                inputMode="numeric"
                min={name === "teamMaxSubstitutes" ? 0 : 1}
                defaultValue={rules[name]}
                className={controlClass}
              />
            )}
          </FormField>
        ))}
      {form.formError && (
        <ErrorMessage announce={false}>{form.formError}</ErrorMessage>
      )}
      <button
        type="submit"
        disabled={form.pending}
        className={`${primaryButtonClass} self-start`}
      >
        {form.pending ? "Enregistrement…" : "Enregistrer les réglages"}
      </button>
    </form>
  );
}

function Entries({
  entries,
  tournamentId,
  canAnswer,
  onChanged,
}: {
  entries: AdminRegistration[];
  tournamentId: string;
  canAnswer: boolean;
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();

  async function answer(
    entry: AdminRegistration,
    decision: "accepted" | "refused",
  ) {
    const name = entry.team?.name ?? entry.player?.handle ?? "";
    try {
      await api.patch(
        `/tournaments/${tournamentId}/registrations/${entry.id}`,
        {
          decision,
        },
      );
      toast.success(
        decision === "accepted"
          ? `${name} est acceptée.`
          : `${name} est refusée.`,
      );
      await onChanged();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="heading">Inscrits et demandes ({entries.length})</h3>
      {entries.length ? (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => {
            const name = entry.team?.name ?? entry.player?.handle ?? "";
            return (
              <li key={entry.id} className="oc-card gap-2">
                <p className="font-bold break-words [overflow-wrap:anywhere]">
                  {name}
                  {entry.team?.tag && (
                    <span className="text-ink-soft"> [{entry.team.tag}]</span>
                  )}
                </p>
                <p className="text-ink-soft">
                  {registrationStatusText[entry.status]} · demandée le{" "}
                  {formatDate(entry.createdAt)}
                  {entry.team &&
                    ` · ${entry.team.members} membre${entry.team.members > 1 ? "s" : ""}`}
                </p>
                {entry.status === "pending" && canAnswer && (
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      className={primaryButtonClass}
                      onClick={() => answer(entry, "accepted")}
                    >
                      Accepter {name}
                    </button>
                    <ConfirmAction
                      label={`Refuser ${name}`}
                      question={`Refuser ${name} ?`}
                      confirmLabel="Refuser l'inscription"
                      onConfirm={() => answer(entry, "refused")}
                    >
                      <p>
                        Elle ne pourra plus s&apos;inscrire à ce tournoi. Ta
                        réponse est gardée dans le journal d&apos;audit.
                      </p>
                    </ConfirmAction>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Aucune inscription pour l&apos;instant.</p>
      )}
    </div>
  );
}

function Invites({
  rules,
  invites,
  tournamentId,
  slug,
  onChanged,
}: {
  rules: RegistrationSummary;
  invites: TournamentInvite[];
  tournamentId: string;
  slug: string;
  onChanged: () => Promise<void>;
}) {
  const toast = useToast();
  const pickId = useId();
  const [options, setOptions] = useState<{ id: string; name: string }[]>([]);
  const team = rules.participantKind === "team";

  useEffect(() => {
    if (rules.visibility !== "invite_only") return;
    api
      .get<(Team | Player)[]>(team ? "/teams" : "/players")
      .then((list) =>
        setOptions(
          list.map((item) => ({
            id: item.id,
            name: "name" in item ? item.name : item.handle,
          })),
        ),
      )
      .catch(() => setOptions([]));
  }, [rules.visibility, team]);

  async function invite(
    body: { teamId?: string; playerId?: string },
    done: string,
  ) {
    try {
      await api.post(`/tournaments/${tournamentId}/invites`, body);
      toast.success(done);
      await onChanged();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  async function revoke(invite: TournamentInvite) {
    try {
      await api.delete(`/tournaments/${tournamentId}/invites/${invite.id}`);
      toast.success("Invitation révoquée.");
      await onChanged();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Lien copié.");
    } catch {
      toast.info("Sélectionne le lien et copie-le avec ton clavier.");
    }
  }

  if (rules.visibility !== "invite_only") {
    return (
      <p className="text-ink-soft">
        Les invitations servent aux tournois sur invitation : choisis « Sur
        invitation seulement » dans les réglages pour les utiliser.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="heading">Invitations</h3>
      <div className="oc-card gap-4">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const id = String(
              new FormData(event.currentTarget).get("pick") ?? "",
            );
            if (id) {
              invite(
                team ? { teamId: id } : { playerId: id },
                team ? "Équipe invitée." : "Joueur invité.",
              );
            }
          }}
        >
          <div className="oc-field">
            <label htmlFor={pickId} className="oc-field__label">
              {team ? "Inviter une équipe" : "Inviter un joueur"}
            </label>
            <select
              id={pickId}
              name="pick"
              className={controlClass}
              defaultValue=""
            >
              <option value="" disabled>
                Choisir dans la liste
              </option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className={`${buttonClass} self-start`}>
            Inviter
          </button>
        </form>
        <button
          type="button"
          className={`${buttonClass} self-start`}
          onClick={() => invite({}, "Lien d'invitation créé.")}
        >
          Créer un lien d&apos;invitation à usage unique
        </button>
      </div>
      {invites.length ? (
        <ul className="flex flex-col gap-3">
          {invites.map((item) => (
            <InviteRow
              key={item.id}
              invite={item}
              url={`${window.location.origin}${routes.tournamentRegistration(slug)}?invitation=${encodeURIComponent(item.token)}`}
              onCopy={copy}
              onRevoke={revoke}
            />
          ))}
        </ul>
      ) : (
        <p>Aucune invitation pour l&apos;instant.</p>
      )}
    </div>
  );
}

function InviteRow({
  invite,
  url,
  onCopy,
  onRevoke,
}: {
  invite: TournamentInvite;
  url: string;
  onCopy: (url: string) => void;
  onRevoke: (invite: TournamentInvite) => Promise<void>;
}) {
  const id = useId();
  const who = invite.team?.name ?? invite.player?.handle;
  return (
    <li className="oc-card gap-2">
      <p className="font-bold break-words [overflow-wrap:anywhere]">
        {who ? `Pour ${who}` : "Lien pour n'importe quel participant"}
      </p>
      <p className="text-ink-soft">{inviteState[invite.state]}</p>
      {invite.state === "open" && (
        <>
          <div className="oc-field">
            <label htmlFor={id} className="oc-field__label">
              Lien d&apos;invitation{who ? ` pour ${who}` : ""}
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
              <span className="sr-only">{who ? ` pour ${who}` : ""}</span>
            </button>
            <ConfirmAction
              label={`Révoquer l'invitation${who ? ` de ${who}` : ""}`}
              question="Révoquer cette invitation ?"
              confirmLabel="Révoquer"
              onConfirm={() => onRevoke(invite)}
            >
              <p>Le lien ne marchera plus pour personne.</p>
            </ConfirmAction>
          </div>
        </>
      )}
    </li>
  );
}
