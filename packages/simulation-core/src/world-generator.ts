import { SeededRandom } from "./random.js";
import type {
  Biome, GeneratedWorld, GeographicCell, TectonicBoundary,
  TectonicPlate, WorldGenerationConfig
} from "./world.js";
import { DEFAULT_WORLD_CONFIG } from "./world.js";

export const WORLD_GENERATOR_VERSION = "0.3.2";

const BIOMES: readonly Biome[] = [
  "ocean", "ice", "tundra", "desert", "grassland",
  "savanna", "forest", "rainforest", "alpine"
];
const BOUNDARIES: readonly TectonicBoundary[] = ["none", "convergent", "divergent", "transform"];

interface PlateSeed {
  readonly x: number;
  readonly y: number;
  readonly plate: TectonicPlate;
}

interface BoundaryEffect {
  readonly type: TectonicBoundary;
  readonly stress: number;
  readonly elevation: number;
}

interface PlateInteraction {
  readonly type: TectonicBoundary;
  readonly stress: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number): number {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
}

function createNoiseField(
  random: SeededRandom, width: number, height: number, scale: number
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

function createPlates(random: SeededRandom, count: number): PlateSeed[] {
  return Array.from({ length: count }, (_, id) => {
    const angle = random.range(0, Math.PI * 2);
    const speed = random.range(0.25, 1);
    const crust = "oceanic" as const;
    return {
      x: random.next(),
      y: random.range(0.08, 0.92),
      plate: {
        id, crust,
        velocityX: Math.cos(angle) * speed,
        velocityY: Math.sin(angle) * speed
      }
    };
  });
}

function wrappedDistanceX(a: number, b: number): number {
  const distance = Math.abs(a - b);
  return Math.min(distance, 1 - distance);
}

function wrappedDeltaX(from: number, to: number): number {
  let delta = to - from;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  return delta;
}

function assignPlates(
  width: number, height: number, seeds: readonly PlateSeed[]
): number[] {
  const result = new Array<number>(width * height);
  for (let row = 0; row < height; row += 1) {
    const y = (row + 0.5) / height;
    for (let column = 0; column < width; column += 1) {
      const x = (column + 0.5) / width;
      let nearest = 0;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const seed of seeds) {
        const dx = wrappedDistanceX(x, seed.x) * Math.max(0.15, Math.cos((y - 0.5) * Math.PI));
        const dy = y - seed.y;
        const distance = dx * dx + dy * dy;
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearest = seed.plate.id;
        }
      }
      result[row * width + column] = nearest;
    }
  }
  return result;
}

/** Classifies an entire plate-pair interface from one shared geometric normal. */
/**
 * Select continental plates by their actual surface area rather than by count.
 * This prevents a few unusually large random plates from dominating land
 * coverage. The subset-sum search is deterministic and targets 42% of area.
 */
