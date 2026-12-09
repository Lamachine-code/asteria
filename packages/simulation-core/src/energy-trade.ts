import type { InhabitedWorld } from "./inhabited-world.js";
import type { SpatialWorld } from "./spatial-world.js";
import type { StateEconomy } from "./state-economy.js";

export interface EnergyTradeFlow {
  readonly exporterStateId: string;
  readonly importerStateId: string;
  readonly amount: number;
  readonly borderEdges: number;
  readonly transportCapacity: number;
}

export interface EnergyTradeSettlement {
  readonly economies: readonly StateEconomy[];
  readonly flows: readonly EnergyTradeFlow[];
}

/**
 * Settles a monthly-style snapshot of cross-border energy exchanges.
 * Values remain abstract economic proxies. Only land-neighbouring states can
 * trade in this first model; border length determines a bounded transport cap.
 */
export function settleInternationalEnergyTrade(
  inhabited: InhabitedWorld,
  spatial: SpatialWorld,
  economies: readonly StateEconomy[]
): EnergyTradeSettlement {
  const stateByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) stateByCell.set(cellId, state.id);
  }

  const borderCounts = new Map<string, number>();
  const pairKey = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;
  for (const cell of spatial.cells) {
    const owner = stateByCell.get(cell.cellId);
    if (!owner) continue;
    for (const neighborId of cell.neighborIds) {
      // Each undirected cell border is counted once.
      if (cell.cellId >= neighborId) continue;
      const neighborOwner = stateByCell.get(neighborId);
      if (!neighborOwner || neighborOwner === owner) continue;
      const key = pairKey(owner, neighborOwner);
      borderCounts.set(key, (borderCounts.get(key) ?? 0) + 1);
    }
  }

  const economyByState = new Map(economies.map((entry) => [entry.stateId, entry]));
  const remainingSurplus = new Map<string, number>();
  const remainingDeficit = new Map<string, number>();
  const imports = new Map<string, number>();
  const exports = new Map<string, number>();
  const partners = new Map<string, Set<string>>();
  for (const economy of economies) {
    const demand = economy.annualEnergyDemand ?? 0;
    const production = economy.annualEnergyProduction ?? 0;
    remainingSurplus.set(economy.stateId, Math.max(0, production - demand));
    remainingDeficit.set(economy.stateId, Math.max(0, demand - production));
    imports.set(economy.stateId, 0);
    exports.set(economy.stateId, 0);
    partners.set(economy.stateId, new Set());
  }

  const borders = [...borderCounts.entries()]
    .map(([key, borderEdges]) => {
      const [a, b] = key.split("|");
      return { a: a!, b: b!, borderEdges };
    })
    .sort((left, right) => right.borderEdges - left.borderEdges
      || left.a.localeCompare(right.a) || left.b.localeCompare(right.b));
  const flows: EnergyTradeFlow[] = [];
  for (const border of borders) {
    const a = economyByState.get(border.a);
    const b = economyByState.get(border.b);
    if (!a || !b) continue;
    const smallerDemand = Math.min(a.annualEnergyDemand ?? 0, b.annualEnergyDemand ?? 0);
    const capacityRatio = Math.min(0.2, 0.025 * Math.sqrt(border.borderEdges));
    const transportCapacity = Math.round(smallerDemand * capacityRatio);
    let exporterId: string | null = null;
    let importerId: string | null = null;
    if ((remainingSurplus.get(border.a) ?? 0) > 0 && (remainingDeficit.get(border.b) ?? 0) > 0) {
      exporterId = border.a; importerId = border.b;
    } else if ((remainingSurplus.get(border.b) ?? 0) > 0 && (remainingDeficit.get(border.a) ?? 0) > 0) {
      exporterId = border.b; importerId = border.a;
    }
    if (!exporterId || !importerId || transportCapacity <= 0) continue;
    const amount = Math.min(
      transportCapacity,
      remainingSurplus.get(exporterId) ?? 0,
      remainingDeficit.get(importerId) ?? 0
    );
    if (amount <= 0) continue;
    remainingSurplus.set(exporterId, (remainingSurplus.get(exporterId) ?? 0) - amount);
    remainingDeficit.set(importerId, (remainingDeficit.get(importerId) ?? 0) - amount);
    exports.set(exporterId, (exports.get(exporterId) ?? 0) + amount);
    imports.set(importerId, (imports.get(importerId) ?? 0) + amount);
    partners.get(exporterId)?.add(importerId);
    partners.get(importerId)?.add(exporterId);
    flows.push({ exporterStateId: exporterId, importerStateId: importerId, amount, borderEdges: border.borderEdges, transportCapacity });
  }

  const updated = economies.map((economy) => {
    const demand = economy.annualEnergyDemand ?? 0;
    const imported = imports.get(economy.stateId) ?? 0;
    const exported = exports.get(economy.stateId) ?? 0;
    const unmetEnergyDemand = Math.max(0, (remainingDeficit.get(economy.stateId) ?? 0));
    return {
      ...economy,
      annualEnergyImports: imported,
      annualEnergyExports: exported,
      unmetEnergyDemand,
      energyImportDependency: demand > 0 ? imported / demand : 0,
      energyTradePartners: partners.get(economy.stateId)?.size ?? 0
    };
  });
  return { economies: updated, flows };
}
