import type { InhabitedWorld } from "./inhabited-world.js";
import type { SpatialWorld } from "./spatial-world.js";
import type { StateEconomy } from "./state-economy.js";
import type { GeneratedWorld } from "./world.js";

export interface CellEnvironmentalCondition {
  readonly cellId: number;
  /** Current forest cover relative to the cell's natural timber potential, 0..100. */
  readonly forestCover: number;
  /** Current soil fertility relative to a healthy baseline, 0..100. */
  readonly soilFertility: number;
  /** Available freshwater relative to the local renewable potential, 0..100. */
  readonly waterAvailability: number;
  /** Remaining mineral deposits relative to the initial geological stock, 0..100. */
  readonly mineralStock: number;
  /** Remaining fossil-fuel deposits relative to initial geological potential, 0..100. */
  readonly fossilFuelStock: number;
}

export function initializeEnvironmentalConditions(
  world: GeneratedWorld,
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const timberByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber])
  );
  const mineralsByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.minerals])
  );
  const freshwaterByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.freshwater])
  );
  const fossilFuelByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.fossilFuels ?? 0])
  );
  return world.cells.map((cell) => ({
    cellId: cell.id,
    forestCover: (timberByCell.get(cell.id) ?? 0) * 100,
    soilFertility: cell.biome === "ocean" || cell.biome === "ice" ? 0 : 100,
    waterAvailability: (freshwaterByCell.get(cell.id) ?? 0) * 100,
    mineralStock: (mineralsByCell.get(cell.id) ?? 0) * 100,
    fossilFuelStock: (fossilFuelByCell.get(cell.id) ?? 0) * 100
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
      ...condition,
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

/**
 * Soil fertility is a renewable condition, not a geographic potential.
 * Intensive agriculture gradually depletes it; climate and lower pressure
 * allow damaged soils to recover over time.
 */
export function updateSoilFertility(
  conditions: readonly CellEnvironmentalCondition[],
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const ownerByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
  }
  const agricultureByState = new Map<string, number>();
  for (const economy of economies) {
    const agriculture = economy.sectors?.find((sector) => sector.sector === "agriculture");
    agricultureByState.set(economy.stateId, Math.max(0, Math.min(100, agriculture?.development ?? 0)) / 100);
  }
  const cellsById = new Map(world.cells.map((cell) => [cell.id, cell]));
  const foodPotentialByCell = new Map(spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.food]));
  return conditions.map((condition) => {
    const cell = cellsById.get(condition.cellId);
    if (!cell || !foodPotentialByCell.has(condition.cellId) || cell.biome === "ice") {
      return { ...condition, soilFertility: 0 };
    }
    const owner = ownerByCell.get(condition.cellId);
    const development = owner ? agricultureByState.get(owner) ?? 0 : 0;
    const climateFactor = Math.max(0.2, Math.min(1.2,
      0.35 + cell.moisture * 0.65 + (1 - Math.abs(cell.temperature - 0.55)) * 0.2
    ));
    const localAgriculturalSuitability = foodPotentialByCell.get(condition.cellId) ?? 0;
    const degradation = development * localAgriculturalSuitability * 0.055;
    const recovery = (100 - condition.soilFertility) * 0.003 * climateFactor;
    const soilFertility = Math.max(0, Math.min(100,
      condition.soilFertility - degradation + recovery
    ));
    return {
      ...condition,
      soilFertility: Math.round(soilFertility * 100) / 100
    };
  });
}

/** Area-weighted share of baseline soil fertility remaining in each state. */
export function getStateSoilFertilityRatios(
  conditions: readonly CellEnvironmentalCondition[],
  inhabited: InhabitedWorld,
  spatial: SpatialWorld
): ReadonlyMap<string, number> {
  const fertilityByCell = new Map(conditions.map((entry) => [entry.cellId, entry.soilFertility]));
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  const foodPotentialByCell = new Map(spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.food]));
  const ratios: Array<readonly [string, number]> = inhabited.states.map((state) => {
    let fertilityArea = 0;
    let suitableArea = 0;
    for (const cellId of state.sovereignCellIds) {
      const suitability = foodPotentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      const weightedArea = area * suitability;
      if (weightedArea <= 0) continue;
      fertilityArea += Math.max(0, Math.min(100, fertilityByCell.get(cellId) ?? 0)) / 100 * weightedArea;
      suitableArea += weightedArea;
    }
    return [state.id, suitableArea > 0 ? fertilityArea / suitableArea : 1] as const;
  });
  return new Map(ratios);
}



