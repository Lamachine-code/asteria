import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { analyzeWorldGeography } from "./world-diagnostics.js";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import { generateStateGovernance } from "./state-governance.js";
import { buildSpatialWorld } from "./spatial-world.js";
import { generateMilitaryPresence } from "./military-presence.js";
import { generateCulturalWorld } from "./culture-language.js";
import { renderWorldMapSvg } from "./world-map-svg.js";
import { renderStrategicMapSvg } from "./strategic-map-svg.js";

const seedArg = process.argv.find((arg) => arg.startsWith("--seed="));
const exportArg = process.argv.find((arg) => arg.startsWith("--export="));
const seed = seedArg?.slice("--seed=".length) ?? "asteria-demo";
const safeSeed = seed.replace(/[^a-zA-Z0-9_-]/g, "_");
const outputPath = resolve(
  exportArg?.slice("--export=".length) ?? `artifacts/asteria-${safeSeed}-geography.svg`
);

const world = generateWorld({ seed });
const diagnostics = analyzeWorldGeography(world);
const inhabited = populateWorld(world);
const governance = generateStateGovernance(inhabited);
const spatial = buildSpatialWorld(world, inhabited);
const military = generateMilitaryPresence(inhabited, governance);
const cultural = generateCulturalWorld(inhabited, world.config.width);

console.log(`Asteria world generator ${world.generatorVersion}`);
console.log(`Seed: ${world.seed}`);
console.log(`Grid: ${world.config.width} × ${world.config.height} (${world.cells.length} cells)`);
console.log(`Plates: ${world.plates.length}`);
console.log(`States: ${inhabited.states.length}`);
console.log(`Settlements: ${inhabited.settlements.length}`);
console.log(`Initial population: ${inhabited.totalPopulation.toLocaleString("en-US")}`);
console.log(`Spatial regions: ${new Set(spatial.cells.map((cell) => cell.regionId)).size}`);
console.log(`Resource deposits: ${spatial.resourceDeposits.length}`);
console.log(`Movement corridors: ${spatial.movementCorridors.length}`);
console.log(`Military personnel: ${military.reduce((sum, force) => sum + force.totalPersonnel, 0).toLocaleString("en-US")}`);
console.log(`Military formations: ${military.reduce((sum, force) => sum + force.formations.length, 0)}`);
console.log(`Cultural communities: ${cultural.communities.length}`);
console.log(`Languages: ${cultural.languages.length}`);
console.log("Political entities:");
for (const state of inhabited.states) {
  const capital = inhabited.settlements.find((settlement) => settlement.id === state.capitalSettlementId)!;
  console.log(`  ${state.name}: capital ${capital.name}, ${state.sovereignCellIds.length} cells, ${state.population.toLocaleString("en-US")} inhabitants`);
}
console.log("Government and institutions:");
for (const profile of governance) {
  const state = inhabited.states.find((entry) => entry.id === profile.stateId)!;
  console.log(`  ${state.name}: ${profile.regime.replaceAll("_", " ")}, ${profile.institutions.length} institutions, ${profile.history.length} historical milestones`);
}
console.log("Cultural and language groups:");
for (const community of cultural.communities) {
  console.log(`  ${community.name}: ${community.population.toLocaleString("en-US")} people, ${community.settlementIds.length} settlements`);
}
for (const language of cultural.languages) {
  console.log(`  Language ${language.name}: ${language.speakers.toLocaleString("en-US")} speakers`);
}
console.log(`Land: ${(world.summary.landFraction * 100).toFixed(1)}%`);
console.log(`Ocean: ${(world.summary.oceanFraction * 100).toFixed(1)}%`);
console.log(`Continental crust: ${(world.summary.continentalCrustFraction * 100).toFixed(1)}%`);
console.log("Plate boundaries:");
for (const [type, count] of Object.entries(world.summary.boundaryCounts)) {
  console.log(`  ${type.padEnd(12)} ${count}`);
}
console.log("Biomes:");
for (const [biome, count] of Object.entries(world.summary.biomeCounts)) {
  console.log(`  ${biome.padEnd(12)} ${count}`);
}

console.log("Geography diagnostics:");
console.log(`  land components                  ${diagnostics.landComponents.count}`);
console.log(`  largest land component           ${(diagnostics.landComponents.largestAreaFraction * 100).toFixed(1)}% of land`);
console.log(`  small land components             ${diagnostics.landComponents.smallComponentCount} (< ${(diagnostics.landComponents.smallComponentThreshold * 100).toFixed(1)}% of world each)`);
console.log(`  coastline                         ${Math.round(diagnostics.coastlineLengthKm).toLocaleString("en-US")} km`);
console.log(`  submerged continental crust       ${(diagnostics.submergedContinentalCrustFraction * 100).toFixed(1)}%`);
console.log(`  emergent oceanic crust            ${(diagnostics.emergentOceanicCrustFraction * 100).toFixed(1)}%`);
console.log(`  mean land elevation above sea     ${diagnostics.meanLandElevationAboveSeaLevel.toFixed(3)}`);
console.log(`  mean ocean depth below sea        ${diagnostics.meanOceanDepthBelowSeaLevel.toFixed(3)}`);
console.log("Mean elevation by boundary:");
for (const [type, value] of Object.entries(diagnostics.meanElevationByBoundary)) {
  console.log(`  ${type.padEnd(12)} ${value === null ? "n/a" : value.toFixed(3)}`);
}

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, renderWorldMapSvg(world), "utf8");
const politicalMapPath = outputPath.toLowerCase().endsWith(".svg")
  ? outputPath.slice(0, -4) + "-political.svg"
  : outputPath + "-political.svg";
await writeFile(politicalMapPath, renderStrategicMapSvg(world, inhabited), "utf8");
console.log(`Geography map exported: ${outputPath}`);
console.log(`Strategic political map exported: ${politicalMapPath}`);
