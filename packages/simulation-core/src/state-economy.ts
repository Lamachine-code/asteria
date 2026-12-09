import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { SpatialWorld } from "./spatial-world.js";

export interface PolicyImplementationLevels {
  readonly socialProtection: number;
  readonly defense: number;
  readonly economicRegulation: number;
  readonly infrastructure: number;
}

export type EconomicSectorId = "agriculture" | "forestry" | "mining" | "energy" | "fossilEnergy";

export interface StateSectorAccount {
  readonly sector: EconomicSectorId;
  /** Relative natural resource potential of the state's territory, area-weighted and normalized to 0..100. */
  readonly capacity: number;
  /** Share of natural potential currently developed for production, 0..100. Optional in legacy saves. */
  readonly development?: number;
  /** Annual output proxy in credits; not a market price or physical quantity. */
  readonly annualOutput: number;
  /** Estimated direct workers required by this sector; excludes indirect and service jobs. */
  readonly estimatedWorkers?: number;
}

export interface StateEconomy {
  readonly stateId: string;
  /** Optional for compatibility with saves created before sector accounts existed. */
  readonly sectors?: readonly StateSectorAccount[];
  /** Annual domestic energy demand, expressed as an abstract credit-value proxy. */
  readonly annualEnergyDemand?: number;
  /** Annual domestic energy output, expressed in the same abstract proxy. */
  readonly annualEnergyProduction?: number;
  /** Uncovered demand before any international trade is modelled. */
  readonly energyImportRequirement?: number;
  /** Domestic output above demand, potentially available for export. */
  readonly energyExportPotential?: number;
  /** Energy received from neighbouring states, in the same abstract value proxy. */
  readonly annualEnergyImports?: number;
  /** Energy delivered to neighbouring states, in the same abstract value proxy. */
  readonly annualEnergyExports?: number;
  /** Demand still unmet after cross-border exchanges. */
  readonly unmetEnergyDemand?: number;
  /** Share of domestic demand covered by imports, 0..1. */
  readonly energyImportDependency?: number;
  readonly energyTradePartners?: number;
  /** Actual execution of non-fiscal government commitments, 0..100. */
  readonly policyImplementation?: PolicyImplementationLevels;
  readonly gdpPerCapita: number;
  readonly annualGDP: number;
  readonly taxRate: number;
  readonly publicSpendingRate: number;
  readonly treasury: number;
  readonly debt: number;
  readonly lastMonthlyRevenue: number;
  readonly lastMonthlyExpenditure: number;
  readonly lastMonthlyBalance: number;
  readonly annualPopulationGrowthRate: number;
}

export interface EconomyUpdate {
  readonly economies: readonly StateEconomy[];
  readonly inhabited: InhabitedWorld;
  readonly budgetEvents: readonly { stateId: string; balance: number; treasury: number; debt: number }[];
  readonly populationChanges: readonly { stateId: string; before: number; after: number }[];
}

const roundMoney = (value: number) => Math.max(0, Math.round(value));

/** Energy is currently tracked as an economic-value proxy, not physical MWh. */
export function calculateEnergyAccount(annualGDP: number, sectors: readonly StateSectorAccount[] | undefined) {
  const annualEnergyDemand = roundMoney(annualGDP * 0.025);
  const annualEnergyProduction = roundMoney((sectors ?? [])
    .filter((sector) => sector.sector === "energy" || sector.sector === "fossilEnergy")
    .reduce((sum, sector) => sum + sector.annualOutput, 0));
  return {
    annualEnergyDemand,
    annualEnergyProduction,
    energyImportRequirement: Math.max(0, annualEnergyDemand - annualEnergyProduction),
    energyExportPotential: Math.max(0, annualEnergyProduction - annualEnergyDemand)
  };
}

