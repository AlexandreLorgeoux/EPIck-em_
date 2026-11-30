import { describe, expect, it } from "@jest/globals";
import { formatInZone, fromZonedInput, toZonedInput, zoneName } from "./zoned";

describe("times in the tournament's zone", () => {
  it("reads a typed time in the zone, winter and summer", () => {
    expect(fromZonedInput("2026-12-05T14:00", "Europe/Paris")).toBe(
      "2026-12-05T13:00:00.000Z",
    );
    expect(fromZonedInput("2027-07-05T14:00", "Europe/Paris")).toBe(
      "2027-07-05T12:00:00.000Z",
    );
    expect(fromZonedInput("2026-12-05T14:00", "America/New_York")).toBe(
      "2026-12-05T19:00:00.000Z",
    );
  });

  it("uses the offset of the day itself, on the night summer time starts", () => {
    // Paris moves to summer time at 01:00 UTC that night: 01:30 is still
    // winter time, while the same clock read as UTC would already be summer
    expect(fromZonedInput("2027-03-28T01:30", "Europe/Paris")).toBe(
      "2027-03-28T00:30:00.000Z",
    );
  });

  it("gives back what was typed, whatever the browser's zone", () => {
    for (const value of ["2026-12-05T14:00", "2027-03-28T03:30"]) {
      const instant = fromZonedInput(value, "Europe/Paris")!;
      expect(toZonedInput(instant, "Europe/Paris")).toBe(value);
    }
  });

  it("refuses an incomplete value", () => {
    expect(fromZonedInput("", "Europe/Paris")).toBeNull();
    expect(fromZonedInput("2026-12-05", "Europe/Paris")).toBeNull();
  });

  it("shows a time in the zone, and names the zone by its place", () => {
    expect(formatInZone("2026-12-05T13:00:00Z", "Europe/Paris")).toBe(
      "sam. 5 déc., 14:00",
    );
    expect(zoneName("America/New_York")).toBe("New York");
  });
});
