"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FormField, controlClass } from "@/components/form-field";
import { ErrorMessage, FieldError } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { isApiError } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth/auth-provider";
import { loginPath } from "@/lib/auth/return-path";
import { useNextParam } from "@/lib/auth/use-next-param";
import { useApiForm } from "@/lib/forms/use-api-form";

const labels = {
  displayName: "Pseudo",
  email: "Adresse e-mail",
  password: "Mot de passe",
};

// Read here rather than with useSearchParams, which would keep the whole
// form out of the server-rendered HTML until JavaScript has loaded
const returnPath = () =>
  new URLSearchParams(window.location.search).get("next");

export function RegisterForm() {
  const { register } = useAuth();
  const form = useApiForm(labels);
  // The API refuses an email already in use: that one gets a way out, a
  // link to sign in with it
  const [emailTaken, setEmailTaken] = useState(false);
  const signInHref = loginPath(useNextParam());
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (emailTaken) emailRef.current?.focus();
  }, [emailTaken]);

  const fieldError = (name: keyof typeof labels) => form.fieldErrors[name];

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="display">Créer un compte</h1>
        <p className="body-lg text-ink-soft">
          Pronostique les matchs et grimpe au classement. Gratuit, sans mise :
          seulement des points.
        </p>
      </div>

      <form
        id={form.id}
        noValidate
        className="oc-card gap-4"
        onSubmit={form.onSubmit(async (values) => {
          setEmailTaken(false);
          try {
            await register(
              {
                displayName: values.displayName,
                email: values.email,
                password: values.password,
              },
              returnPath(),
            );
            return "Bienvenue ! Ton compte est créé.";
          } catch (caught) {
            if (isApiError(caught) && caught.status === 409) {
              setEmailTaken(true);
              return;
            }
            throw caught;
          }
        })}
      >
        <FormField
          label={labels.displayName}
          hint="Le nom affiché dans les classements, de 2 à 32 caractères."
          error={fieldError("displayName")}
        >
          {(props) => (
            <input
              {...props}
              name="displayName"
              autoComplete="nickname"
              required
              className={controlClass}
            />
          )}
        </FormField>

        <div className="oc-field">
          <label htmlFor={`${form.id}-email`} className="oc-field__label">
            {labels.email}
          </label>
          <input
            ref={emailRef}
            id={`${form.id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            aria-invalid={fieldError("email") || emailTaken ? true : undefined}
            aria-describedby={
              fieldError("email") || emailTaken
                ? `${form.id}-email-error`
                : undefined
            }
            onChange={() => setEmailTaken(false)}
            className={controlClass}
          />
          {emailTaken ? (
            <FieldError id={`${form.id}-email-error`}>
              Un compte utilise déjà cette adresse.{" "}
              <Link href={signInHref} className="underline underline-offset-4">
                Connecte-toi avec cette adresse
              </Link>{" "}
              ou saisis-en une autre.
            </FieldError>
          ) : (
            fieldError("email") && (
              <FieldError id={`${form.id}-email-error`}>
                {fieldError("email")}
              </FieldError>
            )
          )}
        </div>

        <FormField
          label={labels.password}
          hint="Au moins 8 caractères. Une phrase facile à retenir marche très bien."
          error={fieldError("password")}
        >
          {(props) => (
            <input
              {...props}
              name="password"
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
          className={primaryButtonClass}
        >
          {form.pending ? "Création du compte…" : "Créer mon compte"}
        </button>
      </form>

      <p>
        Déjà un compte ?{" "}
        <Link href={signInHref} className="underline underline-offset-4">
          Se connecter
        </Link>
      </p>
    </div>
  );
}
