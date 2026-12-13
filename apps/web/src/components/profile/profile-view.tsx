"use client";

import { useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { buttonClass, primaryButtonClass } from "@/components/styles";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import type { User } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { useApiForm } from "@/lib/forms/use-api-form";
import { explainMessage } from "@/lib/forms/explain";

const nameLabels = { displayName: "Pseudo" };
const passwordLabels = {
  currentPassword: "Mot de passe actuel",
  newPassword: "Nouveau mot de passe",
};
const adminLabels = { password: "Mot de passe" };

type Profile = "spectator" | "player" | "admin";

const profileNames: Record<Profile, string> = {
  spectator: "Spectateur",
  player: "Joueur",
  admin: "Administrateur",
};

// The signed-in user's account: who they are, their name, their password
export function ProfileView() {
  const { user, loading } = useAuth();

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Mon profil</h1>
      {loading || !user ? (
        <p role="status">Chargement du profil…</p>
      ) : (
        <>
          <Identity user={user} />
          <Profiles user={user} />
          <NameForm user={user} />
          <PasswordForm />
        </>
      )}
    </div>
  );
}

function Identity({ user }: { user: User }) {
  return (
    <section aria-labelledby="identity" className="oc-card gap-2">
      <h2 id="identity" className="title">
        Mon compte
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-ink-soft">Pseudo</dt>
        <dd className="break-words [overflow-wrap:anywhere]">
          {user.displayName}
        </dd>
        <dt className="text-ink-soft">Adresse e-mail</dt>
        <dd className="break-words [overflow-wrap:anywhere]">{user.email}</dd>
      </dl>
    </section>
  );
}

