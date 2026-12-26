"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { buttonClass, primaryButtonClass } from "@/components/styles";

// Whether this browser has already seen or skipped the film
const STORAGE_KEY = "oc-intro-film";
// <html data-intro-film="closed">: closed since the page was loaded, for a
// film that failed or a browser that refuses storage. "open": asked again
const ATTRIBUTE = "introFilm";

const listeners = new Set<() => void>();

function isClosed() {
  const state = document.documentElement.dataset[ATTRIBUTE];
  if (state) return state === "closed";
  try {
    return localStorage.getItem(STORAGE_KEY) === "seen";
  } catch {
    return false;
  }
}

function closeFilm({ remember }: { remember: boolean }) {
  document.documentElement.dataset[ATTRIBUTE] = "closed";
  try {
    if (remember) localStorage.setItem(STORAGE_KEY, "seen");
  } catch {
    // Private browsing may refuse storage: closed for this page only
  }
  listeners.forEach((listener) => listener());
}

function reopenFilm() {
  document.documentElement.dataset[ATTRIBUTE] = "open";
  listeners.forEach((listener) => listener());
}

const IRIS_MS = 450;

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * Plays with sound, or muted when the browser refuses sound before the
 * visitor has used the page. False when it refuses both.
 */
async function playFilm(video: HTMLVideoElement) {
  const wasMuted = video.muted;
  try {
    await video.play();
    return true;
  } catch (error) {
    if ((error as Error).name !== "NotAllowedError") return false;
  }
  try {
    video.muted = true;
    await video.play();
    return true;
  } catch {
    video.muted = wasMuted;
    return false;
  }
}

/**
 * The film that presents Oracup, over the home page on the first visit.
 * Nothing is rendered, so nothing is downloaded, once it was seen.
 */
export function IntroFilm() {
  const closed = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    isClosed,
    // The server cannot know: the page without the film
    () => true,
  );
  return closed ? null : <Film />;
}

/** Shows the film again, for who skipped it or wants to see it twice. */
export function ReplayFilmButton() {
  return (
    <button type="button" className={buttonClass} onClick={reopenFilm}>
      Revoir le film
    </button>
  );
}

function Film() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);
  const descriptionId = useId();
  const [muted, setMuted] = useState(false);
  // False when the film waits for the user: reduced motion, or a browser
  // that blocks autoplay
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());

  const start = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const started = await playFilm(video);
    if (leaving.current) return;
    setMuted(video.muted);
    if (!started) setPlaying(false);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    skipRef.current?.focus();
    if (!prefersReducedMotion()) void start();
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      dialog?.close();
      root.style.overflow = overflow;
      // Back to "Revoir le film" when it opened the film
      opener?.focus();
    };
  }, [start]);

  // The film closes like an iris onto the page, at once with reduced motion
  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    videoRef.current?.pause();
    const iris = prefersReducedMotion()
      ? undefined
      : dialogRef.current?.animate?.(
          { clipPath: ["circle(75% at 50% 50%)", "circle(0% at 50% 50%)"] },
          { duration: IRIS_MS, easing: "ease-in-out", fill: "forwards" },
        );
    // A timer, not the end of the animation: a browser may pause those
    if (iris) setTimeout(() => closeFilm({ remember: true }), IRIS_MS);
    else closeFilm({ remember: true });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Film de présentation d'Oracup"
      aria-describedby={descriptionId}
      // The film is dark in both themes, so its controls are too
      data-theme="dark"
      className="m-0 flex h-dvh max-h-none w-full max-w-none flex-col bg-surface text-ink backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        leave();
      }}
    >
      <p id={descriptionId} className="sr-only">
        Vingt secondes, en musique et sans paroles : choisis qui va gagner
        chaque match, suis l&apos;arbre du tournoi en direct et grimpe dans le
        classement. Des points, des classements, aucune mise.
      </p>
      <video
        ref={videoRef}
        src="/oracup-film.mp4"
        poster="/oracup-film-poster.jpg"
        width={1920}
        height={1080}
        muted={muted}
        playsInline
        preload={playing ? "auto" : "none"}
        aria-hidden="true"
        className="min-h-0 w-full flex-1 cursor-pointer object-contain"
        // A larger target for the pointer; "Passer" does the same
        onClick={leave}
        onPlay={() => setPlaying(true)}
        onEnded={leave}
        // The home page matters more than its film
        onError={() => closeFilm({ remember: false })}
      />
      <div className="flex flex-wrap justify-end gap-3 p-4">
        {!playing && (
          <button
            type="button"
            className={primaryButtonClass}
            onClick={() => {
              // This button goes away: focus what stays
              skipRef.current?.focus();
              void start();
            }}
          >
            Lire le film
          </button>
        )}
        <button
          type="button"
          className={buttonClass}
          onClick={() => setMuted(!muted)}
        >
          {muted ? "Activer le son" : "Couper le son"}
        </button>
        <button
          ref={skipRef}
          type="button"
          className={buttonClass}
          onClick={leave}
        >
          Passer
        </button>
      </div>
    </dialog>
  );
}
