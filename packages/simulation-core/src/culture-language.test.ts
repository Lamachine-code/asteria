import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import { generateCulturalWorld } from "./culture-language.js";

function createInhabitedWorld() {
  const world = generateWorld({ seed: "culture-test" });
  return {
    world,
    inhabited: populateWorld(world)
  };
}

describe("cultural and language world", () => {
  it("generates deterministic identities for every settlement", () => {
    const { world, inhabited } = createInhabitedWorld();
    const first = generateCulturalWorld(inhabited, world.config.width);
    const second = generateCulturalWorld(inhabited, world.config.width);

    expect(first).toEqual(second);
    expect(first.settlementIdentities).toHaveLength(inhabited.settlements.length);
    expect(new Set(first.settlementIdentities.map((entry) => entry.settlementId)).size)
      .toBe(inhabited.settlements.length);
  });

  it("conserves population across communities and languages", () => {
    const { world, inhabited } = createInhabitedWorld();
    const cultural = generateCulturalWorld(inhabited, world.config.width);

    expect(cultural.communities.reduce((sum, entry) => sum + entry.population, 0))
      .toBe(inhabited.totalPopulation);
    expect(cultural.languages.reduce((sum, entry) => sum + entry.speakers, 0))
      .toBe(inhabited.totalPopulation);
    expect(cultural.communities.every((entry) => entry.settlementIds.length > 0)).toBe(true);
    expect(cultural.languages.every((entry) => entry.settlementIds.length > 0)).toBe(true);
  });

  it("keeps state-level distributions consistent with each group's totals", () => {
    const { world, inhabited } = createInhabitedWorld();
    const cultural = generateCulturalWorld(inhabited, world.config.width);

    for (const community of cultural.communities) {
      expect(Object.values(community.populationByState).reduce((sum, value) => sum + value, 0))
        .toBe(community.population);
    }
    for (const language of cultural.languages) {
      expect(Object.values(language.speakersByState).reduce((sum, value) => sum + value, 0))
        .toBe(language.speakers);
    }
  });

  it("rejects invalid grid widths", () => {
    const { inhabited } = createInhabitedWorld();
    expect(() => generateCulturalWorld(inhabited, 1)).toThrow(RangeError);
  });
});
