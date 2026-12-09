import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import {
  buildSpatialWorld, distanceKm, getCellAreaKm2, getCellNeighbors
} from "./spatial-world.js";

describe("spatial world", () => {
  it("returns cardinal neighbors with horizontal wrap and polar boundaries", () => {
    expect(getCellNeighbors(0, 8, 4)).toEqual([7, 1, 8]);
    expect(getCellNeighbors(9, 8, 4)).toEqual([1, 8, 10, 17]);
    expect(() => getCellNeighbors(32, 8, 4)).toThrow(RangeError);
  });

  it("computes spherical cell areas that sum to Earth's surface area", () => {
    const width = 144;
    const height = 72;
    const area = Array.from({ length: height }, (_, row) =>
      getCellAreaKm2(row, width, height) * width
    ).reduce((sum, value) => sum + value, 0);
    expect(area).toBeGreaterThan(500_000_000);
    expect(area).toBeLessThan(520_000_000);
  });

  it("calculates short great-circle distances", () => {
    const world = generateWorld({ seed: "distance-test", width: 72, height: 36 });
    const cell = world.cells[100]!;
    expect(distanceKm(cell, cell)).toBeCloseTo(0, 8);
    expect(distanceKm(cell, world.cells[101]!)).toBeGreaterThan(0);
  });

  it("creates deterministic regional data, resource potentials and deposits", () => {
    const world = generateWorld({ seed: "spatial-determinism", width: 72, height: 36 });
    const inhabited = populateWorld(world);
    const first = buildSpatialWorld(world, inhabited);
    expect(first).toEqual(buildSpatialWorld(world, inhabited));
    expect(first.cells).toHaveLength(world.cells.length);
    expect(first.resourcePotentials.length).toBeGreaterThan(0);
    expect(first.resourceDeposits.length).toBeGreaterThan(0);
    expect(first.resourcePotentials.every((entry) =>
      entry.values.fossilFuels >= 0 && entry.values.fossilFuels <= 1
    )).toBe(true);
    expect(first.resourcePotentials.some((entry) => entry.values.fossilFuels > 0)).toBe(true);
    expect(first.resourceDeposits.some((deposit) => deposit.type === "fossilFuels")).toBe(true);
    for (const cell of first.cells) {
      expect(cell.neighborIds.length).toBeGreaterThanOrEqual(3);
      expect(cell.neighborIds.length).toBeLessThanOrEqual(4);
      expect(cell.areaKm2).toBeGreaterThan(0);
    }
    for (const deposit of first.resourceDeposits) {
      expect(deposit.abundance).toBeGreaterThanOrEqual(0.68);
      expect(deposit.abundance).toBeLessThanOrEqual(1);
    }
  });

  it("connects settlements to their capitals using land-only adjacent paths", () => {
    const world = generateWorld({ seed: "corridor-test", width: 72, height: 36 });
    const inhabited = populateWorld(world);
    const spatial = buildSpatialWorld(world, inhabited);
    const land = new Set(world.cells.filter((cell) => cell.biome !== "ocean").map((cell) => cell.id));
    const settlements = new Map(inhabited.settlements.map((entry) => [entry.id, entry]));
    expect(spatial.movementCorridors.length).toBeGreaterThan(0);
    for (const corridor of spatial.movementCorridors) {
      expect(corridor.cellIds.length).toBeGreaterThan(1);
      expect(corridor.cellIds.every((id) => land.has(id))).toBe(true);
      expect(corridor.cellIds[0]).toBe(settlements.get(corridor.fromSettlementId)!.cellId);
      expect(corridor.cellIds.at(-1)).toBe(settlements.get(corridor.toSettlementId)!.cellId);
      for (let index = 1; index < corridor.cellIds.length; index += 1) {
        expect(getCellNeighbors(corridor.cellIds[index - 1]!, 72, 36))
          .toContain(corridor.cellIds[index]);
      }
    }
  });

  it("rejects mismatched geographic and inhabited seeds", () => {
    const world = generateWorld({ seed: "spatial-a", width: 72, height: 36 });
    const other = populateWorld(generateWorld({ seed: "spatial-b", width: 72, height: 36 }));
    expect(() => buildSpatialWorld(world, other)).toThrow(/same seed/);
  });
});
