"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api/client";
import { isApiError } from "@/lib/api/errors";
import { explainMessage } from "@/lib/forms/explain";
import type {
  BracketFormat,
  BracketPlanReply,
  SeedingMode,
  Team,
  Tournament,
  TournamentTeam,
} from "@/lib/api/models";
import { routes } from "@/lib/routes";
import { zoneName } from "@/lib/time/zoned";
import {
  RoundRobinSettings,
  defaultRoundRobin,
  roundRobinBody,
  type RoundRobinChoice,
} from "./round-robin-settings";
import { SwissSettings } from "./swiss-settings";
import {
  FfaSettings,
  defaultFfa,
  ffaBody,
  type FfaChoice,
} from "./ffa-settings";
import {
  FinalStageSettings,
  defaultFinalStage,
  finalStageBody,
  type FinalStageChoice,
} from "./final-stage-settings";
import { formatDate } from "@/components/tournament-status";
import { ConfirmAction } from "@/components/confirm-action";
import { ParticipantImport } from "./participant-import";
import { RegistrationAdmin } from "./registration-admin";
import { NextStep } from "./next-step";
import { TournamentAdminNav, adminSections } from "./tournament-admin-nav";
import { choicesOf } from "./bracket-plan";
import { TournamentDuplicate } from "./tournament-duplicate";
import { participantsText, venueText } from "@/lib/tournament-details";
import { ErrorMessage } from "@/components/messages";
import { useOptionalAuth } from "@/lib/auth/auth-provider";
import { useToast } from "@/components/toast/toast-provider";
import {
  buttonClass as button,
  controlClass,
  primaryButtonClass,
} from "@/components/styles";

const FORMAT_NAMES: Record<BracketFormat, string> = {
  single_elim: "élimination simple",
  double_elim: "double élimination",
  round_robin: "poules",
  swiss: "système suisse",
  ffa: "FFA",
};

const messageOf = (caught: unknown) =>
  isApiError(caught)
    ? explainMessage(caught.message)
    : "L'action a échoué. Réessaie dans un instant.";

