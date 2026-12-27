/**
 * @jest-environment jsdom
 */
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { fakeMotion } from "@/test/motion";
import { canMove, createMotion } from "./motion";

let fake: ReturnType<typeof fakeMotion> | undefined;

afterEach(() => {
  fake?.restore();
  fake = undefined;
  document.body.innerHTML = "";
  jest.useRealTimers();
});

const element = () => document.body.appendChild(document.createElement("p"));

describe("createMotion", () => {
  it("removes what it draws even when the browser pauses animations", () => {
    jest.useFakeTimers();
    fake = fakeMotion();
    createMotion().burst(element(), 5);
    expect(fake.drawn()).toBe(5);
    expect(document.querySelectorAll('[aria-hidden="true"]')).toHaveLength(5);
    jest.advanceTimersByTime(1000);
    expect(fake.drawn()).toBe(0);
  });

  it("ends everything at once", () => {
    fake = fakeMotion();
    const motion = createMotion();
    motion.fly({ x: 0, y: 0 }, element());
    motion.ring(element(), 40, { duration: 300 });
    const { results } = fake.animate.mock;
    expect(results).toHaveLength(3);
    motion.stop();
    expect(fake.drawn()).toBe(0);
    for (const { value } of results)
      expect((value as Animation).cancel).toHaveBeenCalledTimes(1);
  });

  it("does nothing with reduced motion, or without animations", () => {
    expect(canMove()).toBe(false);
    fake = fakeMotion({ reduced: true });
    const motion = createMotion();
    motion.burst(element());
    motion.ring(element(), 40, { duration: 300 });
    motion.slide(element(), 40, true);
    expect(fake.animate).not.toHaveBeenCalled();
    expect(fake.drawn()).toBe(0);
  });
});
