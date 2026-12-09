import { describe, expect, it } from "vitest";
import { populateWorld } from "./inhabited-world.js";
import { generateWorld } from "./world-generator.js";
import { buildSpatialWorld } from "./spatial-world.js";
import { applyAnnualPopulationGrowth, closeMonthlyBudgets, initializeStateEconomies } from "./state-economy.js";

describe("state economy and population", () => {
  const inhabited = populateWorld(generateWorld({ seed: "economy-test" }));
  it("creates reproducible, finite state budgets", () => {
    const a = initializeStateEconomies(inhabited);
    const b = initializeStateEconomies(inhabited);
    expect(a).toEqual(b);
    expect(a).toHaveLength(inhabited.states.length);
    for (const state of a) {
      expect(state.annualGDP).toBeGreaterThan(0);
      expect(state.treasury).toBeGreaterThanOrEqual(0);
      expect(state.taxRate).toBeGreaterThan(0);
      expect(state.publicSpendingRate).toBeGreaterThan(0);
    }
  });

  it("derives distinct productive sector accounts from each state's territory", () => {
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const economies = initializeStateEconomies(inhabited, spatial);
    expect(economies).toHaveLength(inhabited.states.length);
    for (const economy of economies) {
      expect(economy.sectors).toHaveLength(5);
      expect(economy.sectors!.map((sector) => sector.sector).sort()).toEqual([
        "agriculture", "energy", "forestry", "fossilEnergy", "mining"
      ]);
      for (const sector of economy.sectors!) {
        expect(sector.capacity).toBeGreaterThanOrEqual(0);
        expect(sector.capacity).toBeLessThanOrEqual(100);
        expect(sector.development).toBeGreaterThanOrEqual(0);
        expect(sector.development).toBeLessThanOrEqual(100);
        expect(sector.annualOutput).toBeGreaterThanOrEqual(0);
        expect(sector.estimatedWorkers).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(sector.estimatedWorkers)).toBe(true);
      }
    }
    expect(economies.some((economy) => new Set(economy.sectors!.map((sector) => sector.capacity)).size > 1)).toBe(true);
  });

  it("estimates domestic energy demand, production and trade exposure consistently", () => {
    const world = generateWorld({ seed: "energy-account-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const economies = initializeStateEconomies(inhabited, spatial);

    for (const economy of economies) {
      const demand = Math.round(economy.annualGDP * 0.025);
      const production = Math.round(economy.sectors!
        .filter((sector) => sector.sector === "energy" || sector.sector === "fossilEnergy")
        .reduce((sum, sector) => sum + sector.annualOutput, 0));
      expect(economy.annualEnergyDemand).toBe(demand);
      expect(economy.annualEnergyProduction).toBe(production);
      expect(economy.energyImportRequirement).toBe(Math.max(0, demand - production));
      expect(economy.energyExportPotential).toBe(Math.max(0, production - demand));
      expect(economy.energyImportRequirement! * economy.energyExportPotential!).toBe(0);
    }

    const updated = closeMonthlyBudgets(inhabited, economies).economies;
    for (const economy of updated) {
      const demand = Math.round(economy.annualGDP * 0.025);
      const production = Math.round(economy.sectors!
        .filter((sector) => sector.sector === "energy" || sector.sector === "fossilEnergy")
        .reduce((sum, sector) => sum + sector.annualOutput, 0));
      expect(economy.annualEnergyDemand).toBe(demand);
      expect(economy.annualEnergyProduction).toBe(production);
      expect(economy.energyImportRequirement).toBe(Math.max(0, demand - production));
      expect(economy.energyExportPotential).toBe(Math.max(0, production - demand));
    }
  });

  it("reduces productivity gradually when domestic energy supply cannot meet demand", () => {
    const base = initializeStateEconomies(inhabited, buildSpatialWorld(
      generateWorld({ seed: "energy-shortage-test" }), inhabited
    ));
    const energyConstrained = base.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.map((sector) =>
        sector.sector === "energy" || sector.sector === "fossilEnergy"
          ? { ...sector, annualOutput: 0 }
          : sector
      )
    }));
    const normalUpdate = closeMonthlyBudgets(inhabited, base);
    const constrainedUpdate = closeMonthlyBudgets(inhabited, energyConstrained);

    for (let index = 0; index < base.length; index += 1) {
      expect(constrainedUpdate.economies[index]!.gdpPerCapita)
        .toBeLessThan(normalUpdate.economies[index]!.gdpPerCapita);
    }
  });

  it("weights natural sector potential by the real area of territorial cells", () => {
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const firstState = inhabited.states[0]!;
    const owned = new Set(firstState.sovereignCellIds);
    const values = spatial.resourcePotentials.map((entry) => ({
      ...entry,
      values: { ...entry.values, food: entry.cellId / Math.max(1, world.cells.length - 1) }
    }));
    const areas = spatial.cells.map((entry) => ({
      ...entry,
      areaKm2: owned.has(entry.cellId) && entry.cellId === firstState.sovereignCellIds[0]
        ? entry.areaKm2 * 100
        : entry.areaKm2
    }));
    const weightedSpatial = { ...spatial, resourcePotentials: values, cells: areas };
    const economy = initializeStateEconomies(inhabited, weightedSpatial)
      .find((entry) => entry.stateId === firstState.id)!;
    const agriculture = economy.sectors!.find((entry) => entry.sector === "agriculture")!;
    const ownedValues = values.filter((entry) => owned.has(entry.cellId));
    const areaById = new Map(areas.map((entry) => [entry.cellId, entry.areaKm2]));
    const totalArea = ownedValues.reduce((sum, entry) => sum + areaById.get(entry.cellId)!, 0);
    const expected = Math.round(ownedValues.reduce(
      (sum, entry) => sum + entry.values.food * areaById.get(entry.cellId)!,
      0
    ) / totalArea * 100);
    const unweighted = Math.round(ownedValues.reduce((sum, entry) => sum + entry.values.food, 0)
      / ownedValues.length * 100);

    expect(agriculture.capacity).toBe(expected);
    expect(agriculture.capacity).not.toBe(unweighted);
  });

  it("grows populations annually without losing people to rounding", () => {
    const economies = initializeStateEconomies(inhabited);
    const result = applyAnnualPopulationGrowth(inhabited, economies);
    expect(result.inhabited.totalPopulation).toBeGreaterThan(inhabited.totalPopulation);
    expect(result.inhabited.totalPopulation).toBe(result.inhabited.states.reduce((sum, state) => sum + state.population, 0));
    for (const state of result.inhabited.states) {
      const settlementTotal = result.inhabited.settlements.filter((entry) => entry.stateId === state.id).reduce((sum, entry) => sum + entry.population, 0);
      expect(settlementTotal).toBe(state.population);
    }
  });

  it("turns infrastructure and balanced regulation into gradual productivity gains", () => {
    const base = initializeStateEconomies(inhabited);
    const infrastructureOnly = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 100 }
    }));
    const balancedRegulationOnly = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 50, infrastructure: 0 }
    }));
    const baselineResult = closeMonthlyBudgets(inhabited, base);
    const infrastructureResult = closeMonthlyBudgets(inhabited, infrastructureOnly);
    const regulationResult = closeMonthlyBudgets(inhabited, balancedRegulationOnly);

    for (let index = 0; index < base.length; index += 1) {
      const baseline = baselineResult.economies[index]!;
      const infrastructure = infrastructureResult.economies[index]!;
      const regulation = regulationResult.economies[index]!;
      expect(infrastructure.gdpPerCapita).toBeGreaterThan(baseline.gdpPerCapita);
      expect(regulation.gdpPerCapita).toBeGreaterThan(baseline.gdpPerCapita);
      expect(infrastructure.gdpPerCapita / base[index]!.gdpPerCapita).toBeLessThan(1.001);
      expect(regulation.gdpPerCapita / base[index]!.gdpPerCapita).toBeLessThan(1.001);
    }
  });


  it("makes infrastructure returns depend on the state's real corridor network", () => {
    const base = initializeStateEconomies(inhabited);
    const invested = base.map((economy) => ({
      ...economy,
      policyImplementation: { socialProtection: 0, defense: 0, economicRegulation: 0, infrastructure: 100 }
    }));
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const withoutGeography = closeMonthlyBudgets(inhabited, invested);
    const withGeography = closeMonthlyBudgets(inhabited, invested, spatial);

    for (let index = 0; index < invested.length; index += 1) {
      const plain = withoutGeography.economies[index]!;
      const connected = withGeography.economies[index]!;
      expect(connected.gdpPerCapita).toBeGreaterThanOrEqual(plain.gdpPerCapita);
      expect(connected.gdpPerCapita).toBeLessThan(invested[index]!.gdpPerCapita * 1.001);
    }
    expect(withGeography.economies).toHaveLength(inhabited.states.length);
  });

  it("estimates direct sector employment consistently with productive output", () => {
    const economies = initializeStateEconomies(inhabited, buildSpatialWorld(
      generateWorld({ seed: "economy-test" }), inhabited
    ));
    for (const economy of economies) {
      for (const sector of economy.sectors ?? []) {
        expect(sector.estimatedWorkers).toBe(Math.round(
          sector.annualOutput / ({
            agriculture: 24_000,
            forestry: 31_000,
            mining: 58_000,
            energy: 72_000,
            fossilEnergy: 76_000
          }[sector.sector])
        ));
      }
    }
    const updated = closeMonthlyBudgets(inhabited, economies).economies;
    for (let index = 0; index < economies.length; index += 1) {
      for (const sector of economies[index]!.sectors ?? []) {
        const next = updated[index]!.sectors?.find((entry) => entry.sector === sector.sector);
        expect(next?.estimatedWorkers).toBe(Math.round(
          (next?.annualOutput ?? 0) / ({
            agriculture: 24_000,
            forestry: 31_000,
            mining: 58_000,
            energy: 72_000,
            fossilEnergy: 76_000
          }[sector.sector])
        ));
      }
    }
  });

  it("makes sector output respond to infrastructure and regulatory execution", () => {
    const base = initializeStateEconomies(inhabited, buildSpatialWorld(
      generateWorld({ seed: "economy-test" }), inhabited
    ));
    const baseline = closeMonthlyBudgets(inhabited, base);
    const policyDriven = closeMonthlyBudgets(inhabited, base.map((economy) => ({
      ...economy,
      policyImplementation: {
        socialProtection: 0,
        defense: 0,
        economicRegulation: 100,
        infrastructure: 100
      }
    })), buildSpatialWorld(generateWorld({ seed: "economy-test" }), inhabited));

    for (let index = 0; index < base.length; index += 1) {
      const before = baseline.economies[index]!;
      const after = policyDriven.economies[index]!;
      for (const sector of before.sectors ?? []) {
        const updated = after.sectors?.find((entry) => entry.sector === sector.sector);
        expect(updated).toBeDefined();
        expect(updated!.annualOutput).toBeGreaterThanOrEqual(sector.annualOutput);
      }
      const miningBefore = before.sectors?.find((entry) => entry.sector === "mining")?.annualOutput ?? 0;
      const miningAfter = after.sectors?.find((entry) => entry.sector === "mining")?.annualOutput ?? 0;
      const agricultureBefore = before.sectors?.find((entry) => entry.sector === "agriculture")?.annualOutput ?? 0;
      const agricultureAfter = after.sectors?.find((entry) => entry.sector === "agriculture")?.annualOutput ?? 0;
      if (miningBefore > 0 && agricultureBefore > 0) {
        expect((miningAfter / miningBefore)).toBeGreaterThanOrEqual(agricultureAfter / agricultureBefore);
      }
    }
  });


  it("separates natural potential from developed productive capacity", () => {
    const world = generateWorld({ seed: "economy-test" });
    const spatial = buildSpatialWorld(world, inhabited);
    const base = initializeStateEconomies(inhabited, spatial);
    const invested = closeMonthlyBudgets(inhabited, base.map((economy) => ({
      ...economy,
      policyImplementation: {
        socialProtection: 0,
        defense: 0,
        economicRegulation: 100,
        infrastructure: 100
      }
    })), spatial);
    for (let index = 0; index < base.length; index += 1) {
      for (const sector of base[index]!.sectors ?? []) {
        const next = invested.economies[index]!.sectors?.find((entry) => entry.sector === sector.sector)!;
        expect(next.capacity).toBe(sector.capacity);
        expect(next.development).toBeGreaterThan(sector.development ?? 0);
        expect(next.development).toBeLessThanOrEqual(100);
        expect(next.annualOutput).toBeGreaterThan(sector.annualOutput);
      }
    }
  });

  it("preserves legacy sector output when development data is first inferred", () => {
    const base = initializeStateEconomies(inhabited, buildSpatialWorld(
      generateWorld({ seed: "economy-test" }), inhabited
    ));
    const legacy = base.map((economy) => ({
      ...economy,
      // This fixture starts from initialized economies, which always have sectors.
      // Keep the property present to satisfy exactOptionalPropertyTypes.
      sectors: economy.sectors!.map(({ development: _development, ...sector }) => sector)
    }));
    const updated = closeMonthlyBudgets(inhabited, legacy).economies;
    for (let index = 0; index < legacy.length; index += 1) {
      for (const sector of legacy[index]!.sectors ?? []) {
        const next = updated[index]!.sectors?.find((entry) => entry.sector === sector.sector)!;
        expect(next.annualOutput).toBe(sector.annualOutput);
        expect(next.development).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("closes monthly budgets and records deficits or surpluses", () => {
    const economies = initializeStateEconomies(inhabited);
    const result = closeMonthlyBudgets(inhabited, economies);
    expect(result.economies).toHaveLength(inhabited.states.length);
    for (const state of result.economies) {
      expect(state.annualGDP).toBe(state.gdpPerCapita * inhabited.states.find((entry) => entry.id === state.stateId)!.population);
      expect(state.treasury).toBeGreaterThanOrEqual(0);
      expect(state.debt).toBeGreaterThanOrEqual(0);
    }
  });
});
