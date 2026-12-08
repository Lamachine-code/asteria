import type { GeneratedWorld, TectonicBoundary } from "./world.js";

const EARTH_RADIUS_KM = 6_371;
const BOUNDARIES: readonly TectonicBoundary[] = [
  "none", "convergent", "divergent", "transform"
];

export interface LandComponentSummary {
  readonly count: number;
  readonly largestAreaFraction: number;
  readonly smallComponentCount: number;
  readonly smallComponentThreshold: number;
}

export interface WorldGeographyDiagnostics {
  readonly landComponents: LandComponentSummary;
  readonly coastlineLengthKm: number;
  /** Fraction of continental crust that lies below sea level. */
  readonly submergedContinentalCrustFraction: number;
  /** Fraction of oceanic crust that lies above sea level. */
  readonly emergentOceanicCrustFraction: number;
  readonly meanLandElevationAboveSeaLevel: number;
  readonly meanOceanDepthBelowSeaLevel: number;
  readonly meanElevationByBoundary: Readonly<Record<TectonicBoundary, number | null>>;
}

function isLand(elevation: number, seaLevel: number): boolean {
  return elevation > seaLevel;
}

/**
 * Analyze generated geography without changing it. The grid wraps east-west,
 * while its north and south edges terminate at the poles.
 */
export function analyzeWorldGeography(world: GeneratedWorld): WorldGeographyDiagnostics {
  const { width, height, seaLevel } = world.config;
  const cells = world.cells;
  const totalArea = cells.reduce((sum, cell) => sum + cell.areaWeight, 0);
  let landArea = 0;
  let continentalArea = 0;
  let submergedContinentalArea = 0;
  let oceanicArea = 0;
  let emergentOceanicArea = 0;
  let weightedLandElevation = 0;
  let weightedOceanDepth = 0;
  let coastlineLengthKm = 0;

  const boundaryElevationSums: Record<TectonicBoundary, number> = {
    none: 0, convergent: 0, divergent: 0, transform: 0
  };
  const boundaryAreaSums: Record<TectonicBoundary, number> = {
    none: 0, convergent: 0, divergent: 0, transform: 0
  };

  for (const cell of cells) {
    const land = isLand(cell.elevation, seaLevel);
    if (land) {
      landArea += cell.areaWeight;
      weightedLandElevation += (cell.elevation - seaLevel) * cell.areaWeight;
    } else {
      weightedOceanDepth += (seaLevel - cell.elevation) * cell.areaWeight;
    }

    if (cell.crust === "continental") {
      continentalArea += cell.areaWeight;
      if (!land) submergedContinentalArea += cell.areaWeight;
    } else {
      oceanicArea += cell.areaWeight;
      if (land) emergentOceanicArea += cell.areaWeight;
    }

    boundaryElevationSums[cell.tectonicBoundary] += cell.elevation * cell.areaWeight;
    boundaryAreaSums[cell.tectonicBoundary] += cell.areaWeight;

    // Count each east-west adjacency once. Longitude wraps around the map.
    const eastColumn = (cell.column + 1) % width;
    const east = cells[cell.row * width + eastColumn]!;
    if (land !== isLand(east.elevation, seaLevel)) {
      coastlineLengthKm += (Math.PI * EARTH_RADIUS_KM) / height;
    }

    // Count each north-south adjacency once. There is no wrap over the poles.
    if (cell.row + 1 < height) {
      const south = cells[(cell.row + 1) * width + cell.column]!;
      if (land !== isLand(south.elevation, seaLevel)) {
        const boundaryLatitude = 90 - ((cell.row + 1) / height) * 180;
        const edgeLength = (2 * Math.PI * EARTH_RADIUS_KM / width)
          * Math.cos((boundaryLatitude * Math.PI) / 180);
        coastlineLengthKm += edgeLength;
      }
    }
  }

  // Connected land components use four-neighbour connectivity and wrap in
  // longitude, matching the topology used by the generated grid.
  const visited = new Uint8Array(width * height);
  const componentAreas: number[] = [];
  for (let start = 0; start < cells.length; start += 1) {
    if (visited[start] || !isLand(cells[start]!.elevation, seaLevel)) continue;

    let componentArea = 0;
    const queue = [start];
    visited[start] = 1;
    for (let cursor = 0; cursor < queue.length; cursor += 1) {
      const index = queue[cursor]!;
      const cell = cells[index]!;
      componentArea += cell.areaWeight;
      const neighbors = [
        cell.row > 0 ? index - width : -1,
        cell.row + 1 < height ? index + width : -1,
        cell.row * width + ((cell.column + width - 1) % width),
        cell.row * width + ((cell.column + 1) % width)
      ];
      for (const neighbor of neighbors) {
        if (neighbor < 0 || visited[neighbor]) continue;
        if (!isLand(cells[neighbor]!.elevation, seaLevel)) continue;
        visited[neighbor] = 1;
        queue.push(neighbor);
      }
    }
    componentAreas.push(componentArea);
  }

  componentAreas.sort((a, b) => b - a);
  const smallComponentThreshold = totalArea * 0.001;
  const largestComponentArea = componentAreas[0] ?? 0;

  const meanElevationByBoundary = Object.fromEntries(
    BOUNDARIES.map((type) => [
      type,
      boundaryAreaSums[type] > 0
        ? boundaryElevationSums[type] / boundaryAreaSums[type]
        : null
    ])
  ) as Record<TectonicBoundary, number | null>;

  return {
    landComponents: {
      count: componentAreas.length,
      largestAreaFraction: landArea > 0 ? largestComponentArea / landArea : 0,
      smallComponentCount: componentAreas.filter((area) => area < smallComponentThreshold).length,
      smallComponentThreshold: totalArea > 0 ? smallComponentThreshold / totalArea : 0
    },
    coastlineLengthKm,
    submergedContinentalCrustFraction: continentalArea > 0
      ? submergedContinentalArea / continentalArea : 0,
    emergentOceanicCrustFraction: oceanicArea > 0
      ? emergentOceanicArea / oceanicArea : 0,
    meanLandElevationAboveSeaLevel: landArea > 0 ? weightedLandElevation / landArea : 0,
    meanOceanDepthBelowSeaLevel: totalArea > landArea
      ? weightedOceanDepth / (totalArea - landArea) : 0,
    meanElevationByBoundary
  };
}
