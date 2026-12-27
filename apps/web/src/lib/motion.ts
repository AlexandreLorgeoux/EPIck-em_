"use client";

import { useEffect, useState } from "react";

// Short movements over a page that already shows its final state: nothing
// waits for them, and they are hidden from screen readers.

export interface Point {
  x: number;
  y: number;
}

const EASE_OUT = "cubic-bezier(.16, 1, .3, 1)";
const EASE_MOVE = "cubic-bezier(.5, 0, .15, 1)";

// False with reduced motion, and where the browser cannot animate
export const canMove = () =>
  typeof Element.prototype.animate === "function" &&
  !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function centerOf(element: Element): Point {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/**
 * Calls `play` once the element is well inside the screen: at once, or when
 * the user scrolls to it or comes back to the tab. Returns what cancels it.
 */
export function whenSeen(element: Element | null, play: () => void) {
  if (!element) return () => {};
  if (typeof IntersectionObserver === "undefined") {
    play();
    return () => {};
  }
  // Already in sight: now, before the browser paints the final state
  const { top, bottom } = element.getBoundingClientRect();
  const margin = window.innerHeight * 0.12;
  if (
    !document.hidden &&
    top >= margin &&
    bottom <= window.innerHeight - margin
  ) {
    play();
    return () => {};
  }
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      play();
    },
    // Not under the header, nor at the very edge
    { threshold: 1, rootMargin: "-12% 0px" },
  );
  observer.observe(element);
  return () => observer.disconnect();
}

const at = ({ x, y }: Point, scale = 1) =>
  `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;

interface Timing {
  duration: number;
  delay?: number;
  easing?: string;
}

export function createMotion() {
  const playing = new Set<Animation>();
  const drawn = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  // Ends what is playing: the page is then as if nothing had moved
  function stop() {
    playing.forEach((animation) => animation.cancel());
    playing.clear();
    drawn.forEach((timer, element) => {
      clearTimeout(timer);
      element.remove();
    });
    drawn.clear();
  }

  function animate(
    element: Element | null,
    frames: Keyframe[],
    { duration, delay = 0, easing = EASE_OUT }: Timing,
  ) {
    if (!element || !canMove()) return;
    playing.add(
      element.animate(frames, { duration, delay, easing, fill: "backwards" }),
    );
  }

  // Something drawn over the page for one movement, then removed. A timer,
  // not the end of the animation: a browser may pause those.
  function draw(className: string, frames: Keyframe[], timing: Timing) {
    if (!canMove()) return;
    const element = document.createElement("span");
    element.className = className;
    element.setAttribute("aria-hidden", "true");
    document.body.append(element);
    animate(element, frames, timing);
    drawn.set(
      element,
      setTimeout(
        () => {
          element.remove();
          drawn.delete(element);
        },
        timing.duration + (timing.delay ?? 0),
      ),
    );
  }

  return {
    stop,
    animate,

    // The dot of the prediction goes from a point to its place
    fly(from: Point, dot: Element, duration = 380) {
      const to = centerOf(dot);
      animate(dot, [{ opacity: 0 }, { opacity: 0 }], { duration });
      draw(
        "oc-motion oc-pick-dot",
        [{ transform: at(from) }, { transform: at(to) }],
        { duration, easing: EASE_MOVE },
      );
    },

    // A circle that grows and fades around an element
    ring(element: Element, reach: number, timing: Timing) {
      const center = centerOf(element);
      const size = `${reach * 2}px`;
      draw(
        "oc-motion oc-motion-ring",
        [
          { transform: at(center), width: "16px", height: "16px", opacity: 1 },
          { transform: at(center), width: size, height: size, opacity: 0 },
        ],
        timing,
      );
    },

    // Dots thrown around an element
    burst(element: Element, dots = 14) {
      const { x, y } = centerOf(element);
      for (let i = 0; i < dots; i++) {
        const angle = (i / dots) * Math.PI * 2;
        const reach = 70 + (i % 3) * 30;
        const end = {
          x: x + Math.cos(angle) * reach,
          y: y + Math.sin(angle) * reach,
        };
        draw(
          "oc-motion oc-pick-dot",
          [
            { transform: at({ x, y }), opacity: 1 },
            { opacity: 1, offset: 0.7 },
            { transform: at(end, 0.2), opacity: 0 },
          ],
          { duration: 750 + (i % 3) * 90 },
        );
      }
    },

    // A row of a list goes from its old place, `offset` pixels away, to
    // its new one; the user's own is lifted on the way
    slide(row: Element, offset: number, lifted: boolean) {
      const from = `translateY(${offset}px)`;
      animate(
        row,
        lifted
          ? [
              { transform: from },
              { transform: `${from} scale(1.02)`, offset: 0.15 },
              { transform: "translateY(0) scale(1.02)", offset: 0.85 },
              { transform: "none" },
            ]
          : [{ transform: from }, { transform: "none" }],
        lifted
          ? { duration: 800, easing: EASE_MOVE }
          : { duration: 420, delay: 180, easing: EASE_MOVE },
      );
    },
  };
}

// The movements of one component, ended when it leaves the page
export function useMotion() {
  const [motion] = useState(createMotion);
  useEffect(() => motion.stop, [motion]);
  return motion;
}