/** Establishes a deterministic, deliberately abstract baseline economy for each state. */
export function initializeStateEconomies(world: InhabitedWorld, spatial?: SpatialWorld): readonly StateEconomy[] {
  const random = new SeededRandom(`${world.sourceSeed}:economy-v1`);
  const potentialByCell = new Map(spatial?.resourcePotentials.map((entry) => [entry.cellId, entry.values]) ?? []);
  const areaByCell = new Map(spatial?.cells.map((entry) => [entry.cellId, entry.areaKm2]) ?? []);
  const corridorsByState = new Map<string, Array<SpatialWorld["movementCorridors"][number]>>();
  for (const corridor of spatial?.movementCorridors ?? []) {
    const entries = corridorsByState.get(corridor.stateId) ?? [];
    entries.push(corridor);
    corridorsByState.set(corridor.stateId, entries);
  }
  return world.states.map((state) => {
    const gdpPerCapita = Math.round(random.range(2_800, 15_500));
    const taxRate = random.range(0.13, 0.25);
    const publicSpendingRate = random.range(0.15, 0.27);
    const annualGDP = state.population * gdpPerCapita;
    const monthlyExpenditure = annualGDP * publicSpendingRate / 12;
    const ownedCells = state.sovereignCellIds
      .map((cellId) => ({ values: potentialByCell.get(cellId), area: areaByCell.get(cellId) ?? 1 }))
      .filter((entry): entry is { values: NonNullable<typeof entry.values>; area: number } => entry.values !== undefined && entry.area > 0);
    // Grid cells shrink toward the poles. Weighting by their real spherical area
    // prevents a small high-latitude cell from counting as much land as a large one.
    const average = (key: "food" | "timber" | "minerals" | "energy" | "fossilFuels") => {
      const totalArea = ownedCells.reduce((sum, entry) => sum + entry.area, 0);
      return totalArea > 0
        ? ownedCells.reduce((sum, entry) => sum + entry.values[key] * entry.area, 0) / totalArea
        : 0;
    };
    const corridors = corridorsByState.get(state.id) ?? [];
    const meanAccessibility = corridors.length > 0
      ? corridors.reduce((sum, corridor) => sum + corridor.accessibility, 0) / corridors.length
      : 0;
    const corridorCoverage = state.sovereignCellIds.length > 1
      ? Math.min(1, corridors.length / Math.max(1, state.sovereignCellIds.length / 12))
      : 0;
    const infrastructureReadiness = spatial
      ? 0.35 + 0.65 * (meanAccessibility * 0.65 + corridorCoverage * 0.35)
      : 0.35;
    const sectorPotentials: { sector: EconomicSectorId; capacity: number; development: number }[] = [
      { sector: "agriculture", capacity: Math.round(average("food") * 100), development: 22 + infrastructureReadiness * 20 },
      { sector: "forestry", capacity: Math.round(average("timber") * 100), development: 16 + infrastructureReadiness * 14 },
      { sector: "mining", capacity: Math.round(average("minerals") * 100), development: 12 + infrastructureReadiness * 12 },
      { sector: "energy", capacity: Math.round(average("energy") * 100), development: 14 + infrastructureReadiness * 16 },
      { sector: "fossilEnergy", capacity: Math.round(average("fossilFuels") * 100), development: 8 + infrastructureReadiness * 10 }
    ];
    const outputPerWorker: Record<EconomicSectorId, number> = {
      agriculture: 24_000,
      forestry: 31_000,
      mining: 58_000,
      energy: 72_000,
      fossilEnergy: 76_000
    };
    const sectors: StateSectorAccount[] = sectorPotentials.map((sector) => {
      // Store the same development value used to calculate initial output.
      // Otherwise rounding the saved value would make the first monthly update
      // silently reduce output even when policy execution increases development.
      const development = Math.round(sector.development);
      const annualOutput = Math.round(annualGDP * 0.12 * sector.capacity / 100 * development / 100);
      return {
        ...sector,
        development,
        annualOutput,
        estimatedWorkers: Math.round(annualOutput / outputPerWorker[sector.sector])
      };
    });
    return {
      stateId: state.id,
      sectors,
      ...calculateEnergyAccount(annualGDP, sectors),
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 0 },
      gdpPerCapita,
      annualGDP,
      taxRate,
      publicSpendingRate,
      treasury: roundMoney(monthlyExpenditure * random.range(1.5, 4)),
      debt: 0,
      lastMonthlyRevenue: roundMoney(annualGDP * taxRate / 12),
      lastMonthlyExpenditure: roundMoney(monthlyExpenditure),
      lastMonthlyBalance: Math.round(annualGDP * (taxRate - publicSpendingRate) / 12),
      annualPopulationGrowthRate: random.range(0.004, 0.022)
    };
  });
}

