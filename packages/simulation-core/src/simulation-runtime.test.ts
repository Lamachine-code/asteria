import { describe, expect, it } from "vitest";
import { generateStateGovernance } from "./state-governance.js";
import { normalizePoliticalParties } from "./political-parties.js";
import { estimatePolicyEffectiveness } from "./player-agency.js";
import {
  advanceSimulation, applyPlayerPolicy, createNewSimulation, parseSaveGame, scheduleSimulationEvent,
  serializeSaveGame, setSimulationSpeed, setSimulationStatus
} from "./simulation-runtime.js";

describe("simulation runtime", () => {
  it("creates the same initial world for the same seed", () => {
    const a = createNewSimulation("runtime-test");
    const b = createNewSimulation("runtime-test");
    expect(a.world.cells).toEqual(b.world.cells);
    expect(a.inhabited.states).toEqual(b.inhabited.states);
    expect(a.politicalParties).toEqual(b.politicalParties);
    expect(a.partyRelations).toHaveLength(a.inhabited.states.length * 6);
    expect(a.partyRelations).toEqual(b.partyRelations);
    expect(a.coalitionCommitments).toHaveLength(a.elections.length * 4);
    expect(a.coalitionCommitments).toEqual(b.coalitionCommitments);
    expect(a.politicalParties).toHaveLength(a.inhabited.states.length * 3);
    expect(a.politicalParties.every((party) => party.ideology && party.program && party.programRevision === 0)).toBe(true);
    for (const state of a.inhabited.states) {
      const parties = a.politicalParties.filter((party) => party.stateId === state.id);
      expect(new Set(parties.map((party) => party.ideology.economicIntervention)).size).toBeGreaterThan(1);
      expect(new Set(parties.map((party) => party.program.socialProtection)).size).toBeGreaterThan(1);
    }
    for (const state of a.inhabited.states) {
      const parties = a.politicalParties.filter((party) => party.stateId === state.id);
      expect(parties.reduce((sum, party) => sum + party.support, 0)).toBeCloseTo(100, 1);
    }
    expect(a.date).toBe("2000-01-01T00:00:00.000Z");
    expect(a.status).toBe("paused");
  });

  it("does not advance while paused and advances when running", () => {
    const initial = createNewSimulation("clock-test");
    expect(advanceSimulation(initial, 5)).toBe(initial);
    const running = setSimulationStatus(initial, "running");
    const advanced = advanceSimulation(running, 5);
    expect(advanced.day).toBe(5);
    expect(advanced.date).toBe("2000-01-06T00:00:00.000Z");
  });

  it("processes monthly and annual checkpoints", () => {
    const initial = setSimulationStatus(createNewSimulation("calendar-test"), "running");
    const advanced = advanceSimulation(initial, 366);
    expect(advanced.journal.some((entry) => entry.title === "Point mensuel")).toBe(true);
    expect(advanced.journal.some((entry) => entry.title === "Bilan annuel")).toBe(true);
    expect(advanced.day).toBe(366);
  });

  it("processes scheduled events on their due day", () => {
    const initial = setSimulationStatus(createNewSimulation("event-test"), "running");
    const scheduled = scheduleSimulationEvent(initial, {
      dueDay: 3, type: "player_order", title: "Ordre exécuté", description: "Une action arrive à échéance."
    });
    const before = advanceSimulation(scheduled, 2);
    expect(before.journal.some((entry) => entry.title === "Ordre exécuté")).toBe(false);
    const after = advanceSimulation(before, 1);
    expect(after.journal.some((entry) => entry.title === "Ordre exécuté")).toBe(true);
    expect(after.scheduledEvents).toHaveLength(0);
  });

  it("round-trips saves and resumes deterministically", () => {
    const initial = setSimulationStatus(createNewSimulation("save-test"), "running");
    const progressed = advanceSimulation(initial, 40);
    const restored = parseSaveGame(serializeSaveGame(progressed, "2026-12-08T00:00:00.000Z"));
    expect(restored.day).toBe(progressed.day);
    expect(restored.world.cells).toEqual(progressed.world.cells);
    expect(restored.environment).toEqual(progressed.environment);
    expect(restored.coalitionCommitments).toEqual(progressed.coalitionCommitments);
    expect(advanceSimulation(restored, 20)).toEqual(advanceSimulation(progressed, 20));
  });


  it("applies monthly fiscal updates and annual demographic growth", () => {
    const initial = setSimulationStatus(createNewSimulation("living-world-test"), "running");
    const beforePopulation = initial.inhabited.totalPopulation;
    const beforeEconomies = initial.economies;
    const afterMonth = advanceSimulation(initial, 31);
    expect(afterMonth.economies).not.toEqual(beforeEconomies);
    expect(afterMonth.coalitionCommitments).not.toEqual(initial.coalitionCommitments);
    expect(afterMonth.environment).not.toEqual(initial.environment);
    expect(afterMonth.environment.some((entry, index) =>
      entry.mineralStock < initial.environment[index]!.mineralStock
    )).toBe(true);
    expect(afterMonth.environment.some((entry, index) =>
      entry.waterAvailability !== initial.environment[index]!.waterAvailability
    )).toBe(true);
    expect(afterMonth.journal.some((entry) => entry.category === "economy")).toBe(true);
    const afterYear = advanceSimulation(initial, 366);
    expect(afterYear.inhabited.totalPopulation).toBeGreaterThan(beforePopulation);
    expect(afterYear.inhabited.states.every((state) =>
      afterYear.inhabited.settlements.filter((entry) => entry.stateId === state.id)
        .reduce((sum, entry) => sum + entry.population, 0) === state.population
    )).toBe(true);
    expect(afterYear.journal.some((entry) => entry.category === "society")).toBe(true);
  });

  it("migrates existing economy records with newly introduced sector data", () => {
    const initial = createNewSimulation("sector-account-migration-test");
    const legacyEconomies = initial.economies.map(({ sectors: _sectors, ...economy }) => economy);
    const legacy = {
      format: "asteria-save", schemaVersion: 12, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...initial, partyRelations: undefined, coalitionCommitments: undefined, economies: legacyEconomies }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.economies).toHaveLength(initial.economies.length);
    for (const economy of restored.economies) {
      expect(economy.sectors).toHaveLength(5);
      expect(economy.sectors?.every((sector) => typeof sector.development === "number")).toBe(true);
    }
  });

  it("migrates saves created before fossil energy was separated", () => {
    const initial = createNewSimulation("fossil-energy-legacy-migration-test");
    const legacyEconomies = initial.economies.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.filter((sector) => sector.sector !== "fossilEnergy")
    }));
    const legacySpatial = {
      ...initial.spatial,
      resourcePotentials: initial.spatial.resourcePotentials.map(({ cellId, values }) => {
        const { fossilFuels: _fossilFuels, ...legacyValues } = values;
        return { cellId, values: legacyValues };
      }),
      resourceDeposits: initial.spatial.resourceDeposits.filter((deposit) => deposit.type !== "fossilFuels")
    };
    const legacyEnvironment = initial.environment.map(({ fossilFuelStock: _stock, ...condition }) => condition);
    const legacy = {
      format: "asteria-save", schemaVersion: 12, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...initial, partyRelations: undefined, coalitionCommitments: undefined, economies: legacyEconomies, spatial: legacySpatial, environment: legacyEnvironment }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.spatial.resourcePotentials.every((entry) => typeof entry.values.fossilFuels === "number")).toBe(true);
    expect(restored.economies.every((economy) =>
      economy.sectors?.some((sector) => sector.sector === "fossilEnergy")
    )).toBe(true);
    expect(restored.environment.every((condition) => typeof condition.fossilFuelStock === "number")).toBe(true);
  });

  it("infers productive development for sector records from older saves", () => {
    const initial = createNewSimulation("sector-development-migration-test");
    const legacyEconomies = initial.economies.map((economy) => ({
      ...economy,
      sectors: economy.sectors!.map(({ development: _development, ...sector }) => sector)
    }));
    const legacy = {
      format: "asteria-save", schemaVersion: 12, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...initial, partyRelations: undefined, coalitionCommitments: undefined, economies: legacyEconomies }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    for (const economy of restored.economies) {
      for (const sector of economy.sectors ?? []) {
        expect(sector.development).toBeGreaterThanOrEqual(0);
        expect(sector.development).toBeLessThanOrEqual(100);
      }
    }
  });

  it("migrates forest-only environmental saves by initializing soil fertility", () => {
    const initial = createNewSimulation("soil-environment-migration-test");
    const legacyEnvironment = initial.environment.map(({ cellId, forestCover }) => ({ cellId, forestCover }));
    const legacy = {
      format: "asteria-save", schemaVersion: 12, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...initial, partyRelations: undefined, coalitionCommitments: undefined, environment: legacyEnvironment }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.environment).toHaveLength(initial.environment.length);
    for (const condition of restored.environment) {
      expect(condition.soilFertility).toBe(initial.environment.find((entry) => entry.cellId === condition.cellId)?.soilFertility);
      expect(condition.forestCover).toBe(initial.environment.find((entry) => entry.cellId === condition.cellId)?.forestCover);
      expect(condition.waterAvailability).toBe(initial.environment.find((entry) => entry.cellId === condition.cellId)?.waterAvailability);
      expect(condition.mineralStock).toBe(initial.environment.find((entry) => entry.cellId === condition.cellId)?.mineralStock);
      expect(condition.fossilFuelStock).toBe(initial.environment.find((entry) => entry.cellId === condition.cellId)?.fossilFuelStock);
    }
  });

  it("migrates version 1 saves by initializing economy data", () => {
    const initial = createNewSimulation("legacy-save-test");
    const { economies: _economies, environment: _environment, player: _player, politicalClimates: _climates, politicalGroups: _groups, governance: _governance, politicalParties: _parties, partyRelations: _relations, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 1, savedAt: "2026-01-01T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 1, engineVersion: "0.1.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.economies).toHaveLength(initial.inhabited.states.length);
    expect(restored.environment).toHaveLength(initial.world.cells.length);
    expect(restored.governance).toHaveLength(initial.inhabited.states.length);
  });

  it("applies a player fiscal directive and records its political consequences", () => {
    const initial = createNewSimulation("player-policy-runtime-test");
    const stateId = initial.player.stateId;
    const before = initial.economies.find((entry) => entry.stateId === stateId)!;
    const updated = applyPlayerPolicy(initial, "increase_public_spending");
    const after = updated.economies.find((entry) => entry.stateId === stateId)!;
    const governance = generateStateGovernance(initial.inhabited).find((entry) => entry.stateId === stateId)!;
    const mandate = initial.elections.find((entry) => entry.stateId === stateId)!;
    expect(after.publicSpendingRate).toBeCloseTo(before.publicSpendingRate + 0.01 * estimatePolicyEffectiveness(governance, mandate.governmentSupport, mandate.coalitionStability));
    expect(updated.player.politicalCapital).toBe(initial.player.politicalCapital - 20);
    expect(updated.journal.at(-1)?.category).toBe("politics");
    expect(updated.journal.at(-1)?.title).toBe("Directive budgétaire adoptée");
    const monthEnd = advanceSimulation(setSimulationStatus(updated, "running"), 31);
    const monthEconomy = monthEnd.economies.find((entry) => entry.stateId === stateId)!;
    expect(monthEconomy.lastMonthlyExpenditure).toBe(Math.round(monthEconomy.annualGDP * monthEconomy.publicSpendingRate / 12));
    expect(updated.journal.at(-1)?.description).toContain("exécution de");
    expect(monthEnd.player.politicalCapital).toBe(45);
    expect(monthEnd.politicalClimates).toHaveLength(initial.inhabited.states.length);
    expect(monthEnd.politicalClimates.find((entry) => entry.stateId === stateId)?.lastMonthlyApprovalChange).not.toBeUndefined();
    expect(monthEnd.politicalGroups).toHaveLength(initial.inhabited.states.length * 3);
    expect(monthEnd.governance).toHaveLength(initial.inhabited.states.length);
    expect(monthEnd.politicalParties).toHaveLength(initial.inhabited.states.length * 3);
    expect(monthEnd.politicalParties).not.toEqual(initial.politicalParties);
    expect(monthEnd.governance).not.toEqual(initial.governance);
    expect(() => applyPlayerPolicy({ ...updated, player: { ...updated.player, politicalCapital: 0 } }, "decrease_public_spending")).toThrow();
  });

  it("migrates version 2 saves by creating a player character", () => {
    const initial = createNewSimulation("version-two-migration-test");
    const { player: _player, politicalClimates: _climates, politicalGroups: _groups, governance: _governance, politicalParties: _parties, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 2, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 2, engineVersion: "0.2.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.player.stateId).toBe(initial.inhabited.states[0]?.id);
    expect(restored.politicalClimates).toHaveLength(initial.inhabited.states.length);
  });

  it("migrates version 3 saves by initializing political climates", () => {
    const initial = createNewSimulation("version-three-migration-test");
    const { politicalClimates: _politicalClimates, politicalGroups: _groups, governance: _governance, politicalParties: _parties, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 3, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 3, engineVersion: "0.3.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.politicalClimates).toHaveLength(initial.inhabited.states.length);
  });

  it("migrates version 4 saves by initializing political interest groups", () => {
    const initial = createNewSimulation("version-four-migration-test");
    const { politicalGroups: _politicalGroups, governance: _governance, politicalParties: _parties, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 4, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 4, engineVersion: "0.4.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.politicalGroups).toHaveLength(initial.inhabited.states.length * 3);
    expect(restored.governance).toHaveLength(initial.inhabited.states.length);
  });


  it("evolves institutional profiles gradually after monthly political and fiscal updates", () => {
    const initial = setSimulationStatus(createNewSimulation("institutional-drift-test"), "running");
    const afterMonth = advanceSimulation(initial, 31);
    expect(afterMonth.governance).toHaveLength(initial.governance.length);
    expect(afterMonth.governance).not.toEqual(initial.governance);
    for (const state of afterMonth.governance) {
      for (const institution of state.institutions) {
        expect(institution.capacity).toBeGreaterThanOrEqual(0);
        expect(institution.capacity).toBeLessThanOrEqual(1);
        expect(institution.autonomy).toBeGreaterThanOrEqual(0);
        expect(institution.autonomy).toBeLessThanOrEqual(1);
        expect(institution.legitimacy).toBeGreaterThanOrEqual(0);
        expect(institution.legitimacy).toBeLessThanOrEqual(1);
      }
    }
  });


  it("migrates version 5 saves by initializing persistent governance", () => {
    const initial = createNewSimulation("version-five-migration-test");
    const { governance: _governance, politicalParties: _parties, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 5, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 5, engineVersion: "0.5.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.governance).toEqual(generateStateGovernance(initial.inhabited));
  });

  it("migrates version 6 saves by initializing political parties", () => {
    const initial = createNewSimulation("version-six-migration-test");
    const { politicalParties: _politicalParties, elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 6, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 6, engineVersion: "0.6.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.politicalParties).toHaveLength(initial.inhabited.states.length * 3);
  });


  it("runs the first election cycle and installs the winning coalition", () => {
    const initial = setSimulationStatus(createNewSimulation("first-election-test"), "running");
    const afterElection = advanceSimulation(initial, 1492);
    const elected = afterElection.elections.filter((entry) => entry.electionEligible);
    expect(elected.length).toBeGreaterThan(0);
    expect(elected.every((entry) => entry.lastElectionDay === 1461)).toBe(true);
    expect(afterElection.journal.some((entry) => entry.title === "Élections générales" || entry.title === "Alternance ou recomposition gouvernementale")).toBe(true);
    expect(afterElection.partyRelations.some((entry) => entry.agreements > 0)).toBe(true);
    expect(afterElection.coalitionCommitments.some((entry) => entry.createdDay === 1461)).toBe(true);
    for (const system of elected) {
      const governing = afterElection.politicalParties.filter((party) => party.stateId === system.stateId && party.status === "governing");
      expect(governing.length).toBeGreaterThan(0);
      expect(governing.reduce((sum, party) => sum + party.support, 0)).toBeCloseTo(system.governmentSupport, 1);
      const allParties = afterElection.politicalParties.filter((party) => party.stateId === system.stateId);
      expect(allParties.reduce((sum, party) => sum + party.support, 0)).toBeCloseTo(100, 1);
      expect(system.nextElectionDay).toBe(2922);
    }
  });

  it("migrates version 7 saves by initializing election calendars", () => {
    const initial = createNewSimulation("version-seven-migration-test");
    const { elections: _elections, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 7, savedAt: "2026-12-08T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 7, engineVersion: "0.7.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.elections).toHaveLength(initial.inhabited.states.length);
  });

  it("upgrades legacy party records with stable ideology and an initial programme", () => {
    const initial = createNewSimulation("party-platform-migration-test");
    const legacyParties = initial.politicalParties.map(({ ideology: _ideology, program: _program, strategicFlexibility: _flexibility, programRevision: _revision, lastStrategyReviewDay: _reviewDay, lastProgramRevisionDay: _revisionDay, lastProgramRevisionReason: _reason, ...party }) => party);
    const upgraded = normalizePoliticalParties(legacyParties as unknown as typeof initial.politicalParties);
    expect(upgraded).toHaveLength(initial.politicalParties.length);
    expect(upgraded.every((party) => party.ideology && party.program && party.strategicFlexibility >= 0)).toBe(true);
    expect(upgraded.map((party) => party.ideology)).toEqual(initial.politicalParties.map((party) => party.ideology));
  });

  it("migrates version 8 saves through party platforms to schema 12", () => {
    const initial = createNewSimulation("version-eight-migration-test");
    const legacyParties = initial.politicalParties.map(({ ideology: _ideology, program: _program, strategicFlexibility: _flexibility, programRevision: _revision, lastStrategyReviewDay: _reviewDay, lastProgramRevisionDay: _revisionDay, lastProgramRevisionReason: _reason, ...party }) => party);
    const legacy = {
      format: "asteria-save", schemaVersion: 8, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...initial, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 8, engineVersion: "0.8.0", politicalParties: legacyParties }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.politicalParties.every((party) => party.ideology && party.program)).toBe(true);
  });

  it("migrates schema 9 saves by initializing voter electorates", () => {
    const initial = createNewSimulation("version-nine-migration-test");
    const { electorates: _electorates, ...legacyState } = initial;
    const legacy = {
      format: "asteria-save", schemaVersion: 9, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 9, engineVersion: "0.9.0" }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.electorates).toHaveLength(initial.inhabited.states.length);
    expect(restored.electorates.every((entry) => entry.blocs.length === 4)).toBe(true);
  });


  it("reviews party strategy periodically during monthly simulation", () => {
    const initial = setSimulationStatus(createNewSimulation("party-strategy-runtime-test"), "running");
    const advanced = advanceSimulation(initial, 200);
    expect(advanced.politicalParties.every((party) => party.lastStrategyReviewDay >= 180)).toBe(true);
  });

  it("migrates schema 10 saves and initializes adaptive party strategy metadata", () => {
    const initial = createNewSimulation("version-ten-migration-test");
    const legacyParties = initial.politicalParties.map(({ lastStrategyReviewDay: _reviewDay, lastProgramRevisionDay: _revisionDay, lastProgramRevisionReason: _reason, ...party }) => party);
    const legacyState = JSON.parse(JSON.stringify(initial)) as Record<string, unknown>;
    const legacyEconomies = legacyState.economies as Array<Record<string, unknown>>;
    for (const economy of legacyEconomies) {
      delete economy.annualEnergyDemand;
      delete economy.annualEnergyProduction;
      delete economy.energyImportRequirement;
      delete economy.energyExportPotential;
    }
    const legacy = {
      format: "asteria-save", schemaVersion: 10, savedAt: "2026-12-09T00:00:00.000Z",
      state: { ...legacyState, partyRelations: undefined, coalitionCommitments: undefined, schemaVersion: 10, engineVersion: "1.0.0", politicalParties: legacyParties }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.engineVersion).toBe("1.6.0");
    expect(restored.politicalParties.every((party) =>
      party.lastStrategyReviewDay === 0 && party.lastProgramRevisionDay === null && party.lastProgramRevisionReason === null
    )).toBe(true);
    for (const economy of restored.economies) {
      expect(economy.annualEnergyDemand).toBe(Math.round(economy.annualGDP * 0.025));
      const production = Math.round(economy.sectors!
        .filter((sector) => sector.sector === "energy" || sector.sector === "fossilEnergy")
        .reduce((sum, sector) => sum + sector.annualOutput, 0));
      expect(economy.annualEnergyProduction).toBe(production);
      expect(economy.energyImportRequirement).toBe(Math.max(0, economy.annualEnergyDemand! - production));
      expect(economy.energyExportPotential).toBe(Math.max(0, production - economy.annualEnergyDemand!));
    }
  });

  it("migrates schema 13 saves by initializing coalition commitments", () => {
    const initial = createNewSimulation("version-thirteen-migration-test");
    const legacy = {
      format: "asteria-save", schemaVersion: 13, savedAt: "2026-12-10T00:00:00.000Z",
      state: { ...initial, schemaVersion: 13, engineVersion: "1.5.0", coalitionCommitments: undefined }
    };
    const restored = parseSaveGame(JSON.stringify(legacy));
    expect(restored.schemaVersion).toBe(14);
    expect(restored.engineVersion).toBe("1.6.0");
    expect(restored.coalitionCommitments).toHaveLength(initial.elections.length * 4);
  });

  it("validates speed and rejects malformed saves", () => {
    const initial = createNewSimulation("validation-test");
    expect(setSimulationSpeed(initial, 4).speed).toBe(4);
    expect(() => setSimulationSpeed(initial, 3 as 1)).toThrow();
    expect(() => parseSaveGame("{")).toThrow();
    expect(() => parseSaveGame("{}")).toThrow();
  });
});