// Setup of one tournament: its teams, their seeding and the bracket.
// Everything can change while it is a draft; generating the bracket starts
// the tournament and freezes the rest.
export function TournamentSetup({
  id,
  onStarted,
  children,
}: {
  id: string;
  // Refreshes the public pages, where the tournament now appears
  onStarted?: (slug: string) => Promise<void>;
  // Other settings, before the bracket that starts the tournament
  children?: ReactNode;
}) {
  const auth = useOptionalAuth();
  const router = useRouter();
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [teams, setTeams] = useState<TournamentTeam[]>([]);
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  // Team ids, best seed first, while the admin orders them by hand
  const [order, setOrder] = useState<string[]>([]);
  const [mode, setMode] = useState<SeedingMode>("auto");
  const [format, setFormat] = useState<BracketFormat>("single_elim");
  const [grandFinalReset, setGrandFinalReset] = useState(true);
  const [bestOf, setBestOf] = useState(1);
  const [robin, setRobin] = useState<RoundRobinChoice>(defaultRoundRobin);
  // Swiss: null keeps the default number of rounds
  const [rounds, setRounds] = useState<number | null>(null);
  // Round robin and Swiss: the bracket their best teams play next
  const [final, setFinal] = useState<FinalStageChoice>(defaultFinalStage);
  const [ffa, setFfa] = useState<FfaChoice>(defaultFfa);
  // The tournament this one was copied from, when its stages fill the form
  const [planSource, setPlanSource] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [loadError, setLoadError] = useState("");
  const toast = useToast();
  // Said politely by screen readers after each change
  const [notice, setNotice] = useState("");
  const ids = {
    pick: useId(),
    confirm: useId(),
    bestOf: useId(),
    reset: useId(),
  };
  const confirmRef = useRef<HTMLHeadingElement>(null);
  const generateRef = useRef<HTMLButtonElement>(null);
  // Set on cancel: the generate button is back only after the next render
  const returnFocus = useRef(false);

  const showTeams = useCallback((list: TournamentTeam[]) => {
    setTeams(list);
    setOrder(list.map((t) => t.id));
  }, []);

  useEffect(() => {
    Promise.all([
      api.get<Tournament>(`/tournaments/${id}`),
      api.get<TournamentTeam[]>(`/tournaments/${id}/teams`),
      api.get<Team[]>("/teams"),
    ])
      .then(([t, list, all]) => {
        setTournament(t);
        showTeams(list);
        setAllTeams(all);
        // Seeds already saved mean the admin was ordering by hand
        const seeded = list.some((team) => team.seed !== null);
        if (seeded) setMode("manual");
        if (t.status !== "draft" && t.status !== "published") return;
        // A copy starts from its source's stages; without a plan the form
        // keeps its defaults, so a failure here changes nothing
        api
          .get<BracketPlanReply>(`/tournaments/${id}/bracket/plan`)
          .then(({ source, plan }) => {
            if (!plan) return;
            const choices = choicesOf(plan);
            setFormat(choices.format);
            if (!seeded) setMode(choices.seeding);
            setBestOf(choices.bestOf);
            setGrandFinalReset(choices.grandFinalReset);
            setRounds(choices.rounds);
            setRobin(choices.robin);
            setFfa(choices.ffa);
            setFinal(choices.final);
            setPlanSource(source?.name ?? null);
          })
          .catch(() => {});
      })
      .catch((caught: unknown) => setLoadError(messageOf(caught)));
  }, [id, showTeams]);

  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
    else if (returnFocus.current) {
      returnFocus.current = false;
      generateRef.current?.focus();
    }
  }, [confirming]);

  // Runs one change, and says in a toast what happened or what went wrong
  async function run(action: () => Promise<string>) {
    setPending(true);
    try {
      toast.success(await action());
    } catch (caught) {
      toast.apiError(caught);
    } finally {
      setPending(false);
    }
  }

  const nameOf = (teamId: string) =>
    teams.find((t) => t.id === teamId)?.name ?? "";

  const addTeam = (teamId: string) =>
    run(async () => {
      showTeams(
        await api.post<TournamentTeam[]>(`/tournaments/${id}/teams`, {
          teamId,
        }),
      );
      return `${allTeams.find((t) => t.id === teamId)?.name} ajoutée au tournoi.`;
    });

  const removeTeam = (team: TournamentTeam) =>
    run(async () => {
      await api.delete(`/tournaments/${id}/teams/${team.id}`);
      showTeams(await api.get<TournamentTeam[]>(`/tournaments/${id}/teams`));
      return `${team.name} retirée du tournoi.`;
    });

  function move(index: number, delta: -1 | 1) {
    const next = [...order];
    const [moved] = next.splice(index, 1);
    next.splice(index + delta, 0, moved);
    setOrder(next);
    setNotice(`${nameOf(moved)} est tête de série ${index + delta + 1}.`);
  }

  const saveSeeding = () =>
    api.put<TournamentTeam[]>(`/tournaments/${id}/seeding`, {
      teamIds: order,
    });

  const generate = () =>
    run(async () => {
      setConfirming(false);
      if (mode === "manual") showTeams(await saveSeeding());
      await api.post(`/tournaments/${id}/bracket`, {
        seeding: mode,
        format,
        bestOf,
        ...(format === "double_elim" ? { grandFinalReset } : {}),
        ...(format === "round_robin" ? roundRobinBody(robin, ordered) : {}),
        ...(format === "swiss" && rounds !== null ? { rounds } : {}),
        ...(format === "ffa" ? ffaBody(ffa) : {}),
        ...(staged ? finalStageBody(final, groupSizes.length) : {}),
      });
      const [t, list] = await Promise.all([
        api.get<Tournament>(`/tournaments/${id}`),
        api.get<TournamentTeam[]>(`/tournaments/${id}/teams`),
      ]);
      setTournament(t);
      showTeams(list);
      onStarted?.(t.slug).catch(() => {});
      return format === "round_robin"
        ? "Poules générées : le tournoi est en cours."
        : format === "swiss"
          ? "Ronde 1 générée : le tournoi est en cours."
          : format === "ffa"
            ? "Manche 1 générée : le tournoi est en cours."
            : "Arbre généré : le tournoi est en cours.";
    });

  const reloadTeams = async () =>
    showTeams(await api.get<TournamentTeam[]>(`/tournaments/${id}/teams`));

  const publish = () =>
    run(async () => {
      const published = await api.post<Tournament>(
        `/tournaments/${id}/publish`,
      );
      setTournament(published);
      onStarted?.(published.slug).catch(() => {});
      return "Le tournoi est publié : ses inscriptions sont ouvertes.";
    });

  // Only before the bracket: the API refuses it once the tournament runs
  const deleteTournament = (current: Tournament) =>
    run(async () => {
      await api.delete(`/tournaments/${id}`);
      if (current.status !== "draft") {
        onStarted?.(current.slug).catch(() => {});
      }
      router.push(routes.admin.tournaments);
      return `Tournoi ${current.name} supprimé.`;
    });

  function cancel() {
    returnFocus.current = true;
    setConfirming(false);
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <ErrorMessage>{loadError}</ErrorMessage>
      </div>
    );
  }
  if (!tournament) {
    return <p className="px-4 py-16 text-center">Chargement du tournoi…</p>;
  }

  const draft = tournament.status === "draft";
  // Only the owner imports and duplicates; unknown until the session is
  // read, and without a session provider the API decides
  const owns = auth
    ? auth.loading
      ? null
      : auth.user?.id === tournament.owner.id
    : true;
  // Until the bracket exists: a draft, or published and open for registration
  const readOnly = tournament.readOnly;
  const editable = (draft || tournament.status === "published") && !readOnly;
  const registered = new Set(teams.map((t) => t.id));
  const available = allTeams.filter((t) => !registered.has(t.id));
  const ordered = order
    .map((teamId) => teams.find((t) => t.id === teamId))
    .filter((t): t is TournamentTeam => !!t);
  // Only standings say who goes through to a final stage
  const staged = format === "round_robin" || format === "swiss";
  // Teams in each group: the smallest one caps the qualified per group
  const groupSizes =
    format !== "round_robin"
      ? [teams.length]
      : robin.draw === "manual"
        ? Array.from(
            { length: robin.groups },
            (_, group) =>
              teams.filter((t) => (robin.groupOf[t.id] ?? 0) === group).length,
          )
        : Array.from({ length: robin.groups }, (_, group) =>
            Math.floor(
              (teams.length + robin.groups - 1 - group) / robin.groups,
            ),
          );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-16">
      <Link
        href={routes.admin.tournaments}
        className="underline underline-offset-4"
      >
        Retour aux tournois
      </Link>

      <header className="flex flex-col gap-2">
        <h1 className="display">{tournament.name}</h1>
        <p>
          {tournament.game.name} · début {formatDate(tournament.startsAt)}
        </p>
        <p className="text-ink-soft break-words">
          {venueText(tournament)} · {participantsText(tournament)} · horaires de{" "}
          {zoneName(tournament.timezone)}
        </p>
        {!draft && (
          <Link
            href={routes.tournament(tournament.slug)}
            className="oc-btn oc-btn--secondary self-start"
          >
            Voir la page publique
          </Link>
        )}
      </header>

      <TournamentAdminNav id={id} current="setup" started={!editable} />

      {readOnly && (
        <p role="note" className="oc-card">
          Ce tournoi a été importé
          {tournament.source && (
            <>
              {" de "}
              <a
                href={tournament.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="underline underline-offset-4"
              >
                {tournament.source.label} (nouvel onglet)
              </a>
            </>
          )}
          . Ses participants, son arbre, ses horaires et ses résultats viennent
          de la source et ne se modifient pas ici : tu peux seulement régler le
          barème des pronostics.
        </p>
      )}

      {!readOnly && (
        <NextStep
          tournament={tournament}
          teams={teams.length}
          pending={pending}
          onPublish={publish}
        />
      )}

      {/* Reordering the seeds is not saved yet: said here, not by a toast */}
      <p role="status" className="sr-only">
        {notice}
      </p>

      <div
        id={adminSections.participants}
        className="flex scroll-mt-4 flex-col gap-8"
      >
        {!editable && (
          <p>
            Le tournoi a démarré : les équipes et le seeding ne peuvent plus
            changer.
          </p>
        )}

        <RegistrationAdmin
          tournamentId={id}
          slug={tournament.slug}
          editable={editable}
        />

        {editable && (
          <ParticipantImport
            tournamentId={id}
            canImport={owns}
            onImported={reloadTeams}
          />
        )}

        <section
          aria-labelledby="teams-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="teams-heading" className="title">
            Équipes ({teams.length})
          </h2>

          {editable && (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                const teamId = String(
                  new FormData(event.currentTarget).get("teamId") ?? "",
                );
                if (teamId) addTeam(teamId);
              }}
            >
              <div className="flex flex-col gap-1">
                <label htmlFor={ids.pick} className="oc-field__label">
                  Équipe à ajouter
                </label>
                <select
                  id={ids.pick}
                  name="teamId"
                  className="oc-field__input"
                  disabled={!available.length}
                >
                  {available.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.tag ? ` [${t.tag}]` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className={button}
                disabled={pending || !available.length}
              >
                Ajouter
              </button>
              {!available.length && (
                <p className="w-full">
                  Toutes les équipes sont déjà inscrites.
                </p>
              )}
            </form>
          )}

          {editable && teams.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="oc-field__label">Seeding</legend>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="seeding"
                  value="auto"
                  checked={mode === "auto"}
                  onChange={() => setMode("auto")}
                />
                Automatique : tirage au sort à la génération
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="seeding"
                  value="manual"
                  checked={mode === "manual"}
                  onChange={() => setMode("manual")}
                />
                Manuel : je classe les équipes, la meilleure en premier
              </label>
            </fieldset>
          )}

          {teams.length === 0 ? (
            <p>Aucune équipe inscrite.</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {(editable ? ordered : teams).map((team, index) => (
                <li
                  key={team.id}
                  className="oc-card flex flex-wrap items-center gap-3"
                >
                  <span className="grow">
                    {(!editable || mode === "manual") && (
                      <span className="tabular font-bold">
                        {editable ? index + 1 : (team.seed ?? "—")}.{" "}
                      </span>
                    )}
                    {team.name}
                    {team.tag ? ` [${team.tag}]` : ""}
                  </span>
                  {editable && mode === "manual" && (
                    <>
                      <button
                        type="button"
                        className={button}
                        disabled={pending || index === 0}
                        aria-label={`Monter ${team.name}`}
                        onClick={() => move(index, -1)}
                      >
                        Monter
                      </button>
                      <button
                        type="button"
                        className={button}
                        disabled={pending || index === ordered.length - 1}
                        aria-label={`Descendre ${team.name}`}
                        onClick={() => move(index, 1)}
                      >
                        Descendre
                      </button>
                    </>
                  )}
                  {editable && (
                    <ConfirmAction
                      label={`Retirer ${team.name}`}
                      question={`Retirer ${team.name} du tournoi ?`}
                      confirmLabel="Retirer l'équipe"
                      disabled={pending}
                      onConfirm={() => removeTeam(team)}
                    >
                      <p>
                        Son inscription est supprimée et, si une équipe attend
                        une place, elle la prend. Tu pourras l&apos;ajouter de
                        nouveau tant que l&apos;arbre n&apos;est pas généré.
                      </p>
                    </ConfirmAction>
                  )}
                </li>
              ))}
            </ol>
          )}

          {editable && mode === "manual" && teams.length > 1 && (
            <button
              type="button"
              className={`${button} self-start`}
              disabled={pending}
              onClick={() =>
                run(async () => {
                  showTeams(await saveSeeding());
                  return "Ordre des têtes de série enregistré.";
                })
              }
            >
              Enregistrer l&apos;ordre
            </button>
          )}
        </section>
      </div>

      {children}

      {editable && (
        <section
          id={adminSections.bracket}
          aria-labelledby="bracket-heading"
          className="flex scroll-mt-4 flex-col gap-4"
        >
          <h2 id="bracket-heading" className="title">
            Arbre
          </h2>
          {planSource && (
            <p>
              Format repris de « {planSource} » : vérifie-le avant de générer
              l&apos;arbre.
            </p>
          )}
          {teams.length < 2 && (
            <p>Il faut au moins 2 équipes pour générer l&apos;arbre.</p>
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="oc-field__label">Format</legend>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="format"
                value="single_elim"
                checked={format === "single_elim"}
                onChange={() => setFormat("single_elim")}
              />
              Élimination simple : une défaite et l&apos;équipe est éliminée
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="format"
                value="double_elim"
                checked={format === "double_elim"}
                onChange={() => setFormat("double_elim")}
              />
              Double élimination : éliminée après deux défaites, avec un tableau
              des perdants
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="format"
                value="round_robin"
                checked={format === "round_robin"}
                onChange={() => setFormat("round_robin")}
              />
              Poules : chaque équipe rencontre toutes les autres de son groupe
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="format"
                value="swiss"
                checked={format === "swiss"}
                onChange={() => setFormat("swiss")}
              />
              Système suisse : à chaque ronde, les équipes au même nombre de
              victoires se rencontrent, sans revanche
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="format"
                value="ffa"
                checked={format === "ffa"}
                onChange={() => setFormat("ffa")}
              />
              FFA : des lobbies de plusieurs équipes, classées par place, sur
              plusieurs manches
            </label>
          </fieldset>
          {format === "swiss" && (
            <SwissSettings
              teams={teams.length}
              value={rounds}
              onChange={setRounds}
            />
          )}
          {format === "ffa" && (
            <FfaSettings teams={teams.length} value={ffa} onChange={setFfa} />
          )}
          {format === "round_robin" && (
            <RoundRobinSettings
              teams={ordered}
              value={robin}
              onChange={setRobin}
            />
          )}
          {staged && (
            <FinalStageSettings
              groups={groupSizes.length}
              smallest={Math.min(...groupSizes)}
              value={final}
              onChange={setFinal}
            />
          )}
          {format === "double_elim" && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor={ids.reset}
                className="flex min-h-11 items-center gap-2"
              >
                <input
                  id={ids.reset}
                  type="checkbox"
                  checked={grandFinalReset}
                  aria-describedby={`${ids.reset}-hint`}
                  onChange={(event) => setGrandFinalReset(event.target.checked)}
                />
                Revanche en grande finale
              </label>
              <p id={`${ids.reset}-hint`} className="oc-field__hint">
                Si l&apos;équipe du tableau des perdants gagne la grande finale,
                elle se rejoue : chaque équipe a alors perdu une fois.
              </p>
            </div>
          )}
          {/* An FFA lobby is one game, ranked by placement */}
          {format !== "ffa" && (
            <div className="flex flex-col gap-1">
              <label htmlFor={ids.bestOf} className="oc-field__label">
                Format des matchs
              </label>
              <p id={`${ids.bestOf}-hint`} className="oc-field__hint">
                Pour tous les matchs ; chaque tour peut changer ensuite, tant
                qu&apos;il n&apos;est pas joué.
              </p>
              <select
                id={ids.bestOf}
                value={bestOf}
                aria-describedby={`${ids.bestOf}-hint`}
                onChange={(event) => setBestOf(Number(event.target.value))}
                className={`${controlClass} self-start`}
              >
                <option value={1}>BO1 : une manche</option>
                <option value={3}>BO3 : deux manches gagnantes</option>
                <option value={5}>BO5 : trois manches gagnantes</option>
              </select>
            </div>
          )}
          {!confirming ? (
            <button
              ref={generateRef}
              type="button"
              className={`${primaryButtonClass} self-start`}
              disabled={pending || teams.length < 2}
              onClick={() => setConfirming(true)}
            >
              Générer l&apos;arbre
            </button>
          ) : (
            <div role="group" aria-labelledby={ids.confirm} className="oc-card">
              <h3
                id={ids.confirm}
                ref={confirmRef}
                tabIndex={-1}
                className="heading"
              >
                Générer l&apos;arbre et démarrer le tournoi ?
              </h3>
              <p>
                Le tournoi devient public et passe en cours, en{" "}
                {FORMAT_NAMES[format]}
                {format !== "ffa" && ` et en BO${bestOf}`}
                {staged &&
                  final.enabled &&
                  `, puis une phase finale en ${FORMAT_NAMES[final.format]}`}
                . Les {teams.length} équipes et leur seeding (
                {mode === "manual" ? "ordre ci-dessus" : "tirage au sort"}) ne
                pourront plus changer.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={pending}
                  onClick={generate}
                >
                  Confirmer la génération
                </button>
                <button type="button" className={button} onClick={cancel}>
                  Annuler
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <TournamentDuplicate tournament={tournament} canDuplicate={owns} />

      <section aria-labelledby="delete-heading" className="flex flex-col gap-3">
        <h2 id="delete-heading" className="title">
          Supprimer le tournoi
        </h2>
        {editable ? (
          <ConfirmAction
            label="Supprimer le tournoi"
            question={`Supprimer ${tournament.name} ?`}
            confirmLabel="Supprimer définitivement"
            disabled={pending}
            onConfirm={() => deleteTournament(tournament)}
          >
            <p>
              {draft
                ? "Le tournoi, ses réglages et son barème sont effacés."
                : `Le tournoi, ses ${teams.length} inscriptions, ses invitations et sa page publique sont effacés ; les équipes ne sont pas prévenues.`}{" "}
              Cette action ne peut pas être annulée.
            </p>
          </ConfirmAction>
        ) : (
          <p>
            Un tournoi démarré ne peut plus être supprimé : ses résultats et les
            pronostics des spectateurs sont gardés.
          </p>
        )}
      </section>
    </div>
  );
}
