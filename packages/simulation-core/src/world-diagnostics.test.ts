import { describe, expect, it } from "vitest";
import { generateWorld } from "./world-generator.js";
import { analyzeWorldGeography } from "./world-diagnostics.js";

describe("analyzeWorldGeography", () => {
  it("returns deterministic, bounded diagnostics for a generated world", () => {
    const world = generateWorld({ seed: "diagnostics-stability", width: 72, height: 36 });
    const first = analyzeWorldGeography(world);
    const second = analyzeWorldGeography(world);

    expect(first).toEqual(second);
    expect(first.landComponents.count).toBeGreaterThan(0);
    expect(first.landComponents.largestAreaFraction).toBeGreaterThan(0);
    expect(first.landComponents.largestAreaFraction).toBeLessThanOrEqual(1);
    expect(first.coastlineLengthKm).toBeGreaterThan(0);
    expect(first.submergedContinentalCrustFraction).toBeGreaterThanOrEqual(0);
    expect(first.submergedContinentalCrustFraction).toBeLessThanOrEqual(1);
    expect(first.emergentOceanicCrustFraction).toBeGreaterThanOrEqual(0);
    expect(first.emergentOceanicCrustFraction).toBeLessThanOrEqual(1);
    expect(first.meanLandElevationAboveSeaLevel).toBeGreaterThan(0);
    expect(first.meanOceanDepthBelowSeaLevel).toBeGreaterThan(0);
  });

  it("reports a mean elevation for every boundary class present", () => {
    const world = generateWorld({ seed: "diagnostics-boundaries", width: 72, height: 36 });
    const diagnostics = analyzeWorldGeography(world);
    for (const [type, count] of Object.entries(world.summary.boundaryCounts)) {
      if (count > 0) expect(diagnostics.meanElevationByBoundary[type as keyof typeof diagnostics.meanElevationByBoundary]).not.toBeNull();
    }
  });
});
