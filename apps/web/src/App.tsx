import { useEffect, useMemo, useState } from "react";
import { estimatePolicyEffectiveness } from "../../../packages/simulation-core/src/player-agency";
import { generateMilitaryPresence } from "../../../packages/simulation-core/src/military-presence";
import { generateCulturalWorld } from "../../../packages/simulation-core/src/culture-language";
import type { PoliticalState } from "../../../packages/simulation-core/src/inhabited-world";
import type { Biome } from "../../../packages/simulation-core/src/world";
import {
  advanceSimulation, applyPlayerPolicy, createNewSimulation, parseSaveGame, serializeSaveGame,
  setSimulationSpeed, setSimulationStatus
} from "../../../packages/simulation-core/src/simulation-runtime";
import type { SimulationSpeed } from "../../../packages/simulation-core/src/simulation-runtime";
import { getPublicElectorateEstimate } from "../../../packages/simulation-core/src/voter-preferences";

const COLORS = ["#c65f55", "#4e8fbd", "#b78a43", "#6d9b72", "#9474ad", "#bd7297", "#5c9c9b", "#a6a34f", "#8a6e59", "#6f82b5", "#c17b48", "#718c87"];
const BIOME_COLORS: Record<Biome, string> = {
  ocean: "#173e59", ice: "#c4d7dc", tundra: "#9daea2", desert: "#c9a66b",
  grassland: "#82966a", savanna: "#b1a05e", forest: "#496e57",
  rainforest: "#285b4a", alpine: "#a5a7a3"
};
const REGIME_LABELS: Record<string, string> = {
  parliamentary_republic: "République parlementaire",
  presidential_republic: "République présidentielle",
  constitutional_monarchy: "Monarchie constitutionnelle",
  absolute_monarchy: "Monarchie absolue",
  one_party_state: "État à parti unique",
  military_junta: "Junte militaire",
  transitional_council: "Conseil de transition"
};
const INSTITUTION_LABELS: Record<string, string> = {
  government: "Gouvernement", civil_service: "Administration", justice: "Justice",
  police: "Police", armed_forces: "Forces armées", public_services: "Services publics"
};
const POLICY_LABELS = {
  socialProtection: "Protection sociale",
  defense: "Défense",
  economicRegulation: "Régulation économique",
  infrastructure: "Infrastructures"
} as const;
const fmt = (value: number) => Math.round(value).toLocaleString("fr-FR");
const pct = (value: number) => `${Math.round(value * 100)} %`;
const compact = (value: number) => new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 }).format(value);

