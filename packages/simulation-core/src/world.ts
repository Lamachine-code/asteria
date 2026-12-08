export type Biome =
  | "ocean" | "ice" | "tundra" | "desert" | "grassland"
  | "savanna" | "forest" | "rainforest" | "alpine";

export type CrustType = "continental" | "oceanic";
export type TectonicBoundary = "none" | "convergent" | "divergent" | "transform";

export interface WorldGenerationConfig {
  seed: string;
  width: number;
  height: number;
  seaLevel: number;
  landmassScale: number;
  climateVariation: number;
  plateCount: number;
}

export interface TectonicPlate {
  readonly id: number;
  /** Direction of motion in grid-local coordinates, in normalized units. */
  readonly velocityX: number;
  readonly velocityY: number;
}

export interface GeographicCell {
  readonly id: number;
  readonly column: number;
  readonly row: number;
  readonly longitude: number;
  readonly latitude: number;
  readonly elevation: number;
  readonly temperature: number;
  readonly moisture: number;
  readonly biome: Biome;
  readonly crust: CrustType;
  readonly areaWeight: number;
  readonly plateId: number;
  readonly tectonicBoundary: TectonicBoundary;
  /** Normalized intensity of local plate interaction. */
  readonly tectonicStress: number;
}

export interface GeneratedWorld {
  readonly generatorVersion: string;
  readonly seed: string;
  readonly config: Readonly<WorldGenerationConfig>;
  readonly plates: readonly TectonicPlate[];
  readonly cells: readonly GeographicCell[];
  readonly summary: {
    readonly landFraction: number;
    readonly oceanFraction: number;
    readonly continentalCrustFraction: number;
    readonly biomeCounts: Readonly<Record<Biome, number>>;
    readonly boundaryCounts: Readonly<Record<TectonicBoundary, number>>;
  };
}

export const DEFAULT_WORLD_CONFIG: Omit<WorldGenerationConfig, "seed"> = {
  width: 144,
  height: 72,
  seaLevel: 0.49,
  landmassScale: 1,
  climateVariation: 0.12,
  plateCount: 14
};
