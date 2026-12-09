import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import { generateStateGovernance } from "./state-governance.js";
import { generateMilitaryPresence } from "./military-presence.js";
import { initializeStateEconomies } from "./state-economy.js";

describe("generateMilitaryPresence", () => {
  it("creates deterministic forces for every state without changing territorial layers", () => {
    const inhabited = populateWorld(generateWorld({ seed: "military-test", width: 72, height: 36 }));
    const governance = generateStateGovernance(inhabited);
    const before = structuredClone(inhabited);
    const first = generateMilitaryPresence(inhabited, governance);
    expect(first).toEqual(generateMilitaryPresence(inhabited, governance));
    expect(inhabited).toEqual(before);
    expect(first).toHaveLength(inhabited.states.length);
    for (const force of first) {
      const state = inhabited.states.find((entry) => entry.id === force.stateId)!;
      expect(force.totalPersonnel).toBeGreaterThan(0);
      expect(force.reservePersonnel).toBeGreaterThanOrEqual(0);
      expect(force.reservePersonnel).toBeLessThan(force.totalPersonnel);
      expect(force.formations.length).toBeGreaterThanOrEqual(1);
      expect(force.formations.length).toBeLessThanOrEqual(4);
      expect(force.formations.reduce((sum, formation) => sum + formation.personnel, 0)).toBeGreaterThan(0);
      expect(force.readiness).toBeGreaterThanOrEqual(0);
      expect(force.readiness).toBeLessThanOrEqual(1);
      expect(force.cohesion).toBeGreaterThanOrEqual(0);
      expect(force.cohesion).toBeLessThanOrEqual(1);
      for (const formation of force.formations) {
        expect(formation.stateId).toBe(force.stateId);
        expect(state.sovereignCellIds).toContain(formation.cellId);
        expect(inhabited.settlements.some((settlement) => settlement.id === formation.settlementId)).toBe(true);
        expect(formation.readiness).toBeGreaterThanOrEqual(0);
        expect(formation.readiness).toBeLessThanOrEqual(1);
      }
    }
  });

  it("raises military readiness when defense policy is effectively implemented", () => {
    const inhabited = populateWorld(generateWorld({ seed: "military-policy-test", width: 72, height: 36 }));
    const governance = generateStateGovernance(inhabited);
    const economies = initializeStateEconomies(inhabited);
    const baseline = generateMilitaryPresence(inhabited, governance, economies);
    const implemented = generateMilitaryPresence(inhabited, governance, economies.map((economy) => ({
      ...economy,
      policyImplementation: {
        socialProtection: 0,
        defense: 100,
        economicRegulation: 0,
        infrastructure: 0
      }
    })));
    expect(implemented.every((force, index) => force.readiness >= baseline[index]!.readiness)).toBe(true);
    expect(implemented.some((force, index) => force.readiness > baseline[index]!.readiness)).toBe(true);
  });

  it("rejects incomplete governance data", () => {
    const inhabited = populateWorld(generateWorld({ seed: "military-invalid", width: 72, height: 36 }));
    expect(() => generateMilitaryPresence(inhabited, [])).toThrow(/governance profile/);
  });
});
