"use client";

import { useId, useRef, useState } from "react";
import { ConfirmAction } from "@/components/confirm-action";
import { ErrorMessage, FieldError } from "@/components/messages";
import {
  buttonClass,
  controlClass,
  primaryButtonClass,
} from "@/components/styles";
import { useToast } from "@/components/toast/toast-provider";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import {
  MAX_IMPORT_CHARACTERS,
  importFormat,
  readText,
  whereText,
} from "@/lib/import";
import {
  explainResultIssue,
  resultSummaryText,
  scoreText,
  type ResultPlan,
  type ResultSummary,
} from "@/lib/import-results";

// Changes listed in the preview: a long file shows its first lines, the
// counts above say all of it
const SHOWN = 50;

const CSV_EXAMPLE = `round,match,score1,score2,winner,reason
1,1,2,0,,
1,2,1,2,2,
2,1,3,2,1,`;

const JSON_EXAMPLE = `{
  "results": [
    {
      "round": 1, "match": 1, "scores": [2, 0],
      "rounds": [
        { "scores": [2, 0],
          "stats": [{ "stat": "Kills", "slot": 1, "value": 12 }] }
      ]
    }
  ]
}`;

// Match results from a CSV or JSON file (ticket #117). Each line is entered
// the way a manual result is, so the bracket, the predictions and the
// standings follow; the file is shown first as the changes it makes, and
// one problem anywhere keeps all of it out.
export function ResultsImport({
  tournamentId,
  canImport,
  onImported,
}: {
  tournamentId: string;
  // Only the owner of the tournament imports into it; null while unknown
  canImport: boolean | null;
  onImported: () => Promise<void>;
}) {
  const toast = useToast();
  const fileId = useId();
  const [file, setFile] = useState<{ name: string; content: string } | null>(
    null,
  );
  const [fileError, setFileError] = useState("");
  const [plan, setPlan] = useState<ResultPlan | null>(null);
  const [pending, setPending] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (canImport === null) return null;
  if (!canImport) {
    return (
      <section
        aria-labelledby="results-import-heading"
        className="flex flex-col gap-2"
      >
        <h2 id="results-import-heading" className="title">
          Importer des résultats
        </h2>
        <p>
          Seul l&apos;organisateur qui a créé ce tournoi peut y importer des
          résultats.
        </p>
      </section>
    );
  }

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    setPlan(null);
    setFile(null);
    setFileError("");
    if (!chosen) return;
    const content = await readText(chosen);
    if (content.length > MAX_IMPORT_CHARACTERS) {
      setFileError(
        `Ce fichier est trop gros : ${MAX_IMPORT_CHARACTERS.toLocaleString("fr-FR")} caractères au plus (environ 2 000 lignes). Découpe-le en plusieurs fichiers.`,
      );
      return;
    }
    setFile({ name: chosen.name, content });
  }

  function reset() {
    setFile(null);
    setPlan(null);
    setFileError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function check() {
    if (!file) return;
    setPending(true);
    try {
      setPlan(
        await api.post<ResultPlan>(
          `/tournaments/${tournamentId}/import/results/preview`,
          { format: importFormat(file.name), content: file.content },
        ),
      );
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch (caught) {
      toast.apiError(caught);
    } finally {
      setPending(false);
    }
  }

  async function confirm() {
    if (!file) return;
    setPending(true);
    try {
      const done = await api.post<ResultSummary>(
        `/tournaments/${tournamentId}/import/results`,
        { format: importFormat(file.name), content: file.content },
      );
      toast.success(`Import terminé : ${resultSummaryText(done)}.`);
      reset();
      await onImported();
    } catch (caught) {
      // The tournament changed since the preview: say what is wrong now
      if (isApiError(caught) && caught.status === 422) {
        setPending(false);
        await check();
        return;
      }
      toast.apiError(caught);
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      aria-labelledby="results-import-heading"
      className="flex flex-col gap-4"
    >
      <h2 id="results-import-heading" className="title">
        Importer des résultats
      </h2>
      <p>
        Charge les scores de plusieurs matchs depuis un fichier CSV ou JSON.
        Chaque ligne est saisie comme un résultat à la main : l&apos;arbre, les
        pronostics et les classements suivent. Rien n&apos;est enregistré avant
        ta confirmation, et une seule erreur bloque tout le fichier.
      </p>

      <details className="oc-card grid-cols-1 gap-3">
        <summary className="label cursor-pointer">Format du fichier</summary>
        <p>
          Une ligne par match : « round » (le tour) et « match » (sa place dans
          le tour, à partir de 1), « score1 » et « score2 » (équipe 1 en
          premier), et en option « stage » (la phase, 1 par défaut), « bracket »
          (winners, losers ou grand_final), « winner » (1, 2 ou draw pour une
          égalité, sinon le plus haut score gagne) et « reason ».
        </p>
        <p>
          Un match qui a déjà un résultat ne change que si tu donnes une «
          reason » : c&apos;est une nouvelle version, l&apos;ancienne est
          gardée. Les matchs peuvent être dans n&apos;importe quel ordre.
        </p>
        <p>
          En JSON, un résultat peut aussi détailler ses manches et leurs
          statistiques, par leur nom. Les lots FFA se saisissent par place, pas
          par fichier.
        </p>
        <p className="label">Exemple CSV</p>
        <pre
          tabIndex={0}
          className="max-w-full whitespace-pre-wrap break-words rounded border border-line p-3 text-sm [overflow-wrap:anywhere]"
        >
          {CSV_EXAMPLE}
        </pre>
        <p className="label">Exemple JSON</p>
        <pre
          tabIndex={0}
          className="max-w-full whitespace-pre-wrap break-words rounded border border-line p-3 text-sm [overflow-wrap:anywhere]"
        >
          {JSON_EXAMPLE}
        </pre>
      </details>

      <div className="oc-field">
        <label htmlFor={fileId} className="oc-field__label">
          Fichier de résultats (CSV ou JSON)
        </label>
        <input
          ref={inputRef}
          id={fileId}
          type="file"
          accept=".csv,.json,text/csv,application/json"
          aria-invalid={fileError ? true : undefined}
          aria-describedby={fileError ? `${fileId}-error` : undefined}
          className={`${controlClass} w-full min-w-0 max-w-full`}
          onChange={choose}
        />
        {fileError && (
          <FieldError id={`${fileId}-error`}>{fileError}</FieldError>
        )}
      </div>
      <button
        type="button"
        className={`${primaryButtonClass} self-start`}
        disabled={!file || pending}
        onClick={check}
      >
        {pending && !plan ? "Vérification…" : "Vérifier le fichier"}
      </button>

      <div
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="flex flex-col gap-3"
      >
        {plan && !plan.valid && <Problems plan={plan} onAnother={reset} />}
        {plan?.valid && plan.summary && (
          <Preview
            plan={plan}
            pending={pending}
            onConfirm={confirm}
            onCancel={reset}
          />
        )}
      </div>
    </section>
  );
}

function Problems({
  plan,
  onAnother,
}: {
  plan: ResultPlan;
  onAnother: () => void;
}) {
  const count = plan.issues.length;
  return (
    <>
      <h3 className="heading">
        {count} problème{count > 1 ? "s" : ""} dans le fichier : rien n&apos;est
        importé
      </h3>
      <ErrorMessage announce={false}>
        Corrige le fichier, puis choisis-le de nouveau.
      </ErrorMessage>
      <ol className="flex flex-col gap-2">
        {plan.issues.map((issue, index) => (
          <li key={index} className="oc-card gap-1">
            <p className="font-bold">{whereText(issue)}</p>
            <p>{explainResultIssue(issue)}</p>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={`${buttonClass} self-start`}
        onClick={onAnother}
      >
        Choisir un autre fichier
      </button>
    </>
  );
}

function Preview({
  plan,
  pending,
  onConfirm,
  onCancel,
}: {
  plan: ResultPlan;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const changes = plan.changes.slice(0, SHOWN);
  return (
    <>
      <h3 className="heading">Le fichier est valable</h3>
      <p>
        Voici ce qui sera fait :{" "}
        <strong>{resultSummaryText(plan.summary!)}</strong>.
      </p>
      <ul className="flex flex-col gap-2">
        {changes.map((c, index) => {
          const [a, b] = c.teams;
          const winner = c.winnerSlot ? c.teams[c.winnerSlot - 1] : null;
          return (
            <li key={index} className="oc-card gap-1">
              <p className="font-bold break-words [overflow-wrap:anywhere]">
                {whereText(c)} · {c.label}
              </p>
              <p className="break-words [overflow-wrap:anywhere]">
                {a ?? "À déterminer"} {scoreText(c.scores)}{" "}
                {b ?? "À déterminer"}
                {" · "}
                {c.winnerSlot === null
                  ? "égalité"
                  : `victoire de ${winner ?? `l'équipe ${c.winnerSlot}`}`}
              </p>
              <p className="text-ink-soft">
                {c.change === "record"
                  ? "Premier résultat"
                  : `Correction de la version ${c.previous?.version} (${scoreText(c.previous!.scores)})`}
                {c.reason && ` · raison : ${c.reason}`}
              </p>
            </li>
          );
        })}
      </ul>
      {plan.changes.length > SHOWN && (
        <p>
          … et {plan.changes.length - SHOWN} autres lignes, comptées ci-dessus.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <ConfirmAction
          label="Confirmer l'import"
          question="Importer ces résultats ?"
          confirmLabel="Importer maintenant"
          disabled={pending}
          onConfirm={onConfirm}
        >
          <p>
            Les résultats sont saisis, les équipes avancent dans l&apos;arbre et
            les pronostics sont comptés. Une erreur se corrige ensuite match par
            match, avec une raison.
          </p>
        </ConfirmAction>
        <button type="button" className={buttonClass} onClick={onCancel}>
          Annuler
        </button>
      </div>
    </>
  );
}
