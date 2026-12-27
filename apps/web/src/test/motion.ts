import { jest } from "@jest/globals";

// jsdom animates nothing: this records what would move. Call `restore`
// after the test.
export function fakeMotion({ reduced = false } = {}) {
  const matchMedia = window.matchMedia;
  const animate = jest.fn(function (this: Element, frames: unknown) {
    void frames;
    return { cancel: jest.fn() } as unknown as Animation;
  });
  Element.prototype.animate =
    animate as unknown as typeof Element.prototype.animate;
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
  })) as typeof window.matchMedia;
  return {
    animate,
    // The elements that moved, without those drawn over the page
    moved: () =>
      animate.mock.contexts.filter(
        (element) => !(element as Element).classList.contains("oc-motion"),
      ) as Element[],
    // What is drawn over the page now
    drawn: (selector = ".oc-motion") =>
      document.querySelectorAll(selector).length,
    restore() {
      delete (Element.prototype as Partial<Element>).animate;
      window.matchMedia = matchMedia;
    },
  };
}
