import { SeededRandom } from "./random.js";
import type { Biome, GeneratedWorld, GeographicCell, WorldGenerationConfig } from "./world.js";
import { DEFAULT_WORLD_CONFIG } from "./world.js";

export const WORLD_GENERATOR_VERSION = "0.1.0";

const BIOMES: readonly Biome[] = [
  "ocean", "ice", "tundra", "desert", "grassland",
  "savanna", "forest", "rainforest", "alpine"
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number): number {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
}

function createNoiseField(
  random: SeededRandom,
  width: number,
  height: number,
  scale: number
): (x: number, y: number) => number {
  const gridWidth = Math.max(2, Math.round(5 * scale));
  const gridHeight = Math.max(2, Math.round(3 * scale));
  const values = Array.from({ length: gridHeight + 1 }, () =>
    Array.from({ length: gridWidth }, () => random.next())
  );

  return (x: number, y: number): number => {
    const gx = ((x / width) * gridWidth) % gridWidth;
    const gy = (y / height) * gridHeight;
    const x0 = Math.floor(gx);
    const x1 = (x0 + 1) % gridWidth;
    const y0 = Math.min(gridHeight - 1, Math.floor(gy));
    const y1 = y0 + 1;
    const tx = smoothstep(gx - x0);
    const ty = smoothstep(gy - y0);
    const a = values[y0]![x0]! * (1 - tx) + values[y0]![x1]! * tx;
    const b = values[y1]![x0]! * (1 - tx) + values[y1]![x1]! * tx;
    return a * (1 - ty) + b * ty;
  };
}

function classifyBiome(
  elevation: number,
  seaLevel: number,
  temperature: number,
  moisture: number
): Biome {
  if (elevation <= seaLevel) return "ocean";
  if (temperature < 0.12) return "ice";
  if (elevation > 0.84) return "alpine";
  if (temperature < 0.25) return "tundra";
  if (moisture < 0.18) return "desert";
  if (temperature > 0.72 && moisture > 0.68) return "rainforest";
  if (temperature > 0.62 && moisture < 0.42) return "savanna";
  if (moisture > 0.48) return "forest";
  return "grassland";
}

export function generateWorld(
  input: Partial<WorldGenerationConfig> & Pick<WorldGenerationConfig, "seed">
): GeneratedWorld {
  const config: WorldGenerationConfig = { ...DEFAULT_WORLD_CONFIG, ...input };
  validateConfig(config);

  const random = new SeededRandom(config.seed);
  const continental = createNoiseField(random, config.width, config.height, config.landmassScale);
  const detail = createNoiseField(random, config.width, config.height, config.landmassScale * 2.8);
  const climate = createNoiseField(random, config.width, config.height, config.landmassScale * 1.7);

  const cells: GeographicCell[] = [];
  const counts = Object.fromEntries(BIOMES.map((biome) => [biome, 0])) as Record<Biome, number>;
  let weightedLand = 0;
  let weightedTotal = 0;

  for (let row = 0; row < config.height; row += 1) {
    const latitude = 90 - ((row + 0.5) / config.height) * 180;
    const areaWeight = Math.max(0.02, Math.cos((latitude * Math.PI) / 180));

    for (let column = 0; column < config.width; column += 1) {
      const broad = continental(column, row);
      const fine = detail(column, row);
      const elevation = clamp01(0.12 + broad * 0.72 + (fine - 0.5) * 0.22);
      const thermalNoise = (climate(column, row) - 0.5) * config.climateVariation;
      const latitudinalTemperature = 1 - Math.abs(latitude) / 90;
      const temperature = clamp01(
        latitudinalTemperature - Math.max(0, elevation - config.seaLevel) * 0.72 + thermalNoise
      );
      const moisture = clamp01(
        0.58 - Math.abs(latitude) / 250 + (fine - 0.5) * 0.5
          + (climate(column, row) - 0.5) * 0.35
      );
      const biome = classifyBiome(elevation, config.seaLevel, temperature, moisture);

      counts[biome] += 1;
      weightedTotal += areaWeight;
      if (biome !== "ocean") weightedLand += areaWeight;

      cells.push({
        id: row * config.width + column,
        column,
        row,
        longitude: ((column + 0.5) / config.width) * 360 - 180,
        latitude,
        elevation,
        temperature,
        moisture,
        biome,
        areaWeight
      });
    }
  }

  return {
    generatorVersion: WORLD_GENERATOR_VERSION,
    seed: config.seed,
    config: Object.freeze({ ...config }),
    cells,
    summary: {
      landFraction: weightedLand / weightedTotal,
      oceanFraction: 1 - weightedLand / weightedTotal,
      biomeCounts: Object.freeze({ ...counts })
    }
  };
}

function validateConfig(config: WorldGenerationConfig): void {
  if (!config.seed.trim()) throw new Error("World seed cannot be empty");
  if (!Number.isInteger(config.width) || config.width < 12 || config.width > 720) {
    throw new RangeError("width must be an integer between 12 and 720");
  }
  if (!Number.isInteger(config.height) || config.height < 6 || config.height > 360) {
    throw new RangeError("height must be an integer between 6 and 360");
  }
  if (config.seaLevel < 0.2 || config.seaLevel > 0.8) {
    throw new RangeError("seaLevel must be between 0.2 and 0.8");
  }
  if (config.landmassScale < 0.4 || config.landmassScale > 3) {
    throw new RangeError("landmassScale must be between 0.4 and 3");
  }
  if (config.climateVariation < 0 || config.climateVariation > 0.5) {
    throw new RangeError("climateVariation must be between 0 and 0.5");
  }
}
