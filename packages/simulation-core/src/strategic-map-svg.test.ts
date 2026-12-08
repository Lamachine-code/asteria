import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import { renderStrategicMapSvg } from "./strategic-map-svg.js";

describe("renderStrategicMapSvg", () => {
  it("renders state territories, settlements and the state legend", () => {
    const world = generateWorld({ seed: "political-map-test", width: 36, height: 18 });
    const inhabited = populateWorld(world);
    const svg = renderStrategicMapSvg(world, inhabited);

    expect(svg).toContain("POLITICAL MAP");
    expect(svg).toContain("initial sovereignty");
    for (const state of inhabited.states) expect(svg).toContain(state.name);
    for (const settlement of inhabited.settlements) {
      if (settlement.type === "capital" || settlement.type === "city") {
        expect(svg).toContain(settlement.name);
      }
    }
  });

  it("rejects a mismatched world and inhabited layer", () => {
    const world = generateWorld({ seed: "map-a", width: 36, height: 18 });
    const otherWorld = generateWorld({ seed: "map-b", width: 36, height: 18 });
    expect(() => renderStrategicMapSvg(world, populateWorld(otherWorld))).toThrow();
  });

  it("rejects an invalid cell size", () => {
    const world = generateWorld({ seed: "map-size", width: 36, height: 18 });
    expect(() => renderStrategicMapSvg(world, populateWorld(world), 2)).toThrow(RangeError);
  });
});
