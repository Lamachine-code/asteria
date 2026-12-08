import type { GeneratedWorld, GeographicCell } from "./world.js";

const CRUST_COLORS = { continental: "#8a9a5b", oceanic: "#1d5b83" } as const;

const PLATE_COLORS = [
  "#e76f51", "#2a9d8f", "#e9c46a", "#457b9d", "#9b5de5", "#f15bb5",
  "#00bbf9", "#80b918", "#ff9f1c", "#6d597a", "#588157", "#bc6c25",
  "#4361ee", "#b56576", "#4d908e", "#f3722c", "#90be6d", "#577590",
  "#f94144", "#277da1", "#f9c74f", "#43aa8b", "#c77dff", "#f9844a",
  "#4895ef", "#b7b7a4", "#e5989b", "#52b788", "#6c757d", "#ff70a6",
  "#3a86ff", "#8338ec", "#fb5607", "#ffbe0b", "#219ebc", "#606c38",
  "#bc4749", "#386641", "#dda15e", "#5e60ce"
] as const;

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function elevationColor(cell: GeographicCell, seaLevel: number): string {
  if (cell.elevation <= seaLevel) {
    const depth = (seaLevel - cell.elevation) / Math.max(0.001, seaLevel);
    return depth > 0.45 ? "#102a43" : depth > 0.2 ? "#1d5b83" : "#4d91b3";
  }
  const height = (cell.elevation - seaLevel) / (1 - seaLevel);
  if (height > 0.78) return "#f4f1de";
  if (height > 0.58) return "#9c6644";
  if (height > 0.36) return "#bc8a5f";
  if (height > 0.16) return "#8a9a5b";
  return "#c2b280";
}

function rect(cell: GeographicCell, color: string, cellSize: number): string {
  return `<rect x="${cell.column * cellSize}" y="${cell.row * cellSize}" width="${cellSize + 0.15}" height="${cellSize + 0.15}" fill="${color}"/>`;
}

function panel(
  title: string, world: GeneratedWorld, cellSize: number,
  colorFor: (cell: GeographicCell) => string
): string {
  const width = world.config.width * cellSize;
  const height = world.config.height * cellSize;
  const cells = world.cells.map((cell) => rect(cell, colorFor(cell), cellSize)).join("");
  return `<g transform="translate(0 34)">
    <text x="0" y="-12" class="panel-title">${escapeXml(title)}</text>
    <rect width="${width}" height="${height}" fill="#0b1724"/>
    ${cells}
    <rect width="${width}" height="${height}" fill="none" stroke="#9fb3c8" stroke-opacity=".35"/>
  </g>`;
}

export function renderWorldMapSvg(world: GeneratedWorld, cellSize = 5): string {
  if (!Number.isInteger(cellSize) || cellSize < 2 || cellSize > 16) {
    throw new RangeError("cellSize must be an integer between 2 and 16");
  }
  const width = world.config.width * cellSize;
  const height = world.config.height * cellSize;
  const gap = 42;
  const panelTop = 34;
  const y1 = 34;
  const y2 = y1 + panelTop + height + gap;
  const y3 = y2 + panelTop + height + gap;
  const y4 = y3 + panelTop + height + gap;
  const legendY = y4 + panelTop + height + 22;
  const totalHeight = legendY + 22;
  const boundaries = world.cells.filter((cell) => cell.tectonicBoundary !== "none");
  const boundaryLegend = [
    ["convergent", "#ff595e", "Convergent"],
    ["divergent", "#00b4d8", "Divergent"],
    ["transform", "#ffd166", "Transform"]
  ] as const;

  const platePanel = panel("TECTONIC PLATES", world, cellSize,
    (cell) => PLATE_COLORS[cell.plateId % PLATE_COLORS.length]!);
  const crustPanel = panel("CONTINENTAL / OCEANIC CRUST", world, cellSize,
    (cell) => CRUST_COLORS[cell.crust]);
  const elevationPanel = panel("ELEVATION / BATHYMETRY", world, cellSize,
    (cell) => elevationColor(cell, world.config.seaLevel));

  const boundaryCells = new Set(boundaries.map((cell) => cell.id));
  const boundaryPanel = panel("PLATE BOUNDARIES", world, cellSize, (cell) => {
    if (!boundaryCells.has(cell.id)) return "#172b3a";
    if (cell.tectonicBoundary === "convergent") return "#ff595e";
    if (cell.tectonicBoundary === "divergent") return "#00b4d8";
    return "#ffd166";
  });

  const legend = boundaryLegend.map(([type, color, label], index) =>
    `<g transform="translate(${index * 150} 0)"><rect width="12" height="12" fill="${color}"/><text x="19" y="11" class="legend">${label}</text></g>`
  ).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">
  <title>Asteria world geography — ${escapeXml(world.seed)}</title>
  <desc>Procedural map showing tectonic plates, independent crust distribution, elevation and plate boundaries.</desc>
  <style>
    text{font-family:Inter,Segoe UI,Arial,sans-serif;fill:#e8eef4}
    .main-title{font-size:18px;font-weight:700}
    .subtitle{font-size:11px;fill:#a9bac9}
    .panel-title{font-size:12px;font-weight:700;letter-spacing:1.2px}
    .legend{font-size:10px;fill:#d7e0e8}
  </style>
  <rect width="100%" height="100%" fill="#101c29"/>
  <text x="0" y="18" class="main-title">ASTERIA — WORLD GENERATION ${world.generatorVersion}</text>
  <text x="0" y="31" class="subtitle">Seed: ${escapeXml(world.seed)} · ${world.config.plateCount} plates · Land ${(world.summary.landFraction * 100).toFixed(1)}% · Continental crust ${(world.summary.continentalCrustFraction * 100).toFixed(1)}%</text>
  <g transform="translate(0 ${y1})">${platePanel}</g>
  <g transform="translate(0 ${y2})">${crustPanel}</g>
  <g transform="translate(0 ${y3})">${elevationPanel}</g>
  <g transform="translate(0 ${y4})">${boundaryPanel}</g>
  <g transform="translate(0 ${legendY})">${legend}</g>
</svg>`;
}