/** Applies annual natural population growth and distributes rounding consistently across settlements. */
export function applyAnnualPopulationGrowth(
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[]
): { inhabited: InhabitedWorld; changes: readonly { stateId: string; before: number; after: number }[] } {
  const economyByState = new Map(economies.map((entry) => [entry.stateId, entry]));
  const changes: { stateId: string; before: number; after: number }[] = [];
  const settlements = inhabited.settlements.map((settlement) => ({ ...settlement }));
  const states = inhabited.states.map((state) => {
    const rate = economyByState.get(state.id)?.annualPopulationGrowthRate ?? 0;
    const before = state.population;
    const target = Math.max(before, Math.round(before * (1 + rate)));
    const members = settlements.filter((entry) => entry.stateId === state.id);
    let allocated = 0;
    for (const settlement of members) {
      const next = Math.floor(settlement.population * (1 + rate));
      const index = settlements.findIndex((entry) => entry.id === settlement.id);
      settlements[index] = { ...settlement, population: next };
      allocated += next;
    }
    let remainder = target - allocated;
    const largestFirst = members.slice().sort((a, b) => b.population - a.population || a.id.localeCompare(b.id));
    for (let index = 0; remainder > 0 && largestFirst.length > 0; index += 1) {
      const id = largestFirst[index % largestFirst.length]!.id;
      const position = settlements.findIndex((entry) => entry.id === id);
      settlements[position] = { ...settlements[position]!, population: settlements[position]!.population + 1 };
      remainder -= 1;
    }
    changes.push({ stateId: state.id, before, after: target });
    return { ...state, population: target };
  });
  return {
    inhabited: {
      ...inhabited,
      settlements,
      states,
      totalPopulation: states.reduce((sum, state) => sum + state.population, 0)
    },
    changes
  };
}

