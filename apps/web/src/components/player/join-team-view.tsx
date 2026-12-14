"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorMessage } from "@/components/messages";
import { primaryButtonClass } from "@/components/styles";
import { apiErrorMessage } from "@/components/toast/api-error-message";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import type { InvitePreview } from "@/lib/api/models";
import { routes } from "@/lib/routes";

// What an invitation link opens: the team, and a button to confirm. Nobody
// joins by only opening the link.
export function JoinTeamView({ token }: { token: string }) {
  const router = useRouter();
  const toast = useToast();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get<InvitePreview>(`/team-invites/${encodeURIComponent(token)}`, {
        signal: controller.signal,
      })
      .then(setInvite)
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          apiErrorMessage(
            caught,
            "Impossible d'ouvrir cette invitation. Réessaie dans un instant.",
          ),
        );
      });
    return () => controller.abort();
  }, [token]);

  async function join() {
    setPending(true);
    try {
      await api.post(`/team-invites/${encodeURIComponent(token)}/accept`);
      toast.success(`Tu as rejoint ${invite?.team.name}.`);
      router.push(routes.me.team(invite?.team.id ?? ""));
    } catch (caught) {
      toast.apiError(caught);
      setPending(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8 px-4 py-12">
      <h1 className="display">Invitation dans une équipe</h1>
      {error ? (
        <>
          <ErrorMessage>{error}</ErrorMessage>
          <Link
            href={routes.me.player}
            className="underline underline-offset-4"
          >
            Aller à mon espace joueur
          </Link>
        </>
      ) : !invite ? (
        <p role="status">Chargement de l&apos;invitation…</p>
      ) : (
        <section aria-labelledby="invite-team" className="oc-card gap-3">
          <h2
            id="invite-team"
            className="title break-words [overflow-wrap:anywhere]"
          >
            {invite.team.name}
            {invite.team.tag && (
              <span className="text-ink-soft"> [{invite.team.tag}]</span>
            )}
          </h2>
          <p className="text-ink-soft">
            {invite.captain
              ? `Capitaine : ${invite.captain} · `
              : "Sans capitaine · "}
            {invite.members} membre{invite.members > 1 ? "s" : ""}
          </p>
          <p>
            Ce lien est valable jusqu&apos;au{" "}
            {new Date(invite.expiresAt).toLocaleDateString("fr-FR", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            . Si tu rejoins l&apos;équipe, tu en deviens membre.
          </p>
          <button
            type="button"
            disabled={pending}
            className={`${primaryButtonClass} self-start`}
            onClick={join}
          >
            {pending ? "Un instant…" : "Rejoindre l'équipe"}
          </button>
        </section>
      )}
    </div>
  );
}
