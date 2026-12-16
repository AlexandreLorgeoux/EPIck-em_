/**
 * @jest-environment jsdom
 */
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react";
import { FormField, controlClass } from "./form-field";

// Every form goes through FormField: this one test guards the label, hint
// and error wiring for all of them.
describe("FormField", () => {
  it("ties the control to its label, its hint and its error", () => {
    render(
      <FormField
        label="Nom"
        hint="Entre 2 et 32 caractères."
        error="Le nom est trop court."
      >
        {(props) => <input {...props} className={controlClass} />}
      </FormField>,
    );

    const input = screen.getByLabelText("Nom");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const describedBy = input.getAttribute("aria-describedby")!.split(" ");
    expect(
      describedBy.map((id) => document.getElementById(id)?.textContent),
    ).toEqual(["Entre 2 et 32 caractères.", "Le nom est trop court."]);
  });

  it("leaves a valid control clean, and says when a field is optional", () => {
    render(
      <FormField label="Tag" optional>
        {(props) => <input {...props} />}
      </FormField>,
    );

    const input = screen.getByLabelText("Tag (facultatif)");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
    expect(input.hasAttribute("aria-describedby")).toBe(false);
  });
});
