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
  explainIssue,
  importFormat,
  summaryText,
  whereText,
  type ImportPreview,
  type ImportSummary,
} from "@/lib/import";

// File.text() where the browser has it, a FileReader elsewhere
const readText = (file: File) =>
  typeof file.text === "function"
    ? file.text()
    : new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });

// Rows listed in the preview: a long file shows its first rows, the counts
// above say all of it
const SHOWN_ROWS = 50;

const CSV_EXAMPLE = `team,tag,seed,player,substitute,role,field:country
Alpha,ALP,1,nova,false,IGL,FR
Alpha,,,orion,true,,
Bravo,BRV,2,vega,,,BE`;

const JSON_EXAMPLE = `{
  "teams": [
    {
      "name": "Alpha", "tag": "ALP", "seed": 1,
      "fields": { "country": "FR" },
      "players": [
        { "handle": "nova", "role": "IGL" },
        { "handle": "orion", "substitute": true }
      ]
    }
  ]
}`;

// Teams and players from a CSV or JSON file (ticket #116): the file is
// checked in full first, shown as what it would create, and imported only
// when the admin confirms. One problem anywhere keeps all of it out.
export function ParticipantImport({
  tournamentId,
  canImport,
  onImported,
}: {
  tournamentId: string;
  // Only the owner of the tournament imports into it; null while it is not
  // known yet
  canImport: boolean | null;
  onImported: () => Promise<void>;
}) {
  const toast = useToast();
  const fileId = useId();
  const [file, setFile] = useState<{ name: string; content: string } | null>(
    null,
  );
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ImportPreview | null>(null);
  const [pending, setPending] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  if (canImport === null) return null;
  if (!canImport) {
    return (
      <section aria-labelledby="import-heading" className="flex flex-col gap-2">
        <h2 id="import-heading" className="title">
          Importer des participants
        </h2>
        <p>
          Seul l&apos;organisateur qui a créé ce tournoi peut y importer des
          équipes et des joueurs.
        </p>
      </section>
    );
  }

  async function choose(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    setResult(null);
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
    setResult(null);
    setFileError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  async function check() {
    if (!file) return;
    setPending(true);
    try {
      const preview = await api.post<ImportPreview>(
        `/tournaments/${tournamentId}/import/participants/preview`,
        { format: importFormat(file.name), content: file.content },
      );
      setResult(preview);
      // Said to screen readers, and the keyboard lands on it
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
      const done = await api.post<ImportSummary>(
        `/tournaments/${tournamentId}/import/participants`,
        { format: importFormat(file.name), content: file.content },
      );
      toast.success(`Import terminé : ${summaryText(done)}.`);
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
    <section aria-labelledby="import-heading" className="flex flex-col gap-4">
      <h2 id="import-heading" className="title">
        Importer des participants
      </h2>
      <p>
        Prépare le tournoi depuis un fichier CSV ou JSON, sans créer chaque
        équipe et chaque joueur à la main. Rien n&apos;est enregistré avant ta
        confirmation, et une seule erreur bloque tout le fichier.
      </p>

      <details className="oc-card grid-cols-1 gap-3">
        <summary className="label cursor-pointer">Format du fichier</summary>
        <p>
          Une ligne par joueur : « team » (équipe), « player » (pseudo), et en
          option « tag », « seed » (tête de série), « substitute » (remplaçant,
          true ou false), « role » et des réponses en plus dans des colonnes «
          field:nom ».
        </p>
        <p>
          Les lignes d&apos;une même équipe se suivent avec le même nom. Dans un
          tournoi en solo, laisse « team » de côté.
        </p>
        <p>
          Une équipe ou un joueur qui existe déjà (même nom ou même pseudo, sans
          compte) est retrouvé, pas copié. Le fichier peut être séparé par des
          virgules ou des points-virgules.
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
          Fichier à importer (CSV ou JSON)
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
        {pending && !result ? "Vérification…" : "Vérifier le fichier"}
      </button>

      <div
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="flex flex-col gap-3"
      >
        {result && !result.valid && (
          <Problems result={result} onAnother={reset} />
        )}
        {result?.valid && result.summary && (
          <Preview
            result={result}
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
  result,
  onAnother,
}: {
  result: ImportPreview;
  onAnother: () => void;
}) {
  const count = result.issues.length;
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
        {result.issues.map((issue, index) => (
          <li key={index} className="oc-card gap-1">
            <p className="font-bold">{whereText(issue)}</p>
            <p>{explainIssue(issue)}</p>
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
  result,
  pending,
  onConfirm,
  onCancel,
}: {
  result: ImportPreview;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const rows = result.rows.slice(0, SHOWN_ROWS);
  return (
    <>
      <h3 className="heading">Le fichier est valable</h3>
      <p>
        Voici ce qui sera fait : <strong>{summaryText(result.summary!)}</strong>
        .
      </p>
      <ul className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={index} className="oc-card gap-1">
            <p className="font-bold break-words [overflow-wrap:anywhere]">
              {row.name}
              {row.tag && <span className="text-ink-soft"> [{row.tag}]</span>}
            </p>
            <p className="text-ink-soft">
              {row.kind === "team"
                ? row.action === "create"
                  ? "Équipe créée"
                  : "Équipe déjà connue"
                : row.action === "create"
                  ? "Joueur créé"
                  : "Joueur déjà connu"}
              {" · "}
              {row.registration === "create"
                ? "inscription créée"
                : "inscription mise à jour"}
              {row.seed !== undefined && ` · tête de série ${row.seed}`}
            </p>
            {row.players.length > 0 && (
              <ul className="list-disc pl-5">
                {row.players.map((player) => (
                  <li key={player.handle}>
                    {player.handle}
                    {player.substitute && " (remplaçant)"}
                    {" : "}
                    {player.action === "create" ? "créé" : "déjà connu"}
                    {player.membership === "already_member" &&
                      ", déjà dans l'équipe"}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {result.rows.length > SHOWN_ROWS && (
        <p>
          … et {result.rows.length - SHOWN_ROWS} autres lignes, comptées
          ci-dessus.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <ConfirmAction
          label="Confirmer l'import"
          question="Importer ces participants ?"
          confirmLabel="Importer maintenant"
          disabled={pending}
          onConfirm={onConfirm}
        >
          <p>
            Les équipes et les joueurs sont créés et inscrits au tournoi. Tu
            pourras ensuite retirer une équipe depuis la liste, mais pas annuler
            l&apos;import d&apos;un coup.
          </p>
        </ConfirmAction>
        <button type="button" className={buttonClass} onClick={onCancel}>
          Annuler
        </button>
      </div>
    </>
  );
}
