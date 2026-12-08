import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import { generateStateGovernance } from "./state-governance.js";

describe("generateStateGovernance", () => {
  it("creates deterministic regimes, institutions and histories for every state", () => {
    const inhabited = populateWorld(generateWorld({ seed: "governance-test", width: 72, height: 36 }));
    expect(generateStateGovernance(inhabited)).toEqual(generateStateGovernance(inhabited));
    expect(generateStateGovernance(inhabited)).toHaveLength(inhabited.states.length);
  });

  it("gives each state a complete institutional structure and ordered history", () => {
    const inhabited = populateWorld(generateWorld({ seed: "governance-structure", width: 72, height: 36 }));
    const profiles = generateStateGovernance(inhabited);
    for (const profile of profiles) {
      expect(profile.regime).toBeTruthy();
      expect(profile.institutions.map((institution) => institution.type).sort()).toEqual([
        "armed_forces", "civil_service", "government", "justice", "police", "public_services"
      ]);
      for (const institution of profile.institutions) {
        expect(institution.capacity).toBeGreaterThanOrEqual(0);
        expect(institution.capacity).toBeLessThanOrEqual(1);
        expect(institution.autonomy).toBeGreaterThanOrEqual(0);
        expect(institution.autonomy).toBeLessThanOrEqual(1);
        expect(institution.legitimacy).toBeGreaterThanOrEqual(0);
        expect(institution.legitimacy).toBeLessThanOrEqual(1);
      }
      expect(profile.history).toHaveLength(3);
      expect(profile.history[0]!.yearsAgo).toBeGreaterThanOrEqual(profile.history[1]!.yearsAgo);
      expect(profile.history[1]!.yearsAgo).toBeGreaterThanOrEqual(profile.history[2]!.yearsAgo);
    }
  });

  it("does not depend on state array object identity", () => {
    const inhabited = populateWorld(generateWorld({ seed: "governance-copy", width: 72, height: 36 }));
    const copy = { ...inhabited, states: inhabited.states.map((state) => ({ ...state })) };
    expect(generateStateGovernance(copy)).toEqual(generateStateGovernance(inhabited));
  });
});
