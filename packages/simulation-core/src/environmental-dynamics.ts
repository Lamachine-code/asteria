import type { InhabitedWorld } from "./inhabited-world.js";
import type { SpatialWorld } from "./spatial-world.js";
import type { StateEconomy } from "./state-economy.js";
import type { GeneratedWorld } from "./world.js";

export interface CellEnvironmentalCondition {
  readonly cellId: number;
  /** Current forest cover relative to the cell's natural timber potential, 0..100. */
  readonly forestCover: number;
}

export function initializeEnvironmentalConditions(
  world: GeneratedWorld,
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const timberByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber])
  );
  return world.cells.map((cell) => ({
    cellId: cell.id,
    forestCover: (timberByCell.get(cell.id) ?? 0) * 100
  }));
}

/**
 * Updates forest stocks once per simulation month.
 * Natural timber potential remains geographic and static; forest cover is the
 * renewable stock that can be depleted by forestry and recover toward that limit.
 */
export function updateEnvironmentalConditions(
  conditions: readonly CellEnvironmentalCondition[],
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber * 100])
  );
  const ownerByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
  }
  const forestryByState = new Map<string, number>();
  for (const economy of economies) {
    const forestry = economy.sectors?.find((sector) => sector.sector === "forestry");
    forestryByState.set(economy.stateId, Math.max(0, Math.min(100, forestry?.development ?? 0)) / 100);
  }
  const cellsById = new Map(world.cells.map((cell) => [cell.id, cell]));

  return conditions.map((condition) => {
    const cell = cellsById.get(condition.cellId);
    const naturalPotential = potentialByCell.get(condition.cellId) ?? 0;
    if (!cell || naturalPotential <= 0) {
      return { ...condition, forestCover: 0 };
    }
    const owner = ownerByCell.get(condition.cellId);
    const development = owner ? forestryByState.get(owner) ?? 0 : 0;
    // Moist, warm conditions regenerate forests faster. Regrowth slows as the
    // stock approaches its geographic potential.
    const climateFactor = Math.max(0.25, Math.min(1.25,
      0.45 + cell.moisture * 0.55 + cell.temperature * 0.25
    ));
    const regeneration = (naturalPotential - condition.forestCover) * 0.008 * climateFactor;
    // This is a conservative pressure proxy, not a physical timber-volume model.
    const extraction = condition.forestCover * development * 0.0012;
    const forestCover = Math.max(0, Math.min(naturalPotential,
      condition.forestCover + regeneration - extraction
    ));
    return {
      cellId: condition.cellId,
      forestCover: Math.min(naturalPotential, Math.max(0, Math.round(forestCover * 100) / 100))
    };
  });
}

/** Area-weighted share of natural timber potential that remains in each state. */
export function getStateForestStockRatios(
  conditions: readonly CellEnvironmentalCondition[],
  inhabited: InhabitedWorld,
  spatial: SpatialWorld
): ReadonlyMap<string, number> {
  const stockByCell = new Map(conditions.map((entry) => [entry.cellId, entry.forestCover]));
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber * 100])
  );
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  const ratios: Array<readonly [string, number]> = inhabited.states.map((state) => {
    let stockArea = 0;
    let potentialArea = 0;
    for (const cellId of state.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 1;
      if (potential <= 0 || area <= 0) continue;
      stockArea += Math.min(potential, stockByCell.get(cellId) ?? 0) * area;
      potentialArea += potential * area;
    }
    return [state.id, potentialArea > 0 ? stockArea / potentialArea : 1] as const;
  });
  return new Map(ratios);
}
