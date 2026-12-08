export type Biome =
  | "ocean" | "ice" | "tundra" | "desert" | "grassland"
  | "savanna" | "forest" | "rainforest" | "alpine";

export interface WorldGenerationConfig {
  seed: string;
  width: number;
  height: number;
  seaLevel: number;
  landmassScale: number;
  climateVariation: number;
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
  readonly areaWeight: number;
}

export interface GeneratedWorld {
  readonly generatorVersion: string;
  readonly seed: string;
  readonly config: Readonly<WorldGenerationConfig>;
  readonly cells: readonly GeographicCell[];
  readonly summary: {
    readonly landFraction: number;
    readonly oceanFraction: number;
    readonly biomeCounts: Readonly<Record<Biome, number>>;
  };
}

export const DEFAULT_WORLD_CONFIG: Omit<WorldGenerationConfig, "seed"> = {
  width: 144,
  height: 72,
  seaLevel: 0.49,
  landmassScale: 1,
  climateVariation: 0.12
};
