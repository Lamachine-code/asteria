import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import type { GeneratedWorld, GeographicCell } from "./world.js";

export type ResourceType = "food" | "freshwater" | "timber" | "minerals" | "energy" | "fossilFuels";

export interface SpatialCell {
  readonly cellId: number;
  readonly neighborIds: readonly number[];
  readonly areaKm2: number;
  readonly regionId: string;
}

export interface ResourcePotential {
  readonly cellId: number;
  readonly values: Readonly<Record<ResourceType, number>>;
}

export interface ResourceDeposit {
  readonly id: string;
  readonly cellId: number;
  readonly type: ResourceType;
  /** Relative abundance proxy, not a measured physical quantity. */
  readonly abundance: number;
}

export interface MovementCorridor {
  readonly id: string;
  readonly stateId: string;
  readonly fromSettlementId: string;
  readonly toSettlementId: string;
  readonly cellIds: readonly number[];
  readonly mode: "road" | "track";
  /** Relative ease of movement, 0..1. */
  readonly accessibility: number;
}

export interface SpatialWorld {
  readonly sourceSeed: string;
  readonly cells: readonly SpatialCell[];
  readonly resourcePotentials: readonly ResourcePotential[];
  readonly resourceDeposits: readonly ResourceDeposit[];
  readonly movementCorridors: readonly MovementCorridor[];
}

const EARTH_RADIUS_KM = 6_371;
const RESOURCE_TYPES: readonly ResourceType[] = [
  "food", "freshwater", "timber", "minerals", "energy", "fossilFuels"
];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Returns the four cardinal neighbors; longitude wraps, latitude does not. */
export function getCellNeighbors(
  cellId: number,
  width: number,
  height: number
): readonly number[] {
  if (!Number.isInteger(cellId) || cellId < 0 || cellId >= width * height) {
    throw new RangeError("cellId is outside the grid");
  }
  const row = Math.floor(cellId / width);
  const column = cellId % width;
  const neighbors: number[] = [];
  if (row > 0) neighbors.push((row - 1) * width + column);
  neighbors.push(row * width + ((column + width - 1) % width));
  neighbors.push(row * width + ((column + 1) % width));
  if (row < height - 1) neighbors.push((row + 1) * width + column);
  return neighbors;
}

/** Spherical area of one regular latitude/longitude grid cell. */
export function getCellAreaKm2(
  row: number,
  width: number,
  height: number
): number {
  if (!Number.isInteger(row) || row < 0 || row >= height || width < 1 || height < 1) {
    throw new RangeError("Invalid grid dimensions or row");
  }
  const radians = Math.PI / 180;
  const north = (90 - (row / height) * 180) * radians;
  const south = (90 - ((row + 1) / height) * 180) * radians;
  const longitudeSpan = (360 / width) * radians;
  return EARTH_RADIUS_KM ** 2 * longitudeSpan * (Math.sin(north) - Math.sin(south));
}

/** Great-circle distance using the haversine formula. */
export function distanceKm(a: GeographicCell, b: GeographicCell): number {
  const radians = Math.PI / 180;
  const lat1 = a.latitude * radians;
  const lat2 = b.latitude * radians;
  const deltaLat = (b.latitude - a.latitude) * radians;
  let deltaLon = (b.longitude - a.longitude) * radians;
  if (deltaLon > Math.PI) deltaLon -= 2 * Math.PI;
  if (deltaLon < -Math.PI) deltaLon += 2 * Math.PI;
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(clamp01(h)));
}

function deriveResourceValues(
  cell: GeographicCell,
  freshwater: number,
  agriculture: number
): Record<ResourceType, number> {
  const forest = cell.biome === "forest" ? 0.82
    : cell.biome === "rainforest" ? 0.95
      : cell.biome === "tundra" ? 0.12 : 0.04;
  const minerals = clamp01(0.12 + cell.tectonicStress * 0.52
    + Math.abs(cell.elevation - 0.5) * 0.34);
  const solar = clamp01(cell.temperature * 0.8 + (1 - cell.moisture) * 0.2);
  const wind = clamp01(0.25 + cell.tectonicStress * 0.18
    + (cell.biome === "alpine" || cell.biome === "tundra" ? 0.24 : 0));
  // Low-relief continental areas with limited tectonic disruption approximate
  // sedimentary basins. This is a relative prospectivity index, not a reserve estimate.
  const basinShape = clamp01(1 - Math.abs(cell.elevation - 0.38) * 2.1);
  const sedimentaryBasin = cell.crust === "continental"
    ? clamp01(basinShape * (0.82 - cell.tectonicStress * 0.52) * 0.92
      + cell.moisture * 0.08)
    : 0;
  return {
    food: agriculture,
    freshwater,
    timber: forest,
    minerals,
    energy: clamp01(solar * 0.62 + wind * 0.38),
    fossilFuels: sedimentaryBasin
  };
}

