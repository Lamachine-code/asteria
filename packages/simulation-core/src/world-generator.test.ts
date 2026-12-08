import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";

describe("generateWorld", () => {
  it("generates identical geography for the same seed and config", () => {
    const a = generateWorld({ seed: "test-world", width: 48, height: 24 });
    const b = generateWorld({ seed: "test-world", width: 48, height: 24 });
    expect(a.cells).toEqual(b.cells);
    expect(a.summary).toEqual(b.summary);
  });

  it("changes the generated world when the seed changes", () => {
    const a = generateWorld({ seed: "world-a", width: 48, height: 24 });
    const b = generateWorld({ seed: "world-b", width: 48, height: 24 });
    expect(a.cells.map((cell) => cell.elevation))
      .not.toEqual(b.cells.map((cell) => cell.elevation));
  });

  it("creates a complete grid with valid normalized environmental values", () => {
    const world = generateWorld({ seed: "invariants", width: 48, height: 24 });
    expect(world.cells).toHaveLength(48 * 24);
    for (const cell of world.cells) {
      expect(cell.elevation).toBeGreaterThanOrEqual(0);
      expect(cell.elevation).toBeLessThanOrEqual(1);
      expect(cell.temperature).toBeGreaterThanOrEqual(0);
      expect(cell.temperature).toBeLessThanOrEqual(1);
      expect(cell.moisture).toBeGreaterThanOrEqual(0);
      expect(cell.moisture).toBeLessThanOrEqual(1);
      expect(cell.latitude).toBeGreaterThan(-90);
      expect(cell.latitude).toBeLessThan(90);
      expect(cell.longitude).toBeGreaterThanOrEqual(-180);
      expect(cell.longitude).toBeLessThan(180);
    }
    expect(world.summary.landFraction + world.summary.oceanFraction).toBeCloseTo(1);
  });

  it("rejects invalid dimensions", () => {
    expect(() => generateWorld({ seed: "bad", width: 2 })).toThrow(RangeError);
  });
});
