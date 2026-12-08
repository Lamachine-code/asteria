import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { generateWorld } from "./world-generator.js";
import { renderWorldMapSvg } from "./world-map-svg.js";

const seedArg = process.argv.find((arg) => arg.startsWith("--seed="));
const exportArg = process.argv.find((arg) => arg.startsWith("--export="));
const seed = seedArg?.slice("--seed=".length) ?? "asteria-demo";
const safeSeed = seed.replace(/[^a-zA-Z0-9_-]/g, "_");
const outputPath = resolve(
  exportArg?.slice("--export=".length) ?? `artifacts/asteria-${safeSeed}-geography.svg`
);

const world = generateWorld({ seed });

console.log(`Asteria world generator ${world.generatorVersion}`);
console.log(`Seed: ${world.seed}`);
console.log(`Grid: ${world.config.width} × ${world.config.height} (${world.cells.length} cells)`);
console.log(`Plates: ${world.plates.length}`);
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

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, renderWorldMapSvg(world), "utf8");
console.log(`Map exported: ${outputPath}`);