function buildCorridors(
  world: GeneratedWorld,
  inhabited: InhabitedWorld
): MovementCorridor[] {
  const { width, height } = world.config;
  const byId = world.cells;
  const land = world.cells.map((cell) => cell.biome !== "ocean");
  const settlementsById = new Map(inhabited.settlements.map((entry) => [entry.id, entry]));
  const corridors: MovementCorridor[] = [];

  for (const state of inhabited.states) {
    const capital = settlementsById.get(state.capitalSettlementId);
    if (!capital) continue;
    for (const settlement of inhabited.settlements) {
      if (settlement.stateId !== state.id || settlement.id === capital.id) continue;
      const parent = new Int32Array(width * height).fill(-2);
      const queue = new Int32Array(width * height);
      let head = 0;
      let tail = 0;
      queue[tail++] = settlement.cellId;
      parent[settlement.cellId] = -1;
      let found = settlement.cellId === capital.cellId;

      while (head < tail && !found) {
        const current = queue[head++]!;
        for (const next of getCellNeighbors(current, width, height)) {
          if (!land[next] || parent[next] !== -2) continue;
          parent[next] = current;
          if (next === capital.cellId) {
            found = true;
            break;
          }
          queue[tail++] = next;
        }
      }
      if (!found) continue;

      const path: number[] = [];
      let cursor = capital.cellId;
      while (cursor !== -1) {
        path.push(cursor);
        cursor = parent[cursor]!;
      }
      path.reverse();
      const meanRuggedness = path.reduce((sum, id) => {
        const cell = byId[id]!;
        return sum + Math.abs(cell.elevation - 0.5) * 0.7
          + (cell.biome === "alpine" ? 0.3 : 0);
      }, 0) / path.length;
      corridors.push({
        id: `corridor-${settlement.id}-${capital.id}`,
        stateId: state.id,
        fromSettlementId: settlement.id,
        toSettlementId: capital.id,
        cellIds: path,
        mode: settlement.type === "city" ? "road" : "track",
        accessibility: clamp01(1 - meanRuggedness)
      });
    }
  }
  return corridors;
}

/**
 * Builds stable spatial contracts and first-pass strategic geography.
 * Resource values are relative suitability proxies; they are not production
 * rates or proven reserves. Corridors are land-only paths to each capital.
 */
export function buildSpatialWorld(
  world: GeneratedWorld,
  inhabited: InhabitedWorld
): SpatialWorld {
  if (inhabited.sourceSeed !== world.seed) {
    throw new Error("Geographic and inhabited worlds must share the same seed");
  }
  const random = new SeededRandom(`${world.seed}:resources-v1`);
  const habitability = new Map(inhabited.habitability.map((entry) => [entry.cellId, entry]));
  const cells: SpatialCell[] = world.cells.map((cell) => ({
    cellId: cell.id,
    neighborIds: getCellNeighbors(cell.id, world.config.width, world.config.height),
    areaKm2: getCellAreaKm2(cell.row, world.config.width, world.config.height),
    regionId: `region-${Math.floor(cell.row / 6) + 1}-${Math.floor(cell.column / 12) + 1}`
  }));

  const resourcePotentials: ResourcePotential[] = [];
  const resourceDeposits: ResourceDeposit[] = [];
  for (const cell of world.cells) {
    if (cell.biome === "ocean") continue;
    const suitability = habitability.get(cell.id)!;
    const values = deriveResourceValues(
      cell, suitability.freshwater, suitability.agriculturalSuitability
    );
    resourcePotentials.push({ cellId: cell.id, values });
    for (const type of RESOURCE_TYPES) {
      const abundance = values[type] * (0.82 + random.next() * 0.36);
      if (abundance >= 0.68) {
        resourceDeposits.push({
          id: `deposit-${type}-${cell.id}`,
          cellId: cell.id,
          type,
          abundance: clamp01(abundance)
        });
      }
    }
  }

  return {
    sourceSeed: world.seed,
    cells,
    resourcePotentials,
    resourceDeposits,
    movementCorridors: buildCorridors(world, inhabited)
  };
}