function balanceContinentalCrust(
  seeds: readonly PlateSeed[], assignments: readonly number[],
  width: number, height: number
): PlateSeed[] {
  const areas = new Array<number>(seeds.length).fill(0);
  let totalArea = 0;

  for (let row = 0; row < height; row += 1) {
    const latitude = 90 - ((row + 0.5) / height) * 180;
    const rowArea = Math.max(0.02, Math.cos((latitude * Math.PI) / 180));
    totalArea += rowArea * width;
    for (let column = 0; column < width; column += 1) {
      areas[assignments[row * width + column]!]! += rowArea;
    }
  }

  const units = areas.map((area) => Math.round((area / totalArea) * 10000));
  const states = new Map<string, number[]>();
  states.set("0:0", []);

  for (let plateId = 0; plateId < seeds.length; plateId += 1) {
    const additions = new Map<string, number[]>();
    for (const [key, selected] of states) {
      const [sumText, countText] = key.split(":");
      const sum = Number(sumText) + units[plateId]!;
      const count = Number(countText) + 1;
      const nextKey = `${sum}:${count}`;
      if (!states.has(nextKey) && !additions.has(nextKey)) {
        additions.set(nextKey, [...selected, plateId]);
      }
    }
    for (const [key, selected] of additions) states.set(key, selected);
  }

  const target = 4200;
  const preferredCount = seeds.length * 0.45;
  let best: number[] | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  let bestCountDistance = Number.POSITIVE_INFINITY;

  for (const [key, selected] of states) {
    const [sumText, countText] = key.split(":");
    const count = Number(countText);
    if (count < 2 || count > seeds.length - 2) continue;
    const distance = Math.abs(Number(sumText) - target);
    const countDistance = Math.abs(count - preferredCount);
    if (distance < bestDistance
      || (distance === bestDistance && countDistance < bestCountDistance)) {
      best = selected;
      bestDistance = distance;
      bestCountDistance = countDistance;
    }
  }

  const continentalIds = new Set(best ?? []);
  return seeds.map((seed) => ({
    ...seed,
    plate: {
      ...seed.plate,
      crust: continentalIds.has(seed.plate.id) ? "continental" : "oceanic"
    }
  }));
}

function classifyPlateInteraction(a: PlateSeed, b: PlateSeed): PlateInteraction {
  const dx = wrappedDeltaX(a.x, b.x);
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const nx = dx / length;
  const ny = dy / length;
  const relativeX = a.plate.velocityX - b.plate.velocityX;
  const relativeY = a.plate.velocityY - b.plate.velocityY;
  const normalMotion = relativeX * nx + relativeY * ny;
  const shearMotion = Math.abs(relativeX * ny - relativeY * nx);
  const convergence = clamp01(normalMotion / 2);
  const divergence = clamp01(-normalMotion / 2);
  const shear = clamp01(shearMotion / 2);

  if (convergence >= divergence && convergence >= shear) {
    return { type: "convergent", stress: convergence };
  }
  if (divergence >= shear) {
    return { type: "divergent", stress: divergence };
  }
  return { type: "transform", stress: shear };
}

function boundaryElevation(
  current: TectonicPlate, other: TectonicPlate, interaction: PlateInteraction
): number {
  const { type, stress } = interaction;
  if (type === "convergent") {
    if (current.crust === "continental" && other.crust === "continental") {
      return 0.10 + stress * 0.22;
    }
    if (current.crust === "continental" || other.crust === "continental") {
      return current.crust === "continental"
        ? 0.07 + stress * 0.14
        : -0.09 - stress * 0.08;
    }
    return -0.10 - stress * 0.08;
  }
  if (type === "divergent") {
    return current.crust === "oceanic"
      ? 0.035 + stress * 0.07
      : -0.035 - stress * 0.045;
  }
  return 0;
}

function getBoundaryEffect(
  plateId: number, column: number, row: number, width: number, height: number,
  assignments: readonly number[], plates: readonly PlateSeed[],
  interactions: readonly (readonly (PlateInteraction | null)[])[]
): BoundaryEffect {
  let strongest: BoundaryEffect = { type: "none", stress: 0, elevation: 0 };
  const neighbors = [
    { x: -1, y: 0 }, { x: 1, y: 0 },
    { x: 0, y: -1 }, { x: 0, y: 1 }
  ];

  for (const neighbor of neighbors) {
    const x = (column + neighbor.x + width) % width;
    const y = row + neighbor.y;
    if (y < 0 || y >= height) continue;
    const otherId = assignments[y * width + x]!;
    if (otherId === plateId) continue;

    const low = Math.min(plateId, otherId);
    const high = Math.max(plateId, otherId);
    const interaction = interactions[low]![high];
    if (!interaction || interaction.stress <= strongest.stress) continue;

    strongest = {
      type: interaction.type,
      stress: interaction.stress,
      elevation: boundaryElevation(plates[plateId]!.plate, plates[otherId]!.plate, interaction)
    };
  }
  return strongest;
}

