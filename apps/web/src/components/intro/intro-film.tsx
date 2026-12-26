"use client";

import {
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
// film that failed or a browser that refuses storage
const ATTRIBUTE = "introFilm";

const listeners = new Set<() => void>();

function isClosed() {
  if (document.documentElement.dataset[ATTRIBUTE] === "closed") return true;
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

const IRIS_MS = 450;

const prefersReducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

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

function Film() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const skipRef = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);
  const descriptionId = useId();
  const [muted, setMuted] = useState(true);
  // False when the film waits for the user: reduced motion, or a browser
  // that blocks autoplay
  const [playing, setPlaying] = useState(() => !prefersReducedMotion());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    skipRef.current?.focus();
    if (!prefersReducedMotion())
      videoRef.current?.play().catch(() => setPlaying(false));
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      dialog?.close();
      root.style.overflow = overflow;
    };
  }, []);

  function start() {
    // "Lire le film" goes away: focus what stays
    skipRef.current?.focus();
    videoRef.current?.play().catch(() => setPlaying(false));
  }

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
        // A larger target for the pointer; the buttons below do the same
        onClick={() => (playing ? setMuted(!muted) : start())}
        onPlay={() => setPlaying(true)}
        onEnded={leave}
        // The home page matters more than its film
        onError={() => closeFilm({ remember: false })}
      />
      <div className="flex flex-wrap justify-end gap-3 p-4">
        {!playing && (
          <button type="button" className={primaryButtonClass} onClick={start}>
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
