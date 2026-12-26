/**
 * @jest-environment jsdom
 */
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { expectNoAxeViolations } from "@/test/axe";
import { IntroFilm } from "./intro-film";

const play = jest.fn<() => Promise<void>>();
const pause = jest.fn<() => void>();

function reduceMotion(matches: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: matches && query.includes("prefers-reduced-motion"),
  })) as typeof window.matchMedia;
}

const film = () => screen.queryByRole("dialog");
const video = () => document.querySelector("video")!;
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.introFilm;
  reduceMotion(false);
  play.mockReset().mockResolvedValue(undefined);
  pause.mockReset();
  // jsdom implements neither dialogs nor media playback
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = pause;
});

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe("IntroFilm", () => {
  it("plays muted on the first visit, with focus on Passer", async () => {
    const { container } = render(<IntroFilm />);

    expect(film()).not.toBeNull();
    expect(play).toHaveBeenCalledTimes(1);
    expect(video().muted).toBe(true);
    expect(document.activeElement).toBe(button("Passer"));
    expect(screen.queryByRole("button", { name: "Lire le film" })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it("is not in the HTML of the server", () => {
    expect(renderToString(<IntroFilm />)).toBe("");
  });

  it("closes with Passer and stays closed on the next visit", async () => {
    const view = render(<IntroFilm />);
    await userEvent.click(button("Passer"));
    expect(film()).toBeNull();
    expect(pause).toHaveBeenCalled();
    expect(document.documentElement.style.overflow).toBe("");

    // Another visit: a new page, the same browser
    view.unmount();
    delete document.documentElement.dataset.introFilm;
    render(<IntroFilm />);
    expect(film()).toBeNull();
    // No video element, so no download
    expect(document.querySelector("video")).toBeNull();
  });

  it("closes even when the browser pauses the closing animation", async () => {
    const animate = jest.fn(() => ({}) as Animation);
    HTMLDialogElement.prototype.animate = animate;
    try {
      render(<IntroFilm />);
      await userEvent.click(button("Passer"));
      expect(animate).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(film()).toBeNull());
    } finally {
      delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>)
        .animate;
    }
  });

  it("closes with Escape", async () => {
    render(<IntroFilm />);
    await userEvent.keyboard("{Escape}");
    expect(film()).toBeNull();
    expect(localStorage.getItem("oc-intro-film")).toBe("seen");
  });

  it("closes by itself at the end", () => {
    render(<IntroFilm />);
    fireEvent.ended(video());
    expect(film()).toBeNull();
    expect(localStorage.getItem("oc-intro-film")).toBe("seen");
  });

  it("turns the sound on and off", async () => {
    render(<IntroFilm />);
    await userEvent.click(button("Activer le son"));
    expect(video().muted).toBe(false);
    await userEvent.click(button("Couper le son"));
    expect(video().muted).toBe(true);
  });

  it("turns the sound on and off with a click on the film", async () => {
    render(<IntroFilm />);
    await userEvent.click(video());
    expect(video().muted).toBe(false);
    expect(film()).not.toBeNull();
    await userEvent.click(video());
    expect(video().muted).toBe(true);
  });

  it("plays with a click on a film that waits", async () => {
    reduceMotion(true);
    render(<IntroFilm />);
    await userEvent.click(video());
    expect(play).toHaveBeenCalledTimes(1);
    expect(video().muted).toBe(true);
    expect(document.activeElement).toBe(button("Passer"));
  });

  it("waits for the user with reduced motion", async () => {
    reduceMotion(true);
    const { container } = render(<IntroFilm />);
    expect(play).not.toHaveBeenCalled();
    expect(video().preload).toBe("none");
    await expectNoAxeViolations(container);

    await userEvent.click(button("Lire le film"));
    expect(play).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button("Passer"));
    fireEvent.play(video());
    expect(screen.queryByRole("button", { name: "Lire le film" })).toBeNull();
  });

  it("offers to play when the browser blocks autoplay", async () => {
    play.mockRejectedValueOnce(new Error("NotAllowedError"));
    render(<IntroFilm />);
    await waitFor(() => button("Lire le film"));
  });

  it("leaves the page alone when the film cannot load", () => {
    render(<IntroFilm />);
    fireEvent.error(video());
    expect(film()).toBeNull();
    // Not seen: the next visit tries again
    expect(localStorage.getItem("oc-intro-film")).toBeNull();
  });

  it("still closes when the browser refuses storage", async () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    render(<IntroFilm />);
    await userEvent.click(button("Passer"));
    expect(film()).toBeNull();
  });
});
