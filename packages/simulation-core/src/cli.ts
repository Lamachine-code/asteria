import { generateWorld } from "./world-generator.js";

const seedArg = process.argv.find((arg) => arg.startsWith("--seed="));
const seed = seedArg?.slice("--seed=".length) ?? "asteria-demo";
const world = generateWorld({ seed });

console.log(`Asteria world generator ${world.generatorVersion}`);
console.log(`Seed: ${world.seed}`);
console.log(`Grid: ${world.config.width} × ${world.config.height} (${world.cells.length} cells)`);
console.log(`Land: ${(world.summary.landFraction * 100).toFixed(1)}%`);
console.log(`Ocean: ${(world.summary.oceanFraction * 100).toFixed(1)}%`);
console.log("Biomes:");
for (const [biome, count] of Object.entries(world.summary.biomeCounts)) {
  console.log(`  ${biome.padEnd(12)} ${count}`);
}
