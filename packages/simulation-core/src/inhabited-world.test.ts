import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";

describe("populateWorld", () => {
  it("creates a deterministic inhabited world from a geographic seed", () => {
    const world = generateWorld({ seed: "population-test", width: 72, height: 36 });
    expect(populateWorld(world)).toEqual(populateWorld(world));
  });

  it("creates states, capitals, settlements and an initial population", () => {
    const inhabited = populateWorld(generateWorld({ seed: "political-test", width: 72, height: 36 }));
    expect(inhabited.states.length).toBeGreaterThanOrEqual(2);
    expect(inhabited.states.length).toBeLessThanOrEqual(12);
    expect(inhabited.settlements.length).toBeGreaterThanOrEqual(inhabited.states.length);
    expect(inhabited.totalPopulation).toBeGreaterThan(0);
    for (const state of inhabited.states) {
      expect(inhabited.settlements.some((s) => s.id === state.capitalSettlementId && s.type === "capital")).toBe(true);
      expect(state.sovereignCellIds.length).toBeGreaterThan(0);
      expect(state.administeredCellIds).toEqual(state.sovereignCellIds);
      expect(state.effectivelyControlledCellIds).toEqual(state.administeredCellIds);
    }
  });

  it("keeps sovereignty, administration and effective control independently represented", () => {
    const inhabited = populateWorld(generateWorld({ seed: "control-layers", width: 72, height: 36 }));
    const state = inhabited.states[0]!;
    expect(state.sovereignCellIds).not.toBe(state.administeredCellIds);
    expect(state.administeredCellIds).not.toBe(state.effectivelyControlledCellIds);
    expect(state.sovereignCellIds).toEqual(state.administeredCellIds);
  });

  it("assigns every emerged land cell to exactly one sovereign state", () => {
    const world = generateWorld({ seed: "territory-coverage", width: 72, height: 36 });
    const inhabited = populateWorld(world);
    const owned = inhabited.states.flatMap((state) => state.sovereignCellIds);
    const land = world.cells.filter((cell) => cell.biome !== "ocean").map((cell) => cell.id);
    expect([...owned].sort((a, b) => a - b)).toEqual(land.sort((a, b) => a - b));
  });

  it("derives bounded freshwater and agricultural suitability for every cell", () => {
    const inhabited = populateWorld(generateWorld({ seed: "habitability-test", width: 72, height: 36 }));
    expect(inhabited.habitability).toHaveLength(72 * 36);
    for (const cell of inhabited.habitability) {
      expect(cell.freshwater).toBeGreaterThanOrEqual(0);
      expect(cell.freshwater).toBeLessThanOrEqual(1);
      expect(cell.agriculturalSuitability).toBeGreaterThanOrEqual(0);
      expect(cell.agriculturalSuitability).toBeLessThanOrEqual(1);
    }
  });
});
