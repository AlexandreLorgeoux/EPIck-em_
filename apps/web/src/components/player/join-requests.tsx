"use client";

import { buttonClass } from "@/components/styles";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import type { JoinRequestStatus, PlayerSpace } from "@/lib/api/models";

// The answer is always said in words: no information by color alone
const statusText: Record<JoinRequestStatus, string> = {
  pending: "En attente de la réponse du capitaine",
  accepted: "Acceptée : tu fais partie de l'équipe",
  refused: "Refusée par le capitaine",
};

// The player's requests to join a team, with the captain's answer
export function JoinRequests({
  requests,
  onChange,
}: {
  requests: PlayerSpace["requests"];
  onChange: () => void;
}) {
  const toast = useToast();

  async function cancel(request: PlayerSpace["requests"][number]) {
    try {
      await api.delete(`/me/join-requests/${request.id}`);
      toast.success(`Demande à ${request.team.name} annulée.`);
      onChange();
    } catch (caught) {
      toast.apiError(caught);
    }
  }

  return (
    <section aria-labelledby="requests-heading" className="flex flex-col gap-3">
      <h2 id="requests-heading" className="title">
        Mes demandes
      </h2>
      {requests.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {requests.map((request) => (
            <li key={request.id} className="oc-card gap-1">
              <h3 className="title break-words [overflow-wrap:anywhere]">
                {request.team.name}
              </h3>
              <p className="font-bold">{statusText[request.status]}</p>
              {request.status === "pending" && (
                <button
                  type="button"
                  className={`${buttonClass} self-start`}
                  onClick={() => cancel(request)}
                >
                  Annuler la demande
                  <span className="sr-only"> à {request.team.name}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>Tu n&apos;as envoyé aucune demande à une équipe.</p>
      )}
    </section>
  );
}