function classifyBiome(
  elevation: number, seaLevel: number, temperature: number, moisture: number
): Biome {
  if (elevation <= seaLevel) return "ocean";
  if (elevation > 0.84) return "alpine";
  if (temperature < 0.12) return "ice";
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
  const continentalMass = createNoiseField(random, config.width, config.height, config.landmassScale * 0.65);
  const detail = createNoiseField(random, config.width, config.height, config.landmassScale * 2.8);
  const climate = createNoiseField(random, config.width, config.height, config.landmassScale * 1.7);
  const initialPlateSeeds = createPlates(random, config.plateCount);
  const plateAssignments = assignPlates(config.width, config.height, initialPlateSeeds);
  const plateSeeds = balanceContinentalCrust(
    initialPlateSeeds, plateAssignments, config.width, config.height
  );
  const plates = plateSeeds.map((seed) => seed.plate);
  const interactions: (PlateInteraction | null)[][] = Array.from(
    { length: config.plateCount }, () => Array<PlateInteraction | null>(config.plateCount).fill(null)
  );
  for (let a = 0; a < plateSeeds.length; a += 1) {
    for (let b = a + 1; b < plateSeeds.length; b += 1) {
      interactions[a]![b] = classifyPlateInteraction(plateSeeds[a]!, plateSeeds[b]!);
    }
  }

  const cells: GeographicCell[] = [];
  const counts = Object.fromEntries(BIOMES.map((biome) => [biome, 0])) as Record<Biome, number>;
  const boundaryCounts = Object.fromEntries(BOUNDARIES.map((type) => [type, 0])) as Record<TectonicBoundary, number>;
  let weightedLand = 0;
  let weightedTotal = 0;

  for (let row = 0; row < config.height; row += 1) {
    const latitude = 90 - ((row + 0.5) / config.height) * 180;
    const areaWeight = Math.max(0.02, Math.cos((latitude * Math.PI) / 180));

    for (let column = 0; column < config.width; column += 1) {
      const id = row * config.width + column;
      const plateId = plateAssignments[id]!;
      const plate = plates[plateId]!;
      const boundary = getBoundaryEffect(
        plateId, column, row, config.width, config.height,
        plateAssignments, plateSeeds, interactions
      );
      const massSignal = continentalMass(column, row) * 0.72
        + (plate.crust === "continental" ? 0.38 : 0.12);
      // Continental crust raises the baseline, while the low-frequency field
      // merges neighboring plates into broad landmasses and leaves oceanic gaps.
      const continentality = smoothstep((massSignal - 0.34) / 0.38);
      const fine = detail(column, row);
      const crustBase = 0.30 + continentality * 0.38;
      const localRelief = (fine - 0.5) * 0.10;
      const elevation = clamp01(crustBase + localRelief + boundary.elevation);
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
      boundaryCounts[boundary.type] += 1;
      weightedTotal += areaWeight;
      if (biome !== "ocean") weightedLand += areaWeight;

      cells.push({
        id, column, row,
        longitude: ((column + 0.5) / config.width) * 360 - 180,
        latitude, elevation, temperature, moisture, biome, areaWeight,
        plateId, tectonicBoundary: boundary.type, tectonicStress: boundary.stress
      });
    }
  }

  return {
    generatorVersion: WORLD_GENERATOR_VERSION,
    seed: config.seed,
    config: Object.freeze({ ...config }),
    plates,
    cells,
    summary: {
      landFraction: weightedLand / weightedTotal,
      oceanFraction: 1 - weightedLand / weightedTotal,
      biomeCounts: Object.freeze({ ...counts }),
      boundaryCounts: Object.freeze({ ...boundaryCounts })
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
  if (!Number.isInteger(config.plateCount) || config.plateCount < 4 || config.plateCount > 40) {
    throw new RangeError("plateCount must be an integer between 4 and 40");
  }
}