/**
 * Freshwater availability is a renewable local index, not a measured water
 * volume. Moisture replenishes it; population and irrigated agriculture create
 * gradual pressure. The index is bounded by local geographic potential.
 */
export function updateWaterAvailability(
  conditions: readonly CellEnvironmentalCondition[],
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const ownerByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
  }
  const populationDensityByState = new Map<string, number>();
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  for (const state of inhabited.states) {
    const area = state.sovereignCellIds.reduce((sum, cellId) =>
      sum + (areaByCell.get(cellId) ?? 0), 0);
    populationDensityByState.set(state.id, area > 0 ? state.population / area : 0);
  }
  const agricultureByState = new Map<string, number>();
  for (const economy of economies) {
    const agriculture = economy.sectors?.find((sector) => sector.sector === "agriculture");
    agricultureByState.set(economy.stateId, Math.max(0, Math.min(100, agriculture?.development ?? 0)) / 100);
  }
  const cellsById = new Map(world.cells.map((cell) => [cell.id, cell]));
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.freshwater * 100])
  );
  const foodPotentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.food])
  );

  return conditions.map((condition) => {
    const cell = cellsById.get(condition.cellId);
    const potential = potentialByCell.get(condition.cellId) ?? 0;
    if (!cell || cell.biome === "ocean" || cell.biome === "ice" || potential <= 0) {
      return { ...condition, waterAvailability: 0 };
    }
    const owner = ownerByCell.get(condition.cellId);
    const density = owner ? populationDensityByState.get(owner) ?? 0 : 0;
    const populationPressure = Math.max(0, Math.min(1, density / 200));
    const agriculture = owner ? agricultureByState.get(owner) ?? 0 : 0;
    const foodSuitability = foodPotentialByCell.get(condition.cellId) ?? 0;
    const climateRecharge = Math.max(0.25, Math.min(1.25, 0.3 + cell.moisture * 0.95));
    const recharge = (potential - condition.waterAvailability) * 0.015 * climateRecharge;
    const pressure = 0.00015 + populationPressure * 0.0005
      + agriculture * foodSuitability * 0.0012;
    const availability = Math.max(0, Math.min(potential,
      condition.waterAvailability + recharge - condition.waterAvailability * pressure
    ));
    return {
      ...condition,
      waterAvailability: Math.round(availability * 100) / 100
    };
  });
}

/** Area-weighted freshwater availability relative to each state's natural potential. */
export function getStateWaterAvailabilityRatios(
  conditions: readonly CellEnvironmentalCondition[],
  inhabited: InhabitedWorld,
  spatial: SpatialWorld
): ReadonlyMap<string, number> {
  const availabilityByCell = new Map(conditions.map((entry) => [entry.cellId, entry.waterAvailability]));
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.freshwater * 100])
  );
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  const ratios = inhabited.states.map((state) => {
    let availableArea = 0;
    let potentialArea = 0;
    for (const cellId of state.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      if (potential <= 0 || area <= 0) continue;
      availableArea += Math.max(0, Math.min(potential, availabilityByCell.get(cellId) ?? 0)) * area;
      potentialArea += potential * area;
    }
    return [state.id, potentialArea > 0 ? availableArea / potentialArea : 1] as const;
  });
  return new Map(ratios);
}

/**
 * Mineral deposits are finite stocks. This is an abstract relative stock, not
 * a geological reserve estimate. Extraction pressure follows mining-sector
 * development; unlike forests and soils, mineral stocks do not regenerate.
 */
