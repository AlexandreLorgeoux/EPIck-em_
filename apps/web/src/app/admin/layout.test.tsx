/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { expectNoAxeViolations } from "@/test/axe";
import AdminLayout from "./layout";

describe("AdminLayout", () => {
  it("says in words that this is the administration, with a way back", async () => {
    const { container } = render(
      <AdminLayout params={Promise.resolve({})}>
        <h1>Équipes</h1>
      </AdminLayout>,
    );
    expect(screen.getByText("Espace administration")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Voir le site public" })
        .getAttribute("href"),
    ).toBe("/");
    await expectNoAxeViolations(container);
  });
});
