import { describe, expect, it } from "vitest";
import { createNewSimulation } from "./simulation-runtime.js";
import { closeMonthlyBudgets } from "./state-economy.js";
import {
  getStateForestStockRatios,
  getStateFossilFuelStockRatios,
  getStateMineralStockRatios,
  getStateSoilFertilityRatios,
  getStateWaterAvailabilityRatios,
  initializeEnvironmentalConditions,
  updateEnvironmentalConditions,
  updateFossilFuelStocks,
  updateMineralStocks,
  updateSoilFertility,
  updateWaterAvailability
} from "./environmental-dynamics.js";

describe("environmental dynamics", () => {
  it("initializes forest stocks from geographic timber potential", () => {
    const game = createNewSimulation("environment-initialization-test");
    const conditions = initializeEnvironmentalConditions(game.world, game.spatial);
    expect(conditions).toHaveLength(game.world.cells.length);
    expect(conditions.every((entry) => entry.forestCover >= 0 && entry.forestCover <= 100)).toBe(true);
    expect(conditions.some((entry) => entry.forestCover > 0)).toBe(true);
    expect(conditions.find((entry) => entry.cellId === game.world.cells.find((cell) => cell.biome === "ocean")?.id)?.forestCover).toBe(0);
  });

  it("depletes developed forests and allows depleted forests to regenerate", () => {
    const game = createNewSimulation("environment-change-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const state = game.inhabited.states.find((candidate) => candidate.sovereignCellIds.some((cellId) =>
      initial.some((entry) => entry.cellId === cellId && entry.forestCover > 40)
    ))!;
    const target = initial.find((entry) => state.sovereignCellIds.includes(entry.cellId) && entry.forestCover > 40)!;
    const economies = game.economies.map((economy) => economy.stateId === state.id
      ? { ...economy, sectors: economy.sectors!.map((sector) => sector.sector === "forestry"
        ? { ...sector, development: 100 }
        : sector) }
      : economy);
    const depleted = updateEnvironmentalConditions(initial, game.world, game.inhabited, economies, game.spatial);
    expect(depleted.find((entry) => entry.cellId === target.cellId)!.forestCover).toBeLessThan(target.forestCover);
    const stockRatios = getStateForestStockRatios(depleted, game.inhabited, game.spatial);
    expect(stockRatios.get(state.id)).toBeLessThan(1);

    const baselineEconomy = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial).economies
      .find((economy) => economy.stateId === state.id)!;
    const depletedEconomy = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial, stockRatios).economies
      .find((economy) => economy.stateId === state.id)!;
    const baselineForestryOutput = baselineEconomy.sectors!.find((sector) => sector.sector === "forestry")!.annualOutput;
    const depletedForestryOutput = depletedEconomy.sectors!.find((sector) => sector.sector === "forestry")!.annualOutput;
    expect(depletedForestryOutput).toBeLessThan(baselineForestryOutput);

    const lowStock = initial.map((entry) => entry.cellId === target.cellId
      ? { ...entry, forestCover: entry.forestCover * 0.5 }
      : entry);
    const noForestry = economies.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.map((sector) => sector.sector === "forestry"
        ? { ...sector, development: 0 }
        : sector)
    }));
    const recovered = updateEnvironmentalConditions(lowStock, game.world, game.inhabited, noForestry, game.spatial);
    expect(recovered.find((entry) => entry.cellId === target.cellId)!.forestCover)
      .toBeGreaterThan(lowStock.find((entry) => entry.cellId === target.cellId)!.forestCover);
  });

  it("keeps forest stocks bounded by natural potential", () => {
    const game = createNewSimulation("environment-bounds-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const updated = updateEnvironmentalConditions(initial, game.world, game.inhabited, game.economies, game.spatial);
    const potential = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber * 100]));
    for (const entry of updated) {
      expect(entry.forestCover).toBeGreaterThanOrEqual(0);
      expect(entry.forestCover).toBeLessThanOrEqual(potential.get(entry.cellId) ?? 0);
    }
  });
  it("depletes agricultural soils, allows recovery, and constrains crop output", () => {
    const game = createNewSimulation("soil-fertility-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const state = game.inhabited.states.find((candidate) =>
      candidate.sovereignCellIds.some((cellId) =>
        game.spatial.resourcePotentials.some((entry) => entry.cellId === cellId && entry.values.food > 0.25)
      )
    )!;
    const target = initial.find((entry) => state.sovereignCellIds.includes(entry.cellId) && entry.soilFertility > 0)!;
    const intensiveAgriculture = game.economies.map((economy) => economy.stateId === state.id
      ? { ...economy, sectors: economy.sectors!.map((sector) => sector.sector === "agriculture"
        ? { ...sector, development: 100 }
        : sector) }
      : economy);
    const depleted = updateSoilFertility(initial, game.world, game.inhabited, intensiveAgriculture, game.spatial);
    expect(depleted.find((entry) => entry.cellId === target.cellId)!.soilFertility)
      .toBeLessThan(target.soilFertility);

    const fertilityRatios = getStateSoilFertilityRatios(depleted, game.inhabited, game.spatial);
    expect(fertilityRatios.get(state.id)).toBeLessThan(1);
    const baseline = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial).economies
      .find((economy) => economy.stateId === state.id)!;
    const degraded = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial, undefined, fertilityRatios).economies
      .find((economy) => economy.stateId === state.id)!;
    expect(degraded.sectors!.find((sector) => sector.sector === "agriculture")!.annualOutput)
      .toBeLessThan(baseline.sectors!.find((sector) => sector.sector === "agriculture")!.annualOutput);

    const lowFertility = initial.map((entry) => entry.cellId === target.cellId
      ? { ...entry, soilFertility: 50 }
      : entry);
    const noAgriculture = intensiveAgriculture.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.map((sector) => sector.sector === "agriculture"
        ? { ...sector, development: 0 }
        : sector)
    }));
    const recovered = updateSoilFertility(lowFertility, game.world, game.inhabited, noAgriculture, game.spatial);
    expect(recovered.find((entry) => entry.cellId === target.cellId)!.soilFertility).toBeGreaterThan(50);
  });


  it("depletes finite mineral deposits and constrains mining output", () => {
    const game = createNewSimulation("mineral-depletion-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const state = game.inhabited.states.find((candidate) =>
      candidate.sovereignCellIds.some((cellId) =>
        game.spatial.resourcePotentials.some((entry) => entry.cellId === cellId && entry.values.minerals > 0.2)
      )
    )!;
    const target = initial.find((entry) =>
      state.sovereignCellIds.includes(entry.cellId) && entry.mineralStock > 20
    )!;
    const intensiveMining = game.economies.map((economy) => economy.stateId === state.id
      ? { ...economy, sectors: economy.sectors!.map((sector) => sector.sector === "mining"
        ? { ...sector, development: 100 }
        : sector) }
      : economy);
    const depleted = updateMineralStocks(initial, game.world, game.inhabited, intensiveMining, game.spatial);
    expect(depleted.find((entry) => entry.cellId === target.cellId)!.mineralStock)
      .toBeLessThan(target.mineralStock);
    expect(depleted.every((entry) => entry.mineralStock >= 0 && entry.mineralStock <= 100)).toBe(true);

    const stockRatios = getStateMineralStockRatios(depleted, game.inhabited, game.spatial);
    expect(stockRatios.get(state.id)).toBeLessThan(1);
    const baseline = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial).economies
      .find((economy) => economy.stateId === state.id)!;
    const depletedEconomy = closeMonthlyBudgets(
      game.inhabited, game.economies, game.spatial, undefined, undefined, stockRatios
    ).economies.find((economy) => economy.stateId === state.id)!;
    expect(depletedEconomy.sectors!.find((sector) => sector.sector === "mining")!.annualOutput)
      .toBeLessThan(baseline.sectors!.find((sector) => sector.sector === "mining")!.annualOutput);
    expect(depletedEconomy.sectors!.find((sector) => sector.sector === "energy")!.annualOutput)
      .toBe(baseline.sectors!.find((sector) => sector.sector === "energy")!.annualOutput);

    const depletedAgain = updateMineralStocks(depleted, game.world, game.inhabited,
      game.economies.map((economy) => ({ ...economy, sectors: economy.sectors!.map((sector) =>
        sector.sector === "mining" ? { ...sector, development: 0 } : sector
      ) })), game.spatial);
    expect(depletedAgain.find((entry) => entry.cellId === target.cellId)!.mineralStock)
      .toBe(depleted.find((entry) => entry.cellId === target.cellId)!.mineralStock);
  });


  it("depletes finite fossil-fuel reserves and keeps renewable energy independent", () => {
    const game = createNewSimulation("fossil-fuel-depletion-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const state = game.inhabited.states.find((candidate) =>
      candidate.sovereignCellIds.some((cellId) =>
        (game.spatial.resourcePotentials.find((entry) => entry.cellId === cellId)?.values.fossilFuels ?? 0) > 0.2
      )
    )!;
    const target = initial.find((entry) =>
      state.sovereignCellIds.includes(entry.cellId) && entry.fossilFuelStock > 20
    )!;
    const intensiveExtraction = game.economies.map((economy) => economy.stateId === state.id
      ? { ...economy, sectors: economy.sectors!.map((sector) => sector.sector === "fossilEnergy"
        ? { ...sector, development: 100 }
        : sector) }
      : economy);
    const depleted = updateFossilFuelStocks(initial, game.world, game.inhabited, intensiveExtraction, game.spatial);
    expect(depleted.find((entry) => entry.cellId === target.cellId)!.fossilFuelStock)
      .toBeLessThan(target.fossilFuelStock);
    expect(depleted.every((entry) => entry.fossilFuelStock >= 0 && entry.fossilFuelStock <= 100)).toBe(true);

    const ratios = getStateFossilFuelStockRatios(depleted, game.inhabited, game.spatial);
    expect(ratios.get(state.id)).toBeLessThan(1);
    const baseline = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial).economies
      .find((economy) => economy.stateId === state.id)!;
    const constrained = closeMonthlyBudgets(
      game.inhabited, game.economies, game.spatial, undefined, undefined, undefined, undefined, ratios
    ).economies.find((economy) => economy.stateId === state.id)!;
    expect(constrained.sectors!.find((sector) => sector.sector === "fossilEnergy")!.annualOutput)
      .toBeLessThan(baseline.sectors!.find((sector) => sector.sector === "fossilEnergy")!.annualOutput);
    expect(constrained.sectors!.find((sector) => sector.sector === "energy")!.annualOutput)
      .toBe(baseline.sectors!.find((sector) => sector.sector === "energy")!.annualOutput);

    const noExtraction = intensiveExtraction.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.map((sector) => sector.sector === "fossilEnergy"
        ? { ...sector, development: 0 }
        : sector)
    }));
    const unchanged = updateFossilFuelStocks(depleted, game.world, game.inhabited, noExtraction, game.spatial);
    expect(unchanged.find((entry) => entry.cellId === target.cellId)!.fossilFuelStock)
      .toBe(depleted.find((entry) => entry.cellId === target.cellId)!.fossilFuelStock);
  });

  it("replenishes freshwater gradually and lets scarcity constrain agriculture", () => {
    const game = createNewSimulation("water-availability-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    const state = game.inhabited.states.find((candidate) =>
      candidate.sovereignCellIds.some((cellId) =>
        (game.spatial.resourcePotentials.find((entry) => entry.cellId === cellId)?.values.freshwater ?? 0) > 0.25
      )
    )!;
    const target = initial.find((entry) =>
      state.sovereignCellIds.includes(entry.cellId) && entry.waterAvailability > 20
      && (game.spatial.resourcePotentials.find((potential) => potential.cellId === entry.cellId)?.values.food ?? 0) > 0.1
    )!;
    const highAgriculturalDemand = game.economies.map((economy) => economy.stateId === state.id
      ? { ...economy, sectors: economy.sectors!.map((sector) => sector.sector === "agriculture"
        ? { ...sector, development: 100 }
        : sector) }
      : economy);
    const baselineUse = updateWaterAvailability(initial, game.world, game.inhabited, game.economies, game.spatial);
    const intensiveUse = updateWaterAvailability(initial, game.world, game.inhabited, highAgriculturalDemand, game.spatial);
    expect(intensiveUse.find((entry) => entry.cellId === target.cellId)!.waterAvailability)
      .toBeLessThan(baselineUse.find((entry) => entry.cellId === target.cellId)!.waterAvailability);
    const dryConditions = initial.map((entry) => entry.cellId === target.cellId
      ? { ...entry, waterAvailability: entry.waterAvailability * 0.45 }
      : entry);
    const recovered = updateWaterAvailability(dryConditions, game.world, game.inhabited, game.economies, game.spatial);
    expect(recovered.find((entry) => entry.cellId === target.cellId)!.waterAvailability)
      .toBeGreaterThan(target.waterAvailability * 0.45);
    expect(recovered.every((entry) => entry.waterAvailability >= 0 && entry.waterAvailability <= 100)).toBe(true);

    const ratios = getStateWaterAvailabilityRatios(dryConditions, game.inhabited, game.spatial);
    expect(ratios.get(state.id)).toBeLessThan(1);
    const baseline = closeMonthlyBudgets(game.inhabited, game.economies, game.spatial).economies
      .find((economy) => economy.stateId === state.id)!;
    const waterLimited = closeMonthlyBudgets(
      game.inhabited, game.economies, game.spatial, undefined, undefined, undefined, ratios
    ).economies.find((economy) => economy.stateId === state.id)!;
    expect(waterLimited.sectors!.find((sector) => sector.sector === "agriculture")!.annualOutput)
      .toBeLessThan(baseline.sectors!.find((sector) => sector.sector === "agriculture")!.annualOutput);
  });

  it("keeps soil fertility bounded and initializes non-land cells at zero", () => {
    const game = createNewSimulation("soil-fertility-bounds-test");
    const initial = initializeEnvironmentalConditions(game.world, game.spatial);
    expect(initial.every((entry) => entry.soilFertility >= 0 && entry.soilFertility <= 100)).toBe(true);
    expect(initial.find((entry) => entry.cellId === game.world.cells.find((cell) => cell.biome === "ocean")?.id)?.soilFertility).toBe(0);
    const updated = updateSoilFertility(initial, game.world, game.inhabited, game.economies, game.spatial);
    expect(updated.every((entry) => entry.soilFertility >= 0 && entry.soilFertility <= 100)).toBe(true);
  });

});
