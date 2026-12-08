import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { renderWorldMapSvg } from "./world-map-svg.js";

describe("renderWorldMapSvg", () => {
  it("renders the three geographic inspection layers as SVG", () => {
    const world = generateWorld({ seed: "svg-test", width: 24, height: 12 });
    const svg = renderWorldMapSvg(world);
    expect(svg).toContain("<svg");
    expect(svg).toContain("TECTONIC PLATES");
    expect(svg).toContain("CONTINENTAL / OCEANIC CRUST");
    expect(svg).toContain("ELEVATION / BATHYMETRY");
    expect(svg).toContain("PLATE BOUNDARIES");
    expect(svg).toContain("svg-test");
  });

  it("places the legend below the complete third map panel", () => {
    const world = generateWorld({ seed: "svg-layout", width: 24, height: 12 });
    const svg = renderWorldMapSvg(world, 5);
    const viewBoxHeight = Number(svg.match(/viewBox="0 0 \d+ (\d+)"/)?.[1]);
    const legendTranslate = Number(svg.match(/<g transform="translate\(0 (\d+)\)">\s*<g transform="translate\(0 0\)">/)?.[1]);
    expect(viewBoxHeight).toBeGreaterThan(0);
    expect(legendTranslate).toBeGreaterThan(3 * (12 * 5) + 100);
  });

  it("rejects an invalid cell size", () => {
    const world = generateWorld({ seed: "svg-test", width: 24, height: 12 });
    expect(() => renderWorldMapSvg(world, 1)).toThrow(RangeError);
  });
});
