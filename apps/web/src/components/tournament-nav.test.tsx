/**
 * @jest-environment jsdom
 */
import { mockPathname } from "@/test/mock-navigation";
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { CurrentTournamentNav } from "./tournament-nav";

describe("TournamentNav", () => {
  it.each([
    ["/tournaments/coupe", "Aperçu"],
    ["/tournaments/coupe/bracket", "Arbre"],
    ["/tournaments/coupe/leaderboard", "Classement"],
  ])("on %s marks %s as the current tab", (path, tab) => {
    mockPathname.current = path;
    render(<CurrentTournamentNav slug="coupe" />);
    const nav = screen.getByRole("navigation", { name: "Tournoi" });
    const current = [...nav.querySelectorAll('[aria-current="page"]')];
    expect(current.map((link) => link.textContent)).toEqual([tab]);
  });
});