/** Closes one fiscal month. Deficits consume treasury, then increase debt; surpluses repay debt first. */
export function closeMonthlyBudgets(
  inhabited: InhabitedWorld,
  economies: readonly StateEconomy[],
  spatial?: SpatialWorld,
  forestStockRatios?: ReadonlyMap<string, number>,
  soilFertilityRatios?: ReadonlyMap<string, number>,
  mineralStockRatios?: ReadonlyMap<string, number>,
  waterAvailabilityRatios?: ReadonlyMap<string, number>,
  fossilFuelStockRatios?: ReadonlyMap<string, number>
): EconomyUpdate {
  const populationByState = new Map(inhabited.states.map((state) => [state.id, state.population]));
  const budgetEvents: { stateId: string; balance: number; treasury: number; debt: number }[] = [];
  const updated = economies.map((economy) => {
    const population = populationByState.get(economy.stateId) ?? 0;
    const implementation = economy.policyImplementation;
    const infrastructure = Math.max(0, Math.min(100, implementation?.infrastructure ?? 0)) / 100;
    const stateSettlements = inhabited.settlements.filter((settlement) => settlement.stateId === economy.stateId);
    const stateCorridors = spatial?.movementCorridors.filter((corridor) => corridor.stateId === economy.stateId) ?? [];
    const meanCorridorAccessibility = stateCorridors.length > 0
      ? stateCorridors.reduce((sum, corridor) => sum + corridor.accessibility, 0) / stateCorridors.length
      : 0;
    const corridorCoverage = stateSettlements.length > 1
      ? Math.min(1, stateCorridors.length / (stateSettlements.length - 1))
      : 0;
    const geographicReadiness = spatial
      ? 0.35 + 0.65 * (meanCorridorAccessibility * 0.65 + corridorCoverage * 0.35)
      : 0.35;
    const regulatoryExecution = Math.max(0, Math.min(100, implementation?.economicRegulation ?? 0)) / 100;
    // Infrastructure returns depend on usable links between settlements;
    // investment in isolated or rugged terrain has lower productivity effects.
    const energyAccount = calculateEnergyAccount(economy.annualGDP, economy.sectors);
    const energyShortfallRatio = energyAccount.annualEnergyDemand > 0
      ? (economy.unmetEnergyDemand ?? energyAccount.energyImportRequirement) / energyAccount.annualEnergyDemand
      : 0;
    // Persistent energy shortages constrain productive activity; the penalty
    // is deliberately gradual and smaller than the maximum infrastructure return.
    const monthlyEnergyPenalty = energyShortfallRatio * 0.00012;
    const monthlyProductivityGrowth = infrastructure * 0.00018 * geographicReadiness
      + regulatoryExecution * 0.00008 - monthlyEnergyPenalty;
    const gdpPerCapita = Math.max(1, Math.round(economy.gdpPerCapita
      * (1 + monthlyProductivityGrowth) * 1_000_000) / 1_000_000);
    const annualGDP = population * gdpPerCapita;
    const revenue = Math.round(annualGDP * economy.taxRate / 12);
    const expenditure = Math.round(annualGDP * economy.publicSpendingRate / 12);
    const balance = revenue - expenditure;
    let treasury = economy.treasury;
    let debt = economy.debt;
    if (balance < 0) {
      const deficit = -balance;
      const reserveUsed = Math.min(treasury, deficit);
      treasury -= reserveUsed;
      debt += deficit - reserveUsed;
    } else {
      const repayment = Math.min(debt, balance);
      debt -= repayment;
      treasury += balance - repayment;
    }
    const infrastructureExecution = infrastructure * geographicReadiness;
    const sectorSensitivity: Record<EconomicSectorId, { infrastructure: number; regulation: number }> = {
      agriculture: { infrastructure: 0.55, regulation: 0.15 },
      forestry: { infrastructure: 0.35, regulation: 0.10 },
      mining: { infrastructure: 0.45, regulation: 0.40 },
      energy: { infrastructure: 0.50, regulation: 0.30 },
      fossilEnergy: { infrastructure: 0.48, regulation: 0.42 }
    };
    const outputPerWorker: Record<EconomicSectorId, number> = {
      agriculture: 24_000,
      forestry: 31_000,
      mining: 58_000,
      energy: 72_000,
      fossilEnergy: 76_000
    };
    const sectors = economy.sectors?.map((sector) => {
      const sensitivity = sectorSensitivity[sector.sector];
      // Legacy saves did not store development. Infer it from their previous
      // output so the first update does not cause a discontinuous production drop.
      // Infer against the GDP being used for this update. Productivity may
      // already have shifted (for example, from an energy shortage); using the
      // previous GDP would distort the inferred development and change legacy
      // output on its first migration tick.
      const naturalOutput = annualGDP * 0.12 * sector.capacity / 100;
      const inferredDevelopment = naturalOutput > 0
        ? Math.max(0, Math.min(100, sector.annualOutput / naturalOutput * 100))
        : 0;
      const currentDevelopment = sector.development ?? inferredDevelopment;
      // Infrastructure unlocks natural potential gradually; regulation helps
      // sectors that depend more on permits, extraction standards and networks.
      const developmentGain = infrastructureExecution * sensitivity.infrastructure * 0.08
        + regulatoryExecution * sensitivity.regulation * 0.04;
      const development = Math.max(0, Math.min(100, currentDevelopment + developmentGain));
      const resourceConditionRatio = sector.sector === "forestry"
        ? Math.max(0, Math.min(1, forestStockRatios?.get(economy.stateId) ?? 1))
        : sector.sector === "agriculture"
          ? Math.max(0, Math.min(1, soilFertilityRatios?.get(economy.stateId) ?? 1))
            * Math.max(0, Math.min(1, waterAvailabilityRatios?.get(economy.stateId) ?? 1))
          : sector.sector === "mining"
            ? Math.max(0, Math.min(1, mineralStockRatios?.get(economy.stateId) ?? 1))
            : sector.sector === "fossilEnergy"
              ? Math.max(0, Math.min(1, fossilFuelStockRatios?.get(economy.stateId) ?? 1))
              : 1;
      const annualOutput = Math.round(annualGDP * 0.12 * sector.capacity / 100 * development / 100 * resourceConditionRatio);
      return {
        ...sector,
        development: Math.round(development * 100) / 100,
        annualOutput,
        ...(sector.estimatedWorkers !== undefined
          ? { estimatedWorkers: Math.round(annualOutput / outputPerWorker[sector.sector]) }
          : {})
      };
    });
    const next = {
      ...economy, ...(sectors ? { sectors } : {}),
      ...calculateEnergyAccount(annualGDP, sectors),
      gdpPerCapita, annualGDP, treasury: roundMoney(treasury), debt: roundMoney(debt),
      lastMonthlyRevenue: revenue, lastMonthlyExpenditure: expenditure, lastMonthlyBalance: balance
    };
    budgetEvents.push({ stateId: economy.stateId, balance, treasury: next.treasury, debt: next.debt });
    return next;
  });
  return { economies: updated, inhabited, budgetEvents, populationChanges: [] };
}