export function updateMineralStocks(
  conditions: readonly CellEnvironmentalCondition[],
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const ownerByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
  }
  const miningByState = new Map<string, number>();
  for (const economy of economies) {
    const mining = economy.sectors?.find((sector) => sector.sector === "mining");
    miningByState.set(economy.stateId, Math.max(0, Math.min(100, mining?.development ?? 0)) / 100);
  }
  const mineralPotentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.minerals * 100])
  );
  const landCells = new Set(world.cells.filter((cell) => cell.biome !== "ocean").map((cell) => cell.id));
  return conditions.map((condition) => {
    const potential = mineralPotentialByCell.get(condition.cellId) ?? 0;
    if (!landCells.has(condition.cellId) || potential <= 0) {
      return { ...condition, mineralStock: 0 };
    }
    const owner = ownerByCell.get(condition.cellId);
    const development = owner ? miningByState.get(owner) ?? 0 : 0;
    // At full development, a deposit loses at most 0.08% of its remaining
    // stock per month. Extraction is deliberately gradual at this scale.
    const extraction = condition.mineralStock * development * 0.0008;
    return {
      ...condition,
      mineralStock: Math.max(0, Math.min(potential,
        Math.round((condition.mineralStock - extraction) * 100) / 100
      ))
    };
  });
}

/** State mineral stock ratio, weighted by mineral potential and real cell area. */
export function getStateMineralStockRatios(
  conditions: readonly CellEnvironmentalCondition[],
  inhabited: InhabitedWorld,
  spatial: SpatialWorld
): ReadonlyMap<string, number> {
  const stockByCell = new Map(conditions.map((entry) => [entry.cellId, entry.mineralStock]));
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.minerals * 100])
  );
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  const ratios = inhabited.states.map((state) => {
    let remainingArea = 0;
    let initialArea = 0;
    for (const cellId of state.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      if (potential <= 0 || area <= 0) continue;
      remainingArea += Math.max(0, Math.min(potential, stockByCell.get(cellId) ?? 0)) * area;
      initialArea += potential * area;
    }
    return [state.id, initialArea > 0 ? remainingArea / initialArea : 1] as const;
  });
  return new Map(ratios);
}


/**
 * Fossil fuels are finite geological stocks. The extraction rate follows the
 * dedicated fossil-energy sector; this index is not a physical reserve estimate.
 */
export function updateFossilFuelStocks(
  conditions: readonly CellEnvironmentalCondition[],
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial: SpatialWorld
): readonly CellEnvironmentalCondition[] {
  const ownerByCell = new Map<number, string>();
  for (const state of inhabited.states) {
    for (const cellId of state.sovereignCellIds) ownerByCell.set(cellId, state.id);
  }
  const extractionByState = new Map<string, number>();
  for (const economy of economies) {
    const sector = economy.sectors?.find((entry) => entry.sector === "fossilEnergy");
    extractionByState.set(economy.stateId,
      Math.max(0, Math.min(100, sector?.development ?? 0)) / 100);
  }
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, (entry.values.fossilFuels ?? 0) * 100])
  );
  const landCells = new Set(world.cells.filter((cell) => cell.biome !== "ocean").map((cell) => cell.id));
  return conditions.map((condition) => {
    const potential = potentialByCell.get(condition.cellId) ?? 0;
    if (!landCells.has(condition.cellId) || potential <= 0) {
      return { ...condition, fossilFuelStock: 0 };
    }
    const owner = ownerByCell.get(condition.cellId);
    const development = owner ? extractionByState.get(owner) ?? 0 : 0;
    const extraction = condition.fossilFuelStock * development * 0.0008;
    return {
      ...condition,
      fossilFuelStock: Math.max(0, Math.min(potential,
        Math.round((condition.fossilFuelStock - extraction) * 100) / 100
      ))
    };
  });
}

/** Area-weighted fossil-fuel stock remaining relative to each state's initial potential. */
export function getStateFossilFuelStockRatios(
  conditions: readonly CellEnvironmentalCondition[],
  inhabited: InhabitedWorld,
  spatial: SpatialWorld
): ReadonlyMap<string, number> {
  const stockByCell = new Map(conditions.map((entry) => [entry.cellId, entry.fossilFuelStock]));
  const potentialByCell = new Map(
    spatial.resourcePotentials.map((entry) => [entry.cellId, (entry.values.fossilFuels ?? 0) * 100])
  );
  const areaByCell = new Map(spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
  const ratios = inhabited.states.map((state) => {
    let remainingArea = 0;
    let initialArea = 0;
    for (const cellId of state.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      if (potential <= 0 || area <= 0) continue;
      remainingArea += Math.max(0, Math.min(potential, stockByCell.get(cellId) ?? 0)) * area;
      initialArea += potential * area;
    }
    return [state.id, initialArea > 0 ? remainingArea / initialArea : 1] as const;
  });
  return new Map(ratios);
}
