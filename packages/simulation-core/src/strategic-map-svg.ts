import type { InhabitedWorld } from "./inhabited-world.js";
import type { GeneratedWorld, GeographicCell } from "./world.js";

const STATE_COLORS = [
  "#c65f55", "#4e8fbd", "#b78a43", "#6d9b72", "#9474ad", "#bd7297",
  "#5c9c9b", "#a6a34f", "#8a6e59", "#6f82b5", "#c17b48", "#718c87"
] as const;

function escapeXml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function cellRect(cell: GeographicCell, fill: string, cellSize: number): string {
  return `<rect x="${cell.column * cellSize}" y="${cell.row * cellSize}" width="${cellSize + 0.12}" height="${cellSize + 0.12}" fill="${fill}" stroke="#172638" stroke-width=".22"/>`;
}

/** Renders the initial sovereign map, settlements and a compact state legend. */
export function renderStrategicMapSvg(
  world: GeneratedWorld,
  inhabited: InhabitedWorld,
  cellSize = 7
): string {
  if (!Number.isInteger(cellSize) || cellSize < 3 || cellSize > 20) {
    throw new RangeError("cellSize must be an integer between 3 and 20");
  }
  if (inhabited.sourceSeed !== world.seed) {
    throw new Error("Geographic and inhabited worlds must share the same seed");
  }

  const stateByCell = new Map<number, number>();
  inhabited.states.forEach((state, index) => {
    for (const cellId of state.sovereignCellIds) {
      if (stateByCell.has(cellId)) throw new Error(`Overlapping sovereignty at cell ${cellId}`);
      stateByCell.set(cellId, index);
    }
  });

  const mapWidth = world.config.width * cellSize;
  const mapHeight = world.config.height * cellSize;
  const legendColumns = 3;
  const legendRows = Math.ceil(inhabited.states.length / legendColumns);
  const legendTop = mapHeight + 54;
  const totalHeight = legendTop + legendRows * 30 + 18;
  const cells = world.cells.map((cell) => {
    if (cell.biome === "ocean") return cellRect(cell, "#173e59", cellSize);
    const stateIndex = stateByCell.get(cell.id);
    return cellRect(cell, stateIndex === undefined ? "#777b78" : STATE_COLORS[stateIndex % STATE_COLORS.length]!, cellSize);
  }).join("");

  const settlements = inhabited.settlements.map((settlement) => {
    const x = (settlement.cellId % world.config.width + 0.5) * cellSize;
    const y = (Math.floor(settlement.cellId / world.config.width) + 0.5) * cellSize;
    const capital = settlement.type === "capital";
    const radius = capital ? 3.6 : settlement.type === "city" ? 2.5 : 1.6;
    const marker = `<circle cx="${x}" cy="${y}" r="${radius}" fill="${capital ? "#fff4cf" : "#f5f1e8"}" stroke="#172638" stroke-width="1"><title>${escapeXml(settlement.name)} — ${settlement.population.toLocaleString("en-US")}</title></circle>`;
    const label = capital || settlement.type === "city"
      ? `<text x="${x + radius + 2}" y="${y - radius - 1}" class="${capital ? "capital-label" : "city-label"}">${escapeXml(settlement.name)}</text>`
      : "";
    return marker + label;
  }).join("");

  const legend = inhabited.states.map((state, index) => {
    const column = index % legendColumns;
    const row = Math.floor(index / legendColumns);
    const x = column * (mapWidth / legendColumns);
    const y = legendTop + row * 30;
    const color = STATE_COLORS[index % STATE_COLORS.length]!;
    return `<g transform="translate(${x} ${y})"><rect width="13" height="13" rx="2" fill="${color}"/><text x="20" y="11" class="legend-label">${escapeXml(state.name)}</text><text x="20" y="23" class="legend-detail">${state.population.toLocaleString("en-US")} inhabitants</text></g>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${mapWidth}" height="${totalHeight}" viewBox="0 0 ${mapWidth} ${totalHeight}">
  <title>Asteria — strategic political map — ${escapeXml(world.seed)}</title>
  <desc>Initial sovereign territories, capitals, cities and settlements for the generated world.</desc>
  <style>
    text{font-family:Inter,Segoe UI,Arial,sans-serif;fill:#e8eef4}
    .main-title{font-size:18px;font-weight:700}
    .subtitle{font-size:11px;fill:#a9bac9}
    .capital-label{font-size:10px;font-weight:700;paint-order:stroke;stroke:#101c29;stroke-width:2.6px;stroke-linejoin:round}
    .city-label{font-size:8px;paint-order:stroke;stroke:#101c29;stroke-width:2px;stroke-linejoin:round}
    .legend-label{font-size:11px;font-weight:700}
    .legend-detail{font-size:9px;fill:#a9bac9}
  </style>
  <rect width="100%" height="100%" fill="#101c29"/>
  <text x="0" y="19" class="main-title">ASTERIA — POLITICAL MAP</text>
  <text x="0" y="34" class="subtitle">Seed: ${escapeXml(world.seed)} · ${inhabited.states.length} states · ${inhabited.settlements.length} settlements · initial sovereignty</text>
  <g transform="translate(0 44)"><rect width="${mapWidth}" height="${mapHeight}" fill="#173e59"/>${cells}${settlements}</g>
  <g>${legend}</g>
</svg>`;
}
