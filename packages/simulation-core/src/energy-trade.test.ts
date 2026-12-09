import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { buildSpatialWorld } from "./spatial-world.js";
import { initializeStateEconomies } from "./state-economy.js";
import { settleInternationalEnergyTrade } from "./energy-trade.js";

describe("international energy trade", () => {
  const world = generateWorld({ seed: "energy-trade-test" });
  const inhabited = populateWorld(world);
  const spatial = buildSpatialWorld(world, inhabited);

  function firstLandBorder() {
    const ownerByCell = new Map<number, string>();
    for (const state of inhabited.states) {
      for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
    }
    for (const cell of spatial.cells) {
      const owner = ownerByCell.get(cell.cellId);
      if (!owner) continue;
      for (const neighborId of cell.neighborIds) {
        const neighbor = ownerByCell.get(neighborId);
        if (neighbor && neighbor !== owner) return [owner, neighbor] as const;
      }
    }
    throw new Error("Expected generated states to share at least one land border");
  }

  it("transfers energy between neighbouring exporters and importers", () => {
    const [exporterId, importerId] = firstLandBorder();
    const base = initializeStateEconomies(inhabited, spatial);
    const economies = base.map((entry) => ({
      ...entry,
      annualEnergyDemand: 1_000,
      annualEnergyProduction: entry.stateId === exporterId ? 2_000 : entry.stateId === importerId ? 0 : 1_000
    }));
    const result = settleInternationalEnergyTrade(inhabited, spatial, economies);
    const flow = result.flows.find((entry) => entry.exporterStateId === exporterId && entry.importerStateId === importerId);
    expect(flow).toBeDefined();
    expect(flow!.amount).toBeGreaterThan(0);
    expect(flow!.amount).toBeLessThanOrEqual(flow!.transportCapacity);
    const exporter = result.economies.find((entry) => entry.stateId === exporterId)!;
    const importer = result.economies.find((entry) => entry.stateId === importerId)!;
    expect(exporter.annualEnergyExports).toBe(flow!.amount);
    expect(importer.annualEnergyImports).toBe(flow!.amount);
    expect(importer.unmetEnergyDemand).toBe(1_000 - flow!.amount);
    expect(exporter.energyTradePartners).toBeGreaterThan(0);
    expect(importer.energyImportDependency).toBe(flow!.amount / 1_000);
  });

  it("never creates energy or exceeds exporter surplus and importer demand", () => {
    const [exporterId, importerId] = firstLandBorder();
    const base = initializeStateEconomies(inhabited, spatial);
    const economies = base.map((entry) => ({
      ...entry,
      annualEnergyDemand: 1_000,
      annualEnergyProduction: entry.stateId === exporterId ? 1_100 : entry.stateId === importerId ? 950 : 1_000
    }));
    const result = settleInternationalEnergyTrade(inhabited, spatial, economies);
    const totalExported = result.economies.reduce((sum, entry) => sum + (entry.annualEnergyExports ?? 0), 0);
    const totalImported = result.economies.reduce((sum, entry) => sum + (entry.annualEnergyImports ?? 0), 0);
    expect(totalExported).toBe(totalImported);
    expect(totalExported).toBeLessThanOrEqual(100);
    expect(totalImported).toBeLessThanOrEqual(50);
    for (const entry of result.economies) {
      expect(entry.unmetEnergyDemand).toBeGreaterThanOrEqual(0);
      expect(entry.energyImportDependency).toBeGreaterThanOrEqual(0);
      expect(entry.energyImportDependency).toBeLessThanOrEqual(1);
    }
  });

  it("does not trade between states without a shared land border", () => {
    const [firstId, secondId] = firstLandBorder();
    const base = initializeStateEconomies(inhabited, spatial);
    const economies = base.map((entry) => ({
      ...entry,
      annualEnergyDemand: 1_000,
      annualEnergyProduction: entry.stateId === firstId ? 2_000 : entry.stateId === secondId ? 0 : 1_000
    }));
    const result = settleInternationalEnergyTrade(inhabited, spatial, economies);
    expect(result.flows.every((flow) => {
      const pair = new Set([flow.exporterStateId, flow.importerStateId]);
      return pair.has(firstId) || pair.has(secondId);
    })).toBe(true);
  });
});
