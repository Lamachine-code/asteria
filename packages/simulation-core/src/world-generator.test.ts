import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";

describe("generateWorld", () => {
  it("generates identical geography for the same seed and config", () => {
    const a = generateWorld({ seed: "test-world", width: 48, height: 24 });
    const b = generateWorld({ seed: "test-world", width: 48, height: 24 });
    expect(a.cells).toEqual(b.cells);
    expect(a.plates).toEqual(b.plates);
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
      expect(["continental", "oceanic"]).toContain(cell.crust);
      expect(cell.plateId).toBeGreaterThanOrEqual(0);
      expect(cell.plateId).toBeLessThan(world.plates.length);
      expect(cell.tectonicStress).toBeGreaterThanOrEqual(0);
      expect(cell.tectonicStress).toBeLessThanOrEqual(1);
    }
    expect(world.summary.landFraction + world.summary.oceanFraction).toBeCloseTo(1);
    expect(world.plates).toHaveLength(world.config.plateCount);
    expect(world.summary.boundaryCounts.none).toBeGreaterThan(0);
  });

  it("models crust independently from tectonic plate ownership", () => {
    const world = generateWorld({ seed: "independent-crust", width: 96, height: 48 });
    const crustsByPlate = new Map<number, Set<string>>();
    let continentalArea = 0;
    let totalArea = 0;
    for (const cell of world.cells) {
      const crusts = crustsByPlate.get(cell.plateId) ?? new Set<string>();
      crusts.add(cell.crust);
      crustsByPlate.set(cell.plateId, crusts);
      totalArea += cell.areaWeight;
      if (cell.crust === "continental") continentalArea += cell.areaWeight;
    }
    expect([...crustsByPlate.values()].some((crusts) => crusts.size === 2)).toBe(true);
    expect(continentalArea / totalArea).toBeGreaterThan(0.39);
    expect(continentalArea / totalArea).toBeLessThan(0.45);
  });

  it("allows submerged continental crust and emergent oceanic crust", () => {
    const world = generateWorld({ seed: "coastline-emergence", width: 96, height: 48 });
    const submergedContinental = world.cells.filter(
      (cell) => cell.crust === "continental" && cell.elevation <= world.config.seaLevel
    );
    const emergentOceanic = world.cells.filter(
      (cell) => cell.crust === "oceanic" && cell.elevation > world.config.seaLevel
    );
    expect(submergedContinental.length).toBeGreaterThan(0);
    expect(emergentOceanic.length).toBeGreaterThan(0);
  });

  it("rejects invalid dimensions", () => {
    expect(() => generateWorld({ seed: "bad", width: 2 })).toThrow(RangeError);
  });

  it("rejects an invalid plate count", () => {
    expect(() => generateWorld({ seed: "bad", plateCount: 2 })).toThrow(RangeError);
  });

  it("keeps land coverage within a plausible range across different seeds", () => {
    const seeds = [
      "asteria-demo", "continental-masses", "coverage-03", "coverage-04",
      "coverage-05", "coverage-06", "coverage-07", "coverage-08"
    ];
    for (const seed of seeds) {
      const world = generateWorld({ seed, width: 96, height: 48 });
      expect(world.summary.landFraction, seed).toBeGreaterThan(0.25);
      expect(world.summary.landFraction, seed).toBeLessThan(0.60);
    }
  });

  it("keeps land coverage stable at the default map resolution", () => {
    for (const seed of ["asteria-demo", "continental-masses", "coverage-default"]) {
      const world = generateWorld({ seed });
      expect(world.summary.landFraction, seed).toBeGreaterThan(0.25);
      expect(world.summary.landFraction, seed).toBeLessThan(0.60);
    }
  });

  it("uses a consistent boundary type for cells along the same plate-pair interface", () => {
    const world = generateWorld({ seed: "boundary-consistency", width: 96, height: 48 });
    const pairTypes = new Map<string, Set<string>>();
    for (const cell of world.cells) {
      if (cell.tectonicBoundary === "none") continue;
      const x = cell.column;
      const y = cell.row;
      const neighborIds = [
        y > 0 ? world.cells[(y - 1) * world.config.width + x]!.plateId : -1,
        y + 1 < world.config.height ? world.cells[(y + 1) * world.config.width + x]!.plateId : -1,
        world.cells[y * world.config.width + ((x + world.config.width - 1) % world.config.width)]!.plateId,
        world.cells[y * world.config.width + ((x + 1) % world.config.width)]!.plateId
      ];
      const distinctOtherIds = [...new Set(neighborIds)]
        .filter((otherId) => otherId >= 0 && otherId !== cell.plateId);
      // Ignore triple-junction cells: their displayed class belongs to the
      // strongest adjacent interface, so they cannot identify one pair alone.
      if (distinctOtherIds.length !== 1) continue;
      const key = [cell.plateId, distinctOtherIds[0]!].sort((a, b) => a - b).join(":");
      const types = pairTypes.get(key) ?? new Set<string>();
      types.add(cell.tectonicBoundary);
      pairTypes.set(key, types);
    }
    for (const types of pairTypes.values()) expect(types.size).toBe(1);
  });
});
