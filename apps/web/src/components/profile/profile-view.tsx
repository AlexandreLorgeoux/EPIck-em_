"use client";

import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { api } from "@/lib/api/client";
import type { User } from "@/lib/api/models";
import { useAuth } from "@/lib/auth/auth-provider";
import { useApiForm } from "@/lib/forms/use-api-form";

const nameLabels = { displayName: "Pseudo" };
const passwordLabels = {
  currentPassword: "Mot de passe actuel",
  newPassword: "Nouveau mot de passe",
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
