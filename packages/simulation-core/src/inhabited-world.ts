import { SeededRandom } from "./random.js";
import type { Biome, GeneratedWorld, GeographicCell } from "./world.js";

export interface CellHabitability {
  readonly cellId: number;
  /** Dimensionless freshwater availability proxy, 0..1. */
  readonly freshwater: number;
  /** Soil/climate suitability proxy, 0..1. */
  readonly agriculturalSuitability: number;
  readonly habitable: boolean;
}

export interface Settlement {
  readonly id: string;
  readonly name: string;
  readonly cellId: number;
  readonly stateId: string;
  readonly population: number;
  readonly type: "capital" | "city" | "town";
}

export interface PoliticalState {
  readonly id: string;
  readonly name: string;
  readonly capitalSettlementId: string;
  /** Legal sovereignty over these geographic cells. */
  readonly sovereignCellIds: readonly number[];
  /** Current civil administration; initially matches sovereignty. */
  readonly administeredCellIds: readonly number[];
  /** Effective control; initially matches administration. */
  readonly effectivelyControlledCellIds: readonly number[];
  readonly population: number;
}

export interface InhabitedWorld {
  readonly sourceSeed: string;
  readonly settlements: readonly Settlement[];
  readonly states: readonly PoliticalState[];
  readonly habitability: readonly CellHabitability[];
  readonly totalPopulation: number;
}

const NAME_A = ["A", "Bel", "Cor", "D", "El", "Far", "G", "Is", "Kor", "L", "Mor", "N"];
const NAME_B = ["ara", "en", "ora", "ia", "un", "eth", "os", "im", "al", "e"];

function makeName(random: SeededRandom): string {
  return NAME_A[random.int(0, NAME_A.length)]! + NAME_B[random.int(0, NAME_B.length)]!;
}

function cellScore(cell: GeographicCell): number {
  if (cell.biome === "ocean") return -1;
  const biomeBonus: Record<Biome, number> = {
    ocean: -1, ice: -0.8, tundra: 0.1, desert: -0.25,
    grassland: 0.45, savanna: 0.35, forest: 0.3,
    rainforest: 0.2, alpine: -0.35
  };
  return cell.moisture * 0.34 + cell.temperature * 0.22
    + biomeBonus[cell.biome] + (cell.elevation - 0.5) * -0.12;
}

function deriveHabitability(cell: GeographicCell): CellHabitability {
  const freshwater = Math.max(0, Math.min(1,
    cell.moisture * 0.62 + (cell.biome === "forest" || cell.biome === "rainforest" ? 0.16 : 0)
      + (cell.biome === "alpine" || cell.biome === "tundra" ? 0.12 : 0)
  ));
  const biomeFactor: Record<Biome, number> = {
    ocean: 0, ice: 0.02, tundra: 0.18, desert: 0.08, grassland: 0.92,
    savanna: 0.72, forest: 0.78, rainforest: 0.58, alpine: 0.12
  };
  const agriculturalSuitability = Math.max(0, Math.min(1,
    biomeFactor[cell.biome] * 0.58 + cell.moisture * 0.25 + cell.temperature * 0.17
  ));
  const habitable = cell.biome !== "ocean" && cell.biome !== "ice"
    && freshwater >= 0.16 && cell.temperature >= 0.12;
  return { cellId: cell.id, freshwater, agriculturalSuitability, habitable };
}

function distance(a: GeographicCell, b: GeographicCell, width: number): number {
  const dx0 = Math.abs(a.column - b.column);
  const dx = Math.min(dx0, width - dx0) * Math.max(0.25, Math.cos((a.latitude * Math.PI) / 180));
  return Math.hypot(dx, a.row - b.row);
}

/**
 * Creates the first inhabited/political layer for a generated world.
 * This is a deterministic MVP abstraction: states are Voronoi-like territories
 * around suitable capital sites; sovereignty, administration and effective
 * control are stored separately even though they initially coincide.
 */