// The three profiles of one account. The spectator profile is always
// available; the player profile comes with a linked player; the admin
// profile is enabled once, with the account password.
function Profiles({ user }: { user: User }) {
  const { refresh } = useAuth();
  const toast = useToast();
  const [pending, setPending] = useState<Profile | null>(null);

  async function switchTo(profile: Profile) {
    setPending(profile);
    try {
      await api.patch<User>("/auth/me/profile", { profile });
      await refresh();
      toast.success(`Tu es maintenant dans l'espace ${profileNames[profile]}.`);
    } catch (caught) {
      toast.error(
        isApiError(caught)
          ? explainMessage(caught.message)
          : "Le changement d'espace a échoué. Réessaie dans un instant.",
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <section
      id="profils"
      aria-labelledby="profiles-heading"
      className="flex flex-col gap-3"
    >
      <h2 id="profiles-heading" className="title">
        Mes profils
      </h2>
      <p className="body-sm text-ink-soft">
        Un seul compte porte les trois profils. Passer de l&apos;un à
        l&apos;autre ne désactive rien : tu retrouves chaque espace tel que tu
        l&apos;as laissé.
      </p>
      <ul className="flex flex-col gap-3">
        <ProfileRow
          name={profileNames.spectator}
          description="Pronostique les matchs, réponds aux questions Pick'em et suis les tournois en direct."
          active={user.role === "user"}
          enabled
          pending={pending === "spectator"}
          onSwitch={() => switchTo("spectator")}
        />
        <ProfileRow
          name={profileNames.player}
          description={
            user.playerProfile
              ? "Ton profil joueur : tes équipes, tes inscriptions et la déclaration de tes scores."
              : "Ton profil joueur s'active quand tu rejoins ou crées une équipe."
          }
          active={user.role === "player"}
          enabled={user.playerProfile}
          pending={pending === "player"}
          onSwitch={() => switchTo("player")}
        />
        {user.adminProfile ? (
          <ProfileRow
            name={profileNames.admin}
            description="Crée et gère tes propres tournois, importe des données et saisis les résultats."
            active={user.role === "admin"}
            enabled
            pending={pending === "admin"}
            onSwitch={() => switchTo("admin")}
          />
        ) : (
          <EnableAdmin />
        )}
      </ul>
    </section>
  );
}

function ProfileRow({
  name,
  description,
  active,
  enabled,
  pending,
  onSwitch,
}: {
  name: string;
  description: string;
  active: boolean;
  enabled: boolean;
  pending: boolean;
  onSwitch: () => void;
}) {
  return (
    <li className="oc-card gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="label">{name}</h3>
        {active && <span className="oc-badge oc-badge--win">Profil actif</span>}
        {!enabled && <span className="oc-badge">À activer</span>}
      </div>
      <p className="body-sm text-ink-soft">{description}</p>
      {enabled && !active && (
        <button
          type="button"
          className={`${buttonClass} self-start`}
          disabled={pending}
          onClick={onSwitch}
        >
          {pending ? "Changement…" : `Passer en ${name}`}
        </button>
      )}
    </li>
  );
}

function EnableAdmin() {
  const { refresh } = useAuth();
  const form = useApiForm(adminLabels);

  return (
    <li className="oc-card gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="label">{profileNames.admin}</h3>
        <span className="oc-badge">À activer</span>
      </div>
      <p className="body-sm text-ink-soft">
        Crée et gère tes propres tournois. L&apos;activation demande une fois
        ton mot de passe ; tu pourras revenir au profil spectateur ensuite.
      </p>
      <form
        id={form.id}
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.onSubmit(async (values) => {
          await api.patch<User>("/auth/me/profile", {
            profile: "admin",
            password: values.password,
          });
          await refresh();
          return "Ton profil administrateur est activé.";
        })}
      >
        <FormField
          label={adminLabels.password}
          hint="Le mot de passe de ton compte."
          error={form.fieldErrors.password}
        >
          {(props) => (
            <input
              {...props}
              name="password"
              type="password"
              autoComplete="current-password"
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
          {form.pending ? "Activation…" : "Activer le profil administrateur"}
        </button>
      </form>
    </li>
  );
}

function NameForm({ user }: { user: User }) {
  const { refresh } = useAuth();
  const form = useApiForm(nameLabels);

  return (
    <section aria-labelledby="name-heading" className="flex flex-col gap-3">
      <h2 id="name-heading" className="title">
        Changer de pseudo
      </h2>
      <form
        id={form.id}
        noValidate
        className="oc-card gap-4"
        onSubmit={form.onSubmit(async (values) => {
          await api.patch<User>("/auth/me", {
            displayName: values.displayName,
          });
          // A new session carries the new name to the sidebar
          await refresh();
          return "Ton pseudo est modifié.";
        })}
      >
        <FormField
          label={nameLabels.displayName}
          hint="Le nom affiché dans les classements, de 2 à 32 caractères."
          error={form.fieldErrors.displayName}
        >
          {(props) => (
            <input
              {...props}
              name="displayName"
              autoComplete="nickname"
              required
              defaultValue={user.displayName}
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
          {form.pending ? "Enregistrement…" : "Enregistrer le pseudo"}
        </button>
      </form>
    </section>
  );
}

function PasswordForm() {
  const form = useApiForm(passwordLabels);

  return (
    <section aria-labelledby="password-heading" className="flex flex-col gap-3">
      <h2 id="password-heading" className="title">
        Changer de mot de passe
      </h2>
      <form
        id={form.id}
        noValidate
        className="oc-card gap-4"
        onSubmit={(event) => {
          const element = event.currentTarget;
          return form.onSubmit(async (values) => {
            await api.put("/auth/me/password", {
              currentPassword: values.currentPassword,
              newPassword: values.newPassword,
            });
            // Passwords never stay on screen once saved
            element.reset();
            return "Ton mot de passe est modifié. Tes autres appareils sont déconnectés.";
          })(event);
        }}
      >
        <FormField
          label={passwordLabels.currentPassword}
          error={form.fieldErrors.currentPassword}
        >
          {(props) => (
            <input
              {...props}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
              className={controlClass}
            />
          )}
        </FormField>
        <FormField
          label={passwordLabels.newPassword}
          hint="Au moins 8 caractères. Une phrase facile à retenir marche très bien."
          error={form.fieldErrors.newPassword}
        >
          {(props) => (
            <input
              {...props}
              name="newPassword"
              type="password"
              autoComplete="new-password"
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
          {form.pending ? "Enregistrement…" : "Changer le mot de passe"}
        </button>
      </form>
    </section>
  );
}