export default function App() {
  const [game, setGame] = useState(() => {
    try {
      const saved = localStorage.getItem("asteria.save.v1");
      if (saved) return parseSaveGame(saved);
    } catch {
      // An incompatible or damaged local save must not prevent a new game.
    }
    return createNewSimulation("asteria-demo");
  });
  useEffect(() => {
    try { localStorage.setItem("asteria.save.v1", serializeSaveGame(game)); } catch { /* Storage may be unavailable or full. */ }
  }, [game]);
  useEffect(() => {
    if (game.status !== "running") return;
    const timer = window.setInterval(() => {
      setGame((current) => advanceSimulation(current, current.speed));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [game.status, game.speed]);
  const simulation = useMemo(() => {
    const { world, inhabited } = game;
    const governance = game.governance;
    return {
      world, inhabited, governance,
      military: generateMilitaryPresence(inhabited, governance, game.economies),
      cultures: generateCulturalWorld(inhabited, world.config.width)
    };
  }, [game.world, game.inhabited, game.governance, game.economies]);
  const [selectedStateId, setSelectedStateId] = useState<string | null>(simulation.inhabited.states[0]?.id ?? null);
  const [mapMode, setMapMode] = useState<"politique" | "relief">("politique");
  const [activeTab, setActiveTab] = useState<"overview" | "institutions" | "society" | "politics" | "defense" | "economy" | "resources" | "journal">("overview");
  const [panelOpen, setPanelOpen] = useState(true);
  const [showSettlements, setShowSettlements] = useState(true);

  const { world, inhabited, governance, military, cultures } = simulation;
  const selectedState = inhabited.states.find((state) => state.id === selectedStateId) ?? null;
  const selectedGovernance = governance.find((entry) => entry.stateId === selectedStateId);
  const selectedMilitary = military.find((entry) => entry.stateId === selectedStateId);
  const selectedEconomy = game.economies.find((entry) => entry.stateId === selectedStateId);
  const selectedForestStock = useMemo(() => {
    if (!selectedState) return null;
    const conditionByCell = new Map(game.environment.map((entry) => [entry.cellId, entry.forestCover]));
    const potentialByCell = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.timber * 100]));
    const areaByCell = new Map(game.spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
    let stockArea = 0;
    let potentialArea = 0;
    for (const cellId of selectedState.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 1;
      if (potential <= 0 || area <= 0) continue;
      stockArea += Math.min(potential, conditionByCell.get(cellId) ?? 0) * area;
      potentialArea += potential * area;
    }
    return potentialArea > 0 ? stockArea / potentialArea : null;
  }, [selectedState, game.environment, game.spatial]);
  const selectedSoilFertility = useMemo(() => {
    if (!selectedState) return null;
    const fertilityByCell = new Map(game.environment.map((entry) => [entry.cellId, entry.soilFertility]));
    const foodPotentialByCell = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.food]));
    const areaByCell = new Map(game.spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
    let fertilityArea = 0;
    let suitableArea = 0;
    for (const cellId of selectedState.sovereignCellIds) {
      const suitability = foodPotentialByCell.get(cellId) ?? 0;
      const weightedArea = (areaByCell.get(cellId) ?? 0) * suitability;
      if (weightedArea <= 0) continue;
      fertilityArea += (fertilityByCell.get(cellId) ?? 0) / 100 * weightedArea;
      suitableArea += weightedArea;
    }
    return suitableArea > 0 ? fertilityArea / suitableArea : null;
  }, [selectedState, game.environment, game.spatial]);
  const selectedWaterAvailability = useMemo(() => {
    if (!selectedState) return null;
    const waterByCell = new Map(game.environment.map((entry) => [entry.cellId, entry.waterAvailability]));
    const potentialByCell = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.freshwater * 100]));
    const areaByCell = new Map(game.spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
    let availableArea = 0;
    let potentialArea = 0;
    for (const cellId of selectedState.sovereignCellIds) {
      const potential = potentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      if (potential <= 0 || area <= 0) continue;
      availableArea += Math.min(potential, waterByCell.get(cellId) ?? 0) * area;
      potentialArea += potential * area;
    }
    return potentialArea > 0 ? availableArea / potentialArea : null;
  }, [selectedState, game.environment, game.spatial]);
  const selectedMineralStock = useMemo(() => {
    if (!selectedState) return null;
    const stockByCell = new Map(game.environment.map((entry) => [entry.cellId, entry.mineralStock]));
    const mineralPotentialByCell = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values.minerals * 100]));
    const areaByCell = new Map(game.spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
    let remainingArea = 0;
    let initialArea = 0;
    for (const cellId of selectedState.sovereignCellIds) {
      const potential = mineralPotentialByCell.get(cellId) ?? 0;
      const area = areaByCell.get(cellId) ?? 0;
      if (potential <= 0 || area <= 0) continue;
      remainingArea += Math.min(potential, stockByCell.get(cellId) ?? 0) * area;
      initialArea += potential * area;
    }
    return initialArea > 0 ? remainingArea / initialArea : null;
  }, [selectedState, game.environment, game.spatial]);
  const selectedResourceProfiles = useMemo(() => {
    if (!selectedState) return [];
    const resourceDefinitions = [
      { key: "food", label: "Terres agricoles", description: "Aptitude naturelle des sols à soutenir les cultures." },
      { key: "freshwater", label: "Eau douce", description: "Potentiel hydrique local et disponibilité renouvelable." },
      { key: "timber", label: "Ressources forestières", description: "Potentiel forestier et couvert actuellement disponible." },
      { key: "minerals", label: "Gisements minéraux", description: "Potentiel géologique et stock minéral restant." },
      { key: "energy", label: "Énergie renouvelable", description: "Potentiel de flux solaire et éolien, non consommable comme un stock." }
    ] as const;
    const potentialByCell = new Map(game.spatial.resourcePotentials.map((entry) => [entry.cellId, entry.values]));
    const environmentByCell = new Map(game.environment.map((entry) => [entry.cellId, entry]));
    const areaByCell = new Map(game.spatial.cells.map((entry) => [entry.cellId, entry.areaKm2]));
    const totals = resourceDefinitions.map((resource) => {
      let potentialArea = 0;
      let totalArea = 0;
      let currentWeighted = 0;
      let currentWeight = 0;
      for (const cellId of selectedState.sovereignCellIds) {
        const area = areaByCell.get(cellId) ?? 0;
        if (area <= 0) continue;
        totalArea += area;
        const potential = potentialByCell.get(cellId)?.[resource.key] ?? 0;
        potentialArea += potential * area;
        const condition = environmentByCell.get(cellId);
        if (!condition || potential <= 0) continue;
        let remainingRatio: number | null = null;
        if (resource.key === "freshwater") {
          remainingRatio = condition.waterAvailability / (potential * 100);
        } else if (resource.key === "timber") {
          remainingRatio = condition.forestCover / (potential * 100);
        } else if (resource.key === "minerals") {
          remainingRatio = condition.mineralStock / (potential * 100);
        } else if (resource.key === "food") {
          remainingRatio = condition.soilFertility / 100;
        }
        if (remainingRatio !== null) {
          currentWeighted += Math.max(0, Math.min(1, remainingRatio)) * potential * area;
          currentWeight += potential * area;
        }
      }
      return {
        ...resource,
        potential: totalArea > 0 ? potentialArea / totalArea : 0,
        current: currentWeight > 0 ? currentWeighted / currentWeight : null
      };
    });
    return totals;
  }, [selectedState, game.environment, game.spatial]);
  const selectedPoliticalClimate = game.politicalClimates.find((entry) => entry.stateId === selectedStateId);
  const selectedPoliticalGroups = game.politicalGroups.filter((entry) => entry.stateId === selectedStateId);
  const selectedPoliticalParties = game.politicalParties.filter((entry) => entry.stateId === selectedStateId);
  const selectedElectorate = game.electorates.find((entry) => entry.stateId === selectedStateId);
  const selectedElection = game.elections.find((entry) => entry.stateId === selectedStateId);
  const selectedGoverningSupport = selectedPoliticalParties.filter((entry) => entry.status === "governing").reduce((sum, entry) => sum + entry.support, 0);
  const settlements = inhabited.settlements.filter((entry) => entry.stateId === selectedStateId);
  const capital = settlements.find((entry) => entry.type === "capital");
  const stateCommunities = cultures.communities
    .map((entry) => ({ ...entry, localPopulation: entry.populationByState[selectedStateId ?? ""] ?? 0 }))
    .filter((entry) => entry.localPopulation > 0)
    .sort((a, b) => b.localPopulation - a.localPopulation);
  const stateLanguages = cultures.languages
    .map((entry) => ({ ...entry, localSpeakers: entry.speakersByState[selectedStateId ?? ""] ?? 0 }))
    .filter((entry) => entry.localSpeakers > 0)
    .sort((a, b) => b.localSpeakers - a.localSpeakers);
  const ownerByCell = useMemo(() => {
    const owners = new Map<number, PoliticalState>();
    for (const state of inhabited.states) for (const cellId of state.sovereignCellIds) owners.set(cellId, state);
    return owners;
  }, [inhabited]);
  const totalMilitary = military.reduce((sum, entry) => sum + entry.totalPersonnel, 0);

  const chooseCell = (cellId: number) => {
    const owner = ownerByCell.get(cellId);
    if (owner) {
      setSelectedStateId(owner.id);
      setPanelOpen(true);
    }
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup"><div className="brand-mark">A</div><div><div className="brand-name">ASTERIA</div><div className="brand-sub">STRATEGIC SIMULATION</div></div></div>
        <div className="world-status"><span className="status-dot" /> MONDE GÉNÉRÉ <span className="status-divider">/</span> {world.seed.toUpperCase()}</div>
        <div className="top-actions"><span className="version-tag">ALPHA 1.0</span><button className="clock-action" onClick={() => setGame((current) => setSimulationStatus(current, current.status === "running" ? "paused" : "running"))}>{game.status === "running" ? "PAUSE" : "JOUER"}</button><button className="icon-button" title="Réduire le panneau" onClick={() => setPanelOpen(!panelOpen)}>☷</button></div>
      </header>

      <nav className="main-nav">
        <button className="nav-item active">CARTE STRATÉGIQUE</button>
        <button className="nav-item" onClick={() => setActiveTab("institutions")}>INSTITUTIONS</button>
        <button className="nav-item" onClick={() => setActiveTab("society")}>SOCIÉTÉ</button>
        <button className="nav-item" onClick={() => setActiveTab("politics")}>POLITIQUE</button>
        <button className="nav-item" onClick={() => setActiveTab("defense")}>DÉFENSE</button><button className="nav-item" onClick={() => setActiveTab("economy")}>ÉCONOMIE</button>
        <button className="nav-item" onClick={() => setActiveTab("journal")}>JOURNAL</button><div className="nav-spacer" /><span className="nav-meta">{game.status === "running" ? "SIMULATION EN COURS" : "SIMULATION EN PAUSE"}</span>
      </nav>

      <section className="command-strip">
        <div className="strip-heading"><span className="eyebrow">THÉÂTRE MONDIAL</span><strong>Vue d'ensemble</strong></div>
        <div className="clock-controls">
          <span className="game-date">{new Date(game.date).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })}</span>
          <button className="control" onClick={() => setGame((current) => ({ ...advanceSimulation(setSimulationStatus(current, "running"), 1), status: "paused" }))} disabled={game.status === "running"}>+ 1 JOUR</button>
          {[1, 2, 4, 8].map((speed) => <button key={speed} className={game.speed === speed ? "control active" : "control"} onClick={() => setGame((current) => setSimulationSpeed(current, speed as SimulationSpeed))}>{speed}×</button>)}
          <button className="control save-control" onClick={() => { try { localStorage.setItem("asteria.save.v1", serializeSaveGame(game)); } catch { /* Autosave remains best-effort. */ } }}>SAUVEGARDER</button>
        </div>
        <div className="world-metrics">
          <div><span>ÉTATS</span><strong>{inhabited.states.length}</strong></div>
          <div><span>POPULATION</span><strong>{fmt(inhabited.totalPopulation)}</strong></div>
          <div><span>ÉTABLISSEMENTS</span><strong>{inhabited.settlements.length}</strong></div>
          <div><span>FORCES ARMÉES</span><strong>{fmt(totalMilitary)}</strong></div>
        </div>
      </section>

      <div className={`workspace ${panelOpen ? "" : "panel-hidden"}`}>
        <section className="map-column">
          <div className="map-toolbar">
            <div className="map-title"><span className="live-indicator" /> CARTE DU MONDE <span className="muted">/ {mapMode === "politique" ? "SOUVERAINETÉ" : "BIOMES"}</span></div>
            <div className="map-controls">
              <button className={mapMode === "politique" ? "control active" : "control"} onClick={() => setMapMode("politique")}>Politique</button>
              <button className={mapMode === "relief" ? "control active" : "control"} onClick={() => setMapMode("relief")}>Biomes</button>
              <button className={showSettlements ? "control active" : "control"} onClick={() => setShowSettlements(!showSettlements)}>Villes</button>
            </div>
          </div>
          <div className="map-stage">
            <div className="map-grid-glow" />
            <svg className="world-map" viewBox={`0 0 ${world.config.width * 8} ${world.config.height * 8}`} role="img" aria-label="Carte stratégique interactive du monde d'Asteria">
              {world.cells.map((cell) => {
                const owner = ownerByCell.get(cell.id);
                const selected = owner?.id === selectedStateId;
                const fill = mapMode === "relief" ? BIOME_COLORS[cell.biome] : owner ? COLORS[inhabited.states.indexOf(owner) % COLORS.length]! : cell.biome === "ocean" ? BIOME_COLORS.ocean : "#777b78";
                return <rect key={cell.id} x={cell.column * 8} y={cell.row * 8} width="8.15" height="8.15" fill={fill} stroke={selected && mapMode === "politique" ? "#fff1c7" : "none"} strokeWidth={selected ? "1.8" : "0"} onClick={() => chooseCell(cell.id)} className={owner ? "map-cell selectable" : "map-cell"}><title>{owner ? owner.name : "Zone non attribuée"} · {cell.biome}</title></rect>;
              })}
              {showSettlements && inhabited.settlements.map((settlement) => {
                const x = (settlement.cellId % world.config.width + .5) * 8;
                const y = (Math.floor(settlement.cellId / world.config.width) + .5) * 8;
                const isCapital = settlement.type === "capital";
                return <g key={settlement.id} className="settlement-marker" onClick={() => chooseCell(settlement.cellId)}><circle cx={x} cy={y} r={isCapital ? 3.2 : settlement.type === "city" ? 2.2 : 1.35} fill={isCapital ? "#fff0c2" : "#f0eee7"} stroke="#18232b" strokeWidth="1" /><title>{settlement.name} · {fmt(settlement.population)} habitants</title>{isCapital && <circle cx={x} cy={y} r="5.2" fill="none" stroke="#fff0c2" strokeWidth=".8" opacity=".85" />}</g>;
              })}
            </svg>
            <div className="map-coordinates"><span>ASTERIA / PLANISPHÈRE</span><span>144 × 72 CELLS</span></div>
          </div>

          <div className="map-legend">
            {mapMode === "politique" ? inhabited.states.slice(0, 12).map((state, index) => <button key={state.id} className={`legend-entry ${selectedStateId === state.id ? "chosen" : ""}`} onClick={() => { setSelectedStateId(state.id); setPanelOpen(true); }}><i style={{ background: COLORS[index % COLORS.length] }} />{state.name}</button>) : Object.entries(BIOME_COLORS).filter(([name]) => name !== "ocean").map(([name, color]) => <span className="legend-entry" key={name}><i style={{ background: color }} />{name}</span>)}
          </div>
          <div className="map-footnote">SOUVERAINETÉ INITIALE · LES FRONTIÈRES ADMINISTRATIVES ET LE CONTRÔLE EFFECTIF SERONT MODÉLISÉS SÉPARÉMENT AU COURS DE LA SIMULATION</div>
        </section>

        {panelOpen && <aside className="intel-panel">
          <div className="panel-topline"><span className="eyebrow">FICHE DE RENSEIGNEMENT</span><button className="close-panel" onClick={() => setPanelOpen(false)} aria-label="Fermer le panneau">×</button></div>
          {selectedState ? <>
            <div className="state-heading"><div className="state-emblem" style={{ background: COLORS[inhabited.states.indexOf(selectedState) % COLORS.length] }}>{selectedState.name.slice(0, 1)}</div><div><div className="eyebrow">ÉTAT SOUVERAIN</div><h1>{selectedState.name}</h1><div className="state-subtitle">{REGIME_LABELS[selectedGovernance?.regime ?? ""] ?? "Régime non défini"}</div></div></div>
            <div className="panel-tabs">
              <button className={activeTab === "overview" ? "selected" : ""} onClick={() => setActiveTab("overview")}>ÉTAT</button>
              <button className={activeTab === "institutions" ? "selected" : ""} onClick={() => setActiveTab("institutions")}>INSTITUTIONS</button>
              <button className={activeTab === "society" ? "selected" : ""} onClick={() => setActiveTab("society")}>SOCIÉTÉ</button>
              <button className={activeTab === "politics" ? "selected" : ""} onClick={() => setActiveTab("politics")}>POLITIQUE</button>
              <button aria-pressed={activeTab === "defense"} className={activeTab === "defense" ? "selected" : ""} onClick={() => setActiveTab("defense")}>DÉFENSE</button>
              <button aria-pressed={activeTab === "economy"} className={activeTab === "economy" ? "selected" : ""} onClick={() => setActiveTab("economy")}>ÉCONOMIE</button>
              <button aria-pressed={activeTab === "resources"} className={activeTab === "resources" ? "selected" : ""} onClick={() => setActiveTab("resources")}>RESSOURCES</button>
              <button aria-pressed={activeTab === "journal"} className={activeTab === "journal" ? "selected" : ""} onClick={() => setActiveTab("journal")}>JOURNAL</button>
            </div>
            {activeTab === "overview" && <>
              <div className="section-caption">INDICATEURS NATIONAUX</div>
              <div className="stat-grid">
                <div className="stat-card"><span>POPULATION</span><strong>{fmt(selectedState.population)}</strong></div>
                <div className="stat-card"><span>TERRITOIRE</span><strong>{fmt(selectedState.sovereignCellIds.length)} <small>cellules</small></strong></div>
                <div className="stat-card"><span>VILLES & BOURGS</span><strong>{settlements.length}</strong></div>
                <div className="stat-card"><span>CAPITALE</span><strong className="capital-value">{capital?.name ?? "—"}</strong></div>
              </div>
              <div className="section-caption spaced">CENTRES DE POPULATION</div>
              <div className="settlement-list">{settlements.slice().sort((a,b) => b.population-a.population).map((entry) => <div className="settlement-row" key={entry.id}><div><strong>{entry.name}</strong><span>{entry.type === "capital" ? "CAPITALE" : entry.type === "city" ? "VILLE" : "BOURG"}</span></div><b>{fmt(entry.population)}</b></div>)}</div>
              <div className="section-caption spaced">REPÈRES HISTORIQUES</div>
              <div className="history-list">{selectedGovernance?.history.map((event) => <div className="history-item" key={event.id}><span>IL Y A {event.yearsAgo} ANS</span><strong>{event.title}</strong><p>{event.description}</p></div>)}</div>
            </>}
            {activeTab === "institutions" && <><div className="section-caption">CAPACITÉ INSTITUTIONNELLE</div><p className="panel-intro">Les capacités, l’autonomie et la légitimité évoluent progressivement selon la situation politique et budgétaire.</p>{selectedGovernance?.institutions.map((institution) => <div className="institution-card" key={institution.type}><div className="institution-title">{INSTITUTION_LABELS[institution.type]}<span>{pct(institution.capacity)}</span></div><div className="meter"><i style={{ width: pct(institution.capacity) }} /></div><div className="institution-meta"><span>Autonomie {pct(institution.autonomy)}</span><span>Légitimité {pct(institution.legitimacy)}</span></div></div>)}</>}
            {activeTab === "society" && <><div className="section-caption">COMMUNAUTÉS CULTURELLES</div><p className="panel-intro">Répartition initiale des communautés présentes dans cet État. Les identités culturelles ne se confondent pas avec les frontières.</p>{stateCommunities.map((community) => <div className="group-row" key={community.id}><div><strong>{community.name}</strong><span>COMMUNAUTÉ</span></div><b>{fmt(community.localPopulation)}</b></div>)}<div className="section-caption spaced">LANGUES</div>{stateLanguages.map((language) => <div className="group-row" key={language.id}><div><strong>{language.name}</strong><span>LANGUE</span></div><b>{fmt(language.localSpeakers)} <small>locuteurs</small></b></div>)}</>}
            {activeTab === "economy" && <><div className="section-caption">ÉCONOMIE NATIONALE</div><p className="panel-intro">Indicateurs macroéconomiques et finances publiques. Le budget est clôturé chaque mois ; les recettes, les dépenses, la trésorerie et la dette évoluent avec la simulation.</p>{selectedStateId === game.player.stateId ? <><div className="section-caption spaced">VOTRE FONCTION · MINISTRE DES FINANCES</div><div className="economy-row"><span>Capital politique disponible</span><b>{game.player.politicalCapital} / 100</b></div><p className="panel-intro">Vous pouvez demander un ajustement de l'enveloppe globale des dépenses publiques jusqu'à 1 point de PIB. Chaque directive coûte 20 points de capital politique. Vous récupérez 5 points par mois ; le budget est recalculé à la prochaine clôture mensuelle.</p><div className="economy-row"><span>Exécution estimée de la directive</span><b>{selectedGovernance ? pct(estimatePolicyEffectiveness(selectedGovernance, selectedElection?.governmentSupport ?? selectedGoverningSupport, selectedElection?.coalitionStability ?? 60)) : "—"}</b></div><div className="policy-actions"><button className="control" disabled={game.player.politicalCapital < 20 || (selectedEconomy?.publicSpendingRate ?? 0) >= 0.35} onClick={() => setGame((current) => applyPlayerPolicy(current, "increase_public_spending"))}>+ Augmenter de 1 pt</button><button className="control" disabled={game.player.politicalCapital < 20 || (selectedEconomy?.publicSpendingRate ?? 0) <= 0.08} onClick={() => setGame((current) => applyPlayerPolicy(current, "decrease_public_spending"))}>− Réduire de 1 pt</button></div></> : <p className="panel-intro">Vous incarnez le ministre des finances de votre propre État. Les données sont consultables ici, mais vos directives ne s'appliquent qu'à votre État.</p>}<div className="stat-grid"><div className="stat-card"><span>PIB ANNUEL</span><strong>{compact(selectedEconomy?.annualGDP ?? 0)} <small>cr.</small></strong></div><div className="stat-card"><span>PIB / HABITANT</span><strong>{fmt(selectedEconomy?.gdpPerCapita ?? 0)} <small>cr.</small></strong></div><div className="stat-card"><span>TRÉSOR PUBLIC</span><strong>{compact(selectedEconomy?.treasury ?? 0)} <small>cr.</small></strong></div><div className="stat-card"><span>DETTE PUBLIQUE</span><strong>{compact(selectedEconomy?.debt ?? 0)} <small>cr.</small></strong></div></div><div className="section-caption spaced">MISE EN ŒUVRE DES POLITIQUES PUBLIQUES</div><p className="panel-intro">Niveau d’exécution effectivement atteint par l’État, indépendamment des engagements inscrits dans le programme de la coalition.</p><div className="policy-implementation-list">{(Object.keys(POLICY_LABELS) as Array<keyof typeof POLICY_LABELS>).map((axis) => { const level = selectedEconomy?.policyImplementation?.[axis] ?? 0; return <div className="institution-card" key={axis}><div className="institution-title">{POLICY_LABELS[axis]}<span>{Math.round(level)} / 100</span></div><div className="meter"><i style={{ width: `${level}%` }} /></div></div>; })}</div><div className="section-caption spaced">POTENTIEL NATUREL ET DÉVELOPPEMENT PRODUCTIF</div><p className="panel-intro">Le potentiel naturel décrit les ressources du territoire. Le développement mesure la part de ce potentiel effectivement mobilisée par les infrastructures, les équipements et l’organisation productive.</p>{selectedEconomy?.sectors?.map((sector) => <div className="institution-card" key={sector.sector}><div className="institution-title"><span>{sector.sector === "agriculture" ? "Agriculture" : sector.sector === "forestry" ? "Foresterie" : sector.sector === "mining" ? "Mines" : "Énergie"}</span><span>{compact(sector.annualOutput)} cr. / an</span></div><div className="institution-meta"><span>Potentiel naturel</span><b>{Math.round(sector.capacity)} / 100</b></div><div className="meter"><i style={{ width: `${sector.capacity}%` }} /></div><div className="institution-meta"><span>Développement productif</span><b>{Math.round(sector.development ?? 0)} / 100</b></div><div className="meter"><i style={{ width: `${sector.development ?? 0}%` }} /></div></div>)}<div className="section-caption spaced">ÉTAT DES FORÊTS</div><p className="panel-intro">Le stock forestier évolue selon l’exploitation et la régénération naturelle. Contrairement au potentiel géographique, il peut diminuer ou se reconstituer ; il conditionne directement la production de la foresterie.</p><div className="institution-card"><div className="institution-title"><span>Stock forestier disponible</span><span>{selectedForestStock === null ? "Aucun potentiel forestier" : `${Math.round(selectedForestStock * 100)} % du potentiel`}</span></div><div className="meter"><i style={{ width: `${(selectedForestStock ?? 0) * 100}%` }} /></div></div><div className="section-caption spaced">FERTILITÉ DES SOLS</div><p className="panel-intro">L’exploitation agricole intensive épuise progressivement les sols. La fertilité se rétablit plus lentement selon les conditions climatiques et limite les rendements lorsque les terres sont dégradées.</p><div className="institution-card"><div className="institution-title"><span>Fertilité moyenne des terres</span><span>{selectedSoilFertility === null ? "Aucune terre exploitable" : `${Math.round(selectedSoilFertility * 100)} %`}</span></div><div className="meter"><i style={{ width: `${(selectedSoilFertility ?? 0) * 100}%` }} /></div></div><div className="section-caption spaced">DISPONIBILITÉ DE L’EAU DOUCE</div><p className="panel-intro">La disponibilité en eau douce dépend du potentiel hydrique local, des conditions climatiques, de la population et de la pression agricole. Elle se renouvelle progressivement et influence les rendements agricoles.</p><div className="institution-card"><div className="institution-title"><span>Disponibilité moyenne en eau douce</span><span>{selectedWaterAvailability === null ? "Aucun potentiel hydrique" : `${Math.round(selectedWaterAvailability * 100)} % du potentiel`}</span></div><div className="meter"><i style={{ width: `${(selectedWaterAvailability ?? 0) * 100}%` }} /></div></div><div className="section-caption spaced">STOCKS MINÉRAUX</div><p className="panel-intro">Les gisements minéraux sont des stocks géologiques finis. L’extraction les épuise sans régénération à l’échelle de la simulation et réduit progressivement la production minière. L’énergie affichée plus haut représente ici un potentiel de flux renouvelables (solaire et éolien), non un stock consommable.</p><div className="institution-card"><div className="institution-title"><span>Réserves minérales restantes</span><span>{selectedMineralStock === null ? "Aucun gisement identifié" : `${Math.round(selectedMineralStock * 100)} % du stock initial`}</span></div><div className="meter"><i style={{ width: `${(selectedMineralStock ?? 0) * 100}%` }} /></div></div><div className="section-caption spaced">COMPTES MENSUELS</div><div className="economy-row"><span>Recettes fiscales</span><b>{compact(selectedEconomy?.lastMonthlyRevenue ?? 0)} cr.</b></div><div className="economy-row"><span>Dépenses publiques</span><b>{compact(selectedEconomy?.lastMonthlyExpenditure ?? 0)} cr.</b></div><div className="economy-row"><span>Solde mensuel</span><b className={(selectedEconomy?.lastMonthlyBalance ?? 0) >= 0 ? "positive" : "negative"}>{compact(selectedEconomy?.lastMonthlyBalance ?? 0)} cr.</b></div><div className="section-caption spaced">PARAMÈTRES STRUCTURELS</div><div className="economy-row"><span>Taux de prélèvement</span><b>{pct(selectedEconomy?.taxRate ?? 0)}</b></div><div className="economy-row"><span>Dépenses publiques / PIB</span><b>{pct(selectedEconomy?.publicSpendingRate ?? 0)}</b></div><div className="economy-row"><span>Croissance démographique annuelle</span><b>{pct(selectedEconomy?.annualPopulationGrowthRate ?? 0)}</b></div></>}
            {activeTab === "politics" && <><div className="section-caption">CLIMAT POLITIQUE</div><p className="panel-intro">Popularité, légitimité et pression de l'opposition évoluent avec la situation du pays et les rapports de force entre acteurs politiques.</p><div className="stat-grid"><div className="stat-card"><span>POPULARITÉ DU GOUVERNEMENT</span><strong>{Math.round(selectedPoliticalClimate?.governmentApproval ?? 0)} <small>/ 100</small></strong></div><div className="stat-card"><span>LÉGITIMITÉ</span><strong>{Math.round(selectedPoliticalClimate?.governmentLegitimacy ?? 0)} <small>/ 100</small></strong></div><div className="stat-card"><span>PRESSION DE L’OPPOSITION</span><strong>{Math.round(selectedPoliticalClimate?.oppositionPressure ?? 0)} <small>/ 100</small></strong></div><div className="stat-card"><span>ÉVOLUTION MENSUELLE</span><strong className={(selectedPoliticalClimate?.lastMonthlyApprovalChange ?? 0) >= 0 ? "positive" : "negative"}>{(selectedPoliticalClimate?.lastMonthlyApprovalChange ?? 0) > 0 ? "+" : ""}{(selectedPoliticalClimate?.lastMonthlyApprovalChange ?? 0).toFixed(1)} <small>pts</small></strong></div></div><div className="section-caption spaced">EXÉCUTION DU PROGRAMME GOUVERNEMENTAL</div><p className="panel-intro">Ces indicateurs mesurent les politiques que l’administration met réellement en œuvre. Leur progression dépend notamment des capacités institutionnelles et de la situation budgétaire.</p>{(Object.keys(POLICY_LABELS) as Array<keyof typeof POLICY_LABELS>).map((axis) => { const level = selectedEconomy?.policyImplementation?.[axis] ?? 0; return <div className="institution-card" key={axis}><div className="institution-title">{POLICY_LABELS[axis]}<span>{Math.round(level)} / 100</span></div><div className="meter"><i style={{ width: `${level}%` }} /></div></div>; })}<div className="section-caption spaced">GROUPES D’INTÉRÊT ORGANISÉS</div><p className="panel-intro">Ces acteurs représentent des intérêts collectifs abstraits. Leur poids, leur satisfaction et leur capacité de mobilisation influencent progressivement le climat politique.</p>{selectedPoliticalGroups.map((group) => <div className="institution-card" key={group.id}><div className="institution-title">{group.name}<span>{Math.round(group.influence)} % d’influence</span></div><div className="institution-meta"><span>Satisfaction {Math.round(group.satisfaction)} / 100</span><span>Mobilisation {Math.round(group.mobilization)} / 100</span></div><div className="meter"><i style={{ width: `${group.satisfaction}%` }} /></div></div>)}<div className="section-caption spaced">PRÉFÉRENCES DE L’ÉLECTORAT · ESTIMATIONS</div><p className="panel-intro">La population n’est pas un bloc homogène. Ces estimations publiques décrivent les grandes sensibilités électorales ; les préférences réelles restent partiellement inconnues des partis et du joueur.</p>{selectedElectorate && getPublicElectorateEstimate(selectedElectorate).map((bloc) => <div className="institution-card" key={bloc.id}><div className="institution-title">{bloc.name}<span>{Math.round(bloc.populationShare)} % de l’électorat</span></div><div className="institution-meta"><span>Participation estimée {Math.round(bloc.turnoutPropensity)} / 100</span><span>Intervention économique {Math.round(bloc.estimatedPreferences.economicIntervention)}</span></div><div className="institution-meta"><span>Redistribution {Math.round(bloc.estimatedPreferences.redistribution)}</span><span>Tradition sociale {Math.round(bloc.estimatedPreferences.socialTraditionalism)}</span></div><div className="institution-meta"><span>Souveraineté {Math.round(bloc.estimatedPreferences.nationalSovereignty)}</span><span>Libertés civiles {Math.round(bloc.estimatedPreferences.civilLiberties)}</span></div><div className="institution-meta"><span>Environnement {Math.round(bloc.estimatedPreferences.environmentalPriority)}</span></div></div>)}<div className="section-caption spaced">ÉLECTIONS ET COALITION</div>{selectedElection?.electionEligible ? <><div className="economy-row"><span>Prochaine élection générale</span><b>{selectedElection.nextElectionDay === null ? "—" : new Date(Date.parse("2000-01-01T00:00:00.000Z") + selectedElection.nextElectionDay * 86400000).toLocaleDateString("fr-FR", { year: "numeric" })}</b></div><div className="economy-row"><span>Soutien de la coalition</span><b>{Math.round(selectedElection.governmentSupport)} %</b></div><div className="economy-row"><span>Stabilité de la coalition</span><b>{Math.round(selectedElection.coalitionStability)} / 100</b></div><p className="panel-intro">Les élections générales ont lieu tous les quatre ans. Les partis négocient une majorité ; la coalition issue du scrutin gouverne jusqu’au prochain cycle.</p></> : <p className="panel-intro">Aucune élection pluraliste n’est programmée sous ce régime. Les organisations politiques sont intégrées au rapport de forces propre au système.</p>}<div className="section-caption spaced">PARTIS ET RAPPORT DE FORCES</div><p className="panel-intro">Le soutien estimé des organisations politiques évolue chaque mois. Tous les six mois environ, chaque parti réévalue son programme à partir des estimations publiques de l’électorat et de sa propre identité idéologique. La doctrine reste stable ; la souplesse stratégique détermine l’ampleur des compromis. Dans les régimes restrictifs, les oppositions existent mais leur capacité d’action publique est limitée.</p>{selectedPoliticalParties.map((party) => <div className="institution-card" key={party.id}><div className="institution-title">{party.name}<span>{Math.round(party.support)} %</span></div><div className="institution-meta"><span>{party.status === "governing" ? "Bloc au pouvoir" : party.status === "restricted" ? "Organisation restreinte" : "Opposition"}</span><span>Organisation {Math.round(party.organization)} / 100</span></div><div className="meter"><i style={{ width: `${party.support}%` }} /></div><div className="institution-meta"><span>Mobilisation {Math.round(party.mobilization)} / 100</span><span>Souplesse stratégique {Math.round(party.strategicFlexibility)} / 100</span></div><div className="section-caption spaced">IDENTITÉ IDÉOLOGIQUE</div><div className="institution-meta"><span>Intervention économique {Math.round(party.ideology.economicIntervention)}</span><span>Redistribution {Math.round(party.ideology.redistribution)}</span></div><div className="institution-meta"><span>Tradition sociale {Math.round(party.ideology.socialTraditionalism)}</span><span>Souveraineté {Math.round(party.ideology.nationalSovereignty)}</span></div><div className="institution-meta"><span>Libertés civiles {Math.round(party.ideology.civilLiberties)}</span><span>Priorité écologique {Math.round(party.ideology.environmentalPriority)}</span></div><div className="section-caption spaced">PROGRAMME POLITIQUE · VERSION {party.programRevision + 1}</div><div className="institution-meta"><span>Dépenses publiques {Math.round(party.program.publicSpending)}</span><span>Fiscalité {Math.round(party.program.taxation)}</span></div><div className="institution-meta"><span>Protection sociale {Math.round(party.program.socialProtection)}</span><span>Défense {Math.round(party.program.defense)}</span></div><div className="institution-meta"><span>Régulation économique {Math.round(party.program.economicRegulation)}</span><span>Infrastructures {Math.round(party.program.infrastructure)}</span></div><div className="institution-meta"><span>Dernière révision {party.lastProgramRevisionDay === null ? "Aucune" : new Date(Date.parse("2000-01-01T00:00:00.000Z") + party.lastProgramRevisionDay * 86400000).toLocaleDateString("fr-FR", { year: "numeric", month: "short" })}</span><span>{party.lastProgramRevisionReason ?? "Programme initial"}</span></div></div>)}</>}
            {activeTab === "resources" && <>
              <div className="section-caption">DOTATION NATURELLE DU TERRITOIRE</div>
              <p className="panel-intro">Cette fiche distingue le potentiel géographique des ressources encore disponibles. Les valeurs sont des indices comparatifs générés par le monde, pas des réserves physiques exprimées en tonnes ou en mètres cubes.</p>
              {selectedResourceProfiles.map((resource) => <div className="institution-card resource-card" key={resource.key}>
                <div className="institution-title"><span>{resource.label}</span><span>{Math.round(resource.potential * 100)} / 100</span></div>
                <div className="institution-meta"><span>Potentiel naturel territorial</span><b>{Math.round(resource.potential * 100)} %</b></div>
                <div className="meter"><i style={{ width: `${resource.potential * 100}%` }} /></div>
                <p className="resource-description">{resource.description}</p>
                {resource.current !== null ? <>
                  <div className="institution-meta"><span>{resource.key === "minerals" ? "Stock restant" : resource.key === "timber" ? "Couvert forestier disponible" : resource.key === "freshwater" ? "Disponibilité actuelle" : "Fertilité actuelle"}</span><b>{Math.round(resource.current * 100)} %</b></div>
                  <div className="meter resource-current"><i style={{ width: `${resource.current * 100}%` }} /></div>
                </> : <div className="resource-flow-note">Ressource de flux : le potentiel se renouvelle et ne s’épuise pas par extraction d’un stock.</div>}
              </div>)}
              <div className="section-caption spaced">COMPRENDRE LES INDICATEURS</div>
              <p className="panel-intro">Le potentiel naturel évolue peu ou pas à l’échelle d’une partie. En revanche, les stocks forestiers, minéraux et hydriques peuvent évoluer avec l’exploitation, la régénération et les conditions locales. La fertilité des terres et l’eau disponible influencent déjà la production agricole.</p>
            </>}
            {activeTab === "journal" && <><div className="section-caption">CHRONIQUE DE LA PARTIE</div><p className="panel-intro">Les jalons temporels et événements traités par le moteur apparaissent ici. Les décisions et réactions politiques seront ajoutées à cette chronologie.</p>{game.journal.slice().reverse().map((entry) => <div className="history-item" key={entry.id}><span>{new Date(entry.date).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })} · JOUR {entry.day}</span><strong>{entry.title}</strong><p>{entry.description}</p></div>)}</>}
            {activeTab === "defense" && <><div className="section-caption">FORCES ARMÉES</div><div className="stat-grid"><div className="stat-card"><span>ACTIFS</span><strong>{fmt(selectedMilitary?.totalPersonnel ?? 0)}</strong></div><div className="stat-card"><span>RÉSERVES</span><strong>{fmt(selectedMilitary?.reservePersonnel ?? 0)}</strong></div><div className="stat-card"><span>PRÉPARATION</span><strong>{pct(selectedMilitary?.readiness ?? 0)}</strong></div><div className="stat-card"><span>COHÉSION</span><strong>{pct(selectedMilitary?.cohesion ?? 0)}</strong></div></div><div className="section-caption spaced">FORMATIONS</div>{selectedMilitary?.formations.map((formation) => { const place = inhabited.settlements.find((entry) => entry.id === formation.settlementId); return <div className="group-row" key={formation.id}><div><strong>{place?.name ?? "Position inconnue"}</strong><span>{formation.type.replaceAll("_", " ").toUpperCase()}</span></div><b>{fmt(formation.personnel)}</b></div>; })}</>}
          </> : <div className="empty-panel"><strong>Aucun État sélectionné</strong><span>Sélectionnez un territoire sur la carte.</span></div>}
          <div className="panel-footer">DONNÉES GÉNÉRÉES · VERSION {world.generatorVersion}</div>
        </aside>}


      </div>
      <footer className="bottom-status"><span><i /> MOTEUR DÉTERMINISTE</span><span>SEED {world.seed}</span><span>{world.cells.length.toLocaleString("fr-FR")} CELLULES</span><span className="footer-right">ASTERIA DEVELOPMENT BUILD</span></footer>
    </main>
  );
}
