import { describe, expect, it } from "@jest/globals";
import { bracketOf, match } from "@/test/matches";
import { mainAction, matchFeed, matchPhase, relativeTime } from "./matches";

describe("matchPhase", () => {
  it.each([
    [null, "upcoming"],
    ["started", "live"],
    ["played", "played"],
    ["teams-unknown", "waiting"],
  ] as const)("reads a match locked by %s as %s", (lock, phase) => {
    expect(matchPhase(match(1, lock))).toBe(phase);
  });

  it("sees a bye, which is never played", () => {
    const bye = match(1, "bye");
    bye.slots[1] = { ...bye.slots[1], state: "bye", team: null };
    expect(matchPhase(bye)).toBe("bye");
  });
});

describe("matchFeed", () => {
  it("puts live matches first, the next by start time, the last results", () => {
    const feed = matchFeed(
      bracketOf(
        match(1, "played"),
        match(2, "played"),
        match(3, "started"),
        match(4, null),
        match(5, null, "2026-12-07T18:00:00Z"),
        match(6, null, "2026-12-07T15:00:00Z"),
        match(7, "teams-unknown"),
      ),
    );
    expect(feed.live.map((i) => i.match.label)).toEqual(["Match 3"]);
    // Scheduled first, earliest first; unscheduled last
    expect(feed.upcoming.map((i) => i.match.label)).toEqual([
      "Match 6",
      "Match 5",
      "Match 4",
    ]);
    // The latest played first
    expect(feed.played.map((i) => i.match.label)).toEqual([
      "Match 2",
      "Match 1",
    ]);
    expect(feed.live[0].round).toBe("Finale");
  });
});

describe("mainAction", () => {
  it("follows what matters now", () => {
    expect(mainAction("finished", bracketOf(match(1, "played")))).toBe(
      "results",
    );
    expect(mainAction("running", bracketOf(match(1, "started")))).toBe("live");
    expect(mainAction("running", bracketOf(match(1, null)))).toBe("predict");
    expect(mainAction("running", bracketOf(match(1, "played")))).toBe(
      "bracket",
    );
    expect(mainAction("running", null)).toBe("bracket");
    // Open for registration, with no bracket yet
    expect(mainAction("published", null)).toBe("register");
  });
});

describe("relativeTime", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  it.each([
    ["2026-12-06T12:00:30Z", "maintenant"],
    ["2026-12-06T12:05:00Z", "dans 5 minutes"],
    ["2026-12-06T14:00:00Z", "dans 2 heures"],
    ["2026-12-06T11:00:00Z", "il y a 1 heure"],
    ["2026-12-07T12:00:00Z", "demain"],
    ["2026-12-09T12:00:00Z", "dans 3 jours"],
  ])("says %s as %s", (iso, text) => {
    expect(relativeTime(iso, now)).toBe(text);
  });
});
