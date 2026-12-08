import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { renderWorldMapSvg } from "./world-map-svg.js";

describe("renderWorldMapSvg", () => {
  it("renders the three geographic inspection layers as SVG", () => {
    const world = generateWorld({ seed: "svg-test", width: 24, height: 12 });
    const svg = renderWorldMapSvg(world);
    expect(svg).toContain("<svg");
    expect(svg).toContain("TECTONIC PLATES");
    expect(svg).toContain("ELEVATION / CONTINENTS");
    expect(svg).toContain("PLATE BOUNDARIES");
    expect(svg).toContain("svg-test");
  });

  it("rejects an invalid cell size", () => {
    const world = generateWorld({ seed: "svg-test", width: 24, height: 12 });
    expect(() => renderWorldMapSvg(world, 1)).toThrow(RangeError);
  });
});