export function populateWorld(world: GeneratedWorld): InhabitedWorld {
  const random = new SeededRandom(`${world.seed}:inhabited-v1`);
  const habitability = world.cells.map(deriveHabitability);
  const habitableCells = world.cells.filter((cell) => habitability[cell.id]!.habitable);
  if (habitableCells.length < 8) {
    throw new Error("World has too little habitable land to establish political states");
  }

  const desiredStates = Math.max(3, Math.min(12, Math.round(habitableCells.length / 260)));
  const candidates = [...habitableCells].sort((a, b) => cellScore(b) - cellScore(a) || a.id - b.id);
  const capitals: GeographicCell[] = [];
  const minimumCapitalDistance = Math.max(3, Math.sqrt(world.cells.length) / 18);
  for (const candidate of candidates) {
    if (capitals.every((capital) => distance(candidate, capital, world.config.width) >= minimumCapitalDistance)) {
      capitals.push(candidate);
      if (capitals.length === desiredStates) break;
    }
  }
  if (capitals.length < 2) throw new Error("Could not place enough distinct state capitals");

  const stateNames = new Set<string>();
  const statesMeta = capitals.map((capital, index) => {
    let name = makeName(random);
    while (stateNames.has(name)) name = makeName(random);
    stateNames.add(name);
    return { id: `state-${index + 1}`, name, capital };
  });

  const ownerByCell = new Map<number, number>();
  for (const cell of world.cells) {
    if (cell.biome === "ocean") continue;
    let nearest = -1;
    let nearestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < capitals.length; index += 1) {
      const candidateDistance = distance(cell, capitals[index]!, world.config.width);
      if (candidateDistance < nearestDistance) {
        nearestDistance = candidateDistance;
        nearest = index;
      }
    }
    if (nearest >= 0) ownerByCell.set(cell.id, nearest);
  }

  const settlementCells: { cell: GeographicCell; type: Settlement["type"]; stateIndex: number }[] = [];
  for (let index = 0; index < capitals.length; index += 1) {
    settlementCells.push({ cell: capitals[index]!, type: "capital", stateIndex: index });
  }
  const settlementCandidates = [...habitableCells].sort((a, b) =>
    cellScore(b) - cellScore(a) || a.id - b.id
  );
  const minSettlementDistance = Math.max(2, Math.sqrt(world.cells.length) / 42);
  for (const candidate of settlementCandidates) {
    if (settlementCells.some((entry) => distance(candidate, entry.cell, world.config.width) < minSettlementDistance)) continue;
    const stateIndex = ownerByCell.get(candidate.id);
    if (stateIndex === undefined) continue;
    settlementCells.push({
      cell: candidate,
      type: settlementCells.length % 4 === 0 ? "city" : "town",
      stateIndex
    });
    if (settlementCells.length >= Math.max(12, Math.floor(habitableCells.length / 32))) break;
  }

  const settlements: Settlement[] = settlementCells.map((entry, index) => {
    const suitability = cellScore(entry.cell);
    const base = entry.type === "capital" ? 180_000 : entry.type === "city" ? 75_000 : 18_000;
    const population = Math.round(base * (0.7 + random.next() * 0.8) * (1 + Math.max(0, suitability)));
    return {
      id: `settlement-${index + 1}`,
      name: makeName(random),
      cellId: entry.cell.id,
      stateId: `state-${entry.stateIndex + 1}`,
      population,
      type: entry.type
    };
  });

  const states: PoliticalState[] = statesMeta.map((meta, index) => {
    const sovereignCellIds = [...ownerByCell.entries()]
      .filter(([, owner]) => owner === index).map(([cellId]) => cellId);
    const statePopulation = settlements
      .filter((settlement) => settlement.stateId === meta.id)
      .reduce((sum, settlement) => sum + settlement.population, 0);
    return {
      id: meta.id,
      name: meta.name,
      capitalSettlementId: settlements.find((settlement) => settlement.cellId === meta.capital.id)!.id,
      sovereignCellIds,
      administeredCellIds: [...sovereignCellIds],
      effectivelyControlledCellIds: [...sovereignCellIds],
      population: statePopulation
    };
  });

  return {
    sourceSeed: world.seed,
    settlements,
    states,
    habitability,
    totalPopulation: settlements.reduce((sum, settlement) => sum + settlement.population, 0)
  };
}
