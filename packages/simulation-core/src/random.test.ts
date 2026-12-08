import { describe, expect, it } from "vitest";
import { SeededRandom } from "./random.js";

describe("SeededRandom", () => {
  it("reproduces the same sequence for the same seed", () => {
    const first = new SeededRandom("same-world");
    const second = new SeededRandom("same-world");
    expect(Array.from({ length: 20 }, () => first.next()))
      .toEqual(Array.from({ length: 20 }, () => second.next()));
  });

  it("produces different sequences for different seeds", () => {
    expect(new SeededRandom("alpha").next()).not.toBe(new SeededRandom("beta").next());
  });

  it("can restore its state", () => {
    const random = new SeededRandom("save-test");
    random.next();
    const savedState = random.getState();
    const expectedNext = random.next();
    random.setState(savedState);
    expect(random.next()).toBe(expectedNext);
  });
});
