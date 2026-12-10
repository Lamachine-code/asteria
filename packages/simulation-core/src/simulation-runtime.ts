import { SeededRandom } from "./random.js";
import { generateStateGovernance } from "./state-governance.js";
import { generateWorld } from "./world-generator.js";
import { populateWorld } from "./inhabited-world.js";
import type { GeneratedWorld } from "./world.js";
import { getStateForestStockRatios, getStateFossilFuelStockRatios, getStateMineralStockRatios, getStateSoilFertilityRatios, getStateWaterAvailabilityRatios, initializeEnvironmentalConditions, updateEnvironmentalConditions, updateFossilFuelStocks, updateMineralStocks, updateSoilFertility, updateWaterAvailability } from "./environmental-dynamics.js";
import type { CellEnvironmentalCondition } from "./environmental-dynamics.js";
import type { InhabitedWorld } from "./inhabited-world.js";
import { buildSpatialWorld } from "./spatial-world.js";
import type { SpatialWorld } from "./spatial-world.js";
import { applyAnnualPopulationGrowth, calculateEnergyAccount, closeMonthlyBudgets, initializeStateEconomies } from "./state-economy.js";
import type { StateEconomy } from "./state-economy.js";
import { settleInternationalEnergyTrade } from "./energy-trade.js";
import { enactPlayerPolicy, initializePlayer, recoverMonthlyPoliticalCapital, resolvePlayerExecutiveRole } from "./player-agency.js";
import type { PlayerCharacter, PlayerPolicyAction } from "./player-agency.js";
import { initializePoliticalClimates, updatePoliticalClimates } from "./political-climate.js";
import type { StatePoliticalClimate } from "./political-climate.js";
import { initializePoliticalGroups, updatePoliticalGroups } from "./political-groups.js";
import type { PoliticalInterestGroup } from "./political-groups.js";
import { initializePoliticalParties, normalizePoliticalParties, updatePoliticalParties } from "./political-parties.js";
import type { PoliticalParty } from "./political-parties.js";
import { initializeElectionSystems, refreshElectionSystems, resolveDueElections } from "./elections.js";
import type { StateElectionSystem } from "./elections.js";
import { updateInstitutionalGovernance } from "./institutional-dynamics.js";
import { applyGovernmentPrograms } from "./government-programs.js";
import { initializeElectorates, updateElectorates } from "./voter-preferences.js";
import { updatePartyStrategies } from "./party-strategy.js";
import { initializePartyRelationMemories, recordPartyRelationEvent } from "./party-relations.js";
import type { PartyRelationMemory } from "./party-relations.js";
import { advanceCoalitionCommitments, initializeCoalitionCommitments, synchronizeCoalitionCommitments } from "./coalition-commitments.js";
import type { CoalitionCommitment } from "./coalition-commitments.js";
import { applyCoalitionDynamics, assessCoalitionDynamics, updateCoalitionResponses } from "./coalition-dynamics.js";
import type { StateElectorate } from "./voter-preferences.js";
import type { StateGovernance } from "./state-governance.js";

export const SAVE_SCHEMA_VERSION = 14;
export const SIMULATION_ENGINE_VERSION = "1.6.0";
const START_DATE = "2000-01-01T00:00:00.000Z";
const MAX_ADVANCE_DAYS = 36_500;
const MAX_JOURNAL_ENTRIES = 500;

export type SimulationSpeed = 1 | 2 | 4 | 8;
export type SimulationStatus = "paused" | "running";
export type ScheduledEventType = "player_order" | "monthly_checkpoint" | "annual_checkpoint";

export interface ScheduledSimulationEvent {
  readonly id: string;
  readonly dueDay: number;
  readonly type: ScheduledEventType;
  readonly title: string;
  readonly description: string;
}

export interface SimulationJournalEntry {
  readonly id: string;
  readonly day: number;
  readonly date: string;
  readonly category: "system" | "politics" | "economy" | "society" | "diplomacy" | "security";
  readonly title: string;
  readonly description: string;
}

export interface SimulationState {
  readonly schemaVersion: number;
  readonly engineVersion: string;
  readonly seed: string;
  readonly day: number;
  readonly date: string;
  readonly status: SimulationStatus;
  readonly speed: SimulationSpeed;
  readonly rngState: number;
  readonly world: GeneratedWorld;
  readonly inhabited: InhabitedWorld;
  readonly spatial: SpatialWorld;
  readonly environment: readonly CellEnvironmentalCondition[];
  readonly economies: readonly StateEconomy[];
  readonly player: PlayerCharacter;
  readonly politicalClimates: readonly StatePoliticalClimate[];
  readonly politicalGroups: readonly PoliticalInterestGroup[];
  readonly electorates: readonly StateElectorate[];
  readonly politicalParties: readonly PoliticalParty[];
  readonly partyRelations: readonly PartyRelationMemory[];
  readonly coalitionCommitments: readonly CoalitionCommitment[];
  readonly elections: readonly StateElectionSystem[];
  readonly governance: readonly StateGovernance[];
  readonly scheduledEvents: readonly ScheduledSimulationEvent[];
  readonly journal: readonly SimulationJournalEntry[];
}

export interface SaveGame {
  readonly format: "asteria-save";
  readonly schemaVersion: number;
  readonly savedAt: string;
  readonly state: SimulationState;
}

function dateAtDay(day: number): string {
  const date = new Date(START_DATE);
  date.setUTCDate(date.getUTCDate() + day);
  return date.toISOString();
}

function appendJournal(
  journal: readonly SimulationJournalEntry[],
  entry: SimulationJournalEntry
): SimulationJournalEntry[] {
  return [...journal, entry].slice(-MAX_JOURNAL_ENTRIES);
}

function createEntry(
  day: number,
  category: SimulationJournalEntry["category"],
  title: string,
  description: string
): SimulationJournalEntry {
  return { id: `journal-${day}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, day, date: dateAtDay(day), category, title, description };
}

/** Creates a deterministic new game from a world seed. */
export function createNewSimulation(seed: string): SimulationState {
  if (!seed.trim()) throw new Error("A simulation seed is required");
  const world = generateWorld({ seed });
  const inhabited = populateWorld(world);
  const random = new SeededRandom(`${seed}:simulation-v1`);
  const governance = generateStateGovernance(inhabited);
  const politicalParties = initializePoliticalParties(inhabited, governance);
  const spatial = buildSpatialWorld(world, inhabited);
  const economies = initializeStateEconomies(inhabited, spatial);
  const elections = initializeElectionSystems(governance, politicalParties);
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    engineVersion: SIMULATION_ENGINE_VERSION,
    seed,
    day: 0,
    date: START_DATE,
    status: "paused",
    speed: 1,
    rngState: random.getState(),
    world,
    inhabited,
    spatial,
    environment: initializeEnvironmentalConditions(world, spatial),
    economies,
    player: initializePlayer(inhabited, politicalParties, governance),
    politicalClimates: initializePoliticalClimates(inhabited),
    politicalGroups: initializePoliticalGroups(inhabited),
    electorates: initializeElectorates(inhabited),
    governance,
    politicalParties,
    partyRelations: initializePartyRelationMemories(politicalParties),
    coalitionCommitments: initializeCoalitionCommitments(elections, politicalParties, economies),
    elections,
    scheduledEvents: [],
    journal: [createEntry(0, "system", "Nouvelle partie", "Le monde est généré. La simulation est prête.") ]
  };
}

export function setSimulationStatus(
  state: SimulationState,
  status: SimulationStatus
): SimulationState {
  return { ...state, status };
}

export function setSimulationSpeed(
  state: SimulationState,
  speed: SimulationSpeed
): SimulationState {
  if (![1, 2, 4, 8].includes(speed)) throw new RangeError("Unsupported simulation speed");
  return { ...state, speed };
}

/** Applies a validated player policy and records its immediate political decision. */
export function applyPlayerPolicy(state: SimulationState, action: PlayerPolicyAction): SimulationState {
  const governance = state.governance.find((entry) => entry.stateId === state.player.stateId);
  if (!governance) throw new Error("The player government is unavailable");
  const mandate = state.elections.find((entry) => entry.stateId === state.player.stateId);
  const governingSupport = mandate?.governmentSupport ?? state.politicalParties.filter((party) => party.stateId === state.player.stateId && party.status === "governing").reduce((sum, party) => sum + party.support, 0);
  const playerParty = state.politicalParties.find((party) => party.id === state.player.partyId);
  if (!playerParty || playerParty.status !== "governing") {
    throw new Error("The player must lead a governing party to issue executive fiscal directives");
  }
  const result = enactPlayerPolicy(state.player, state.economies, governance, action, governingSupport, mandate?.coalitionStability ?? 60);
  const direction = result.newRate > result.previousRate ? "augmentées" : "réduites";
  const delta = Math.round(Math.abs(result.newRate - result.previousRate) * 1000) / 10;
  const implementation = Math.round(result.implementationRate * 100);
  return {
    ...state,
    player: result.player,
    economies: result.economies,
    journal: appendJournal(state.journal, createEntry(
      state.day,
      "politics",
      "Directive budgétaire adoptée",
      `En qualité de dirigeant du parti au pouvoir, vous avez ${direction} les dépenses publiques de ${state.inhabited.states.find((entry) => entry.id === state.player.stateId)?.name ?? "votre État"} de ${delta} point(s) de pourcentage. Les institutions ont permis une exécution de ${implementation} % de la directive. Le nouvel objectif représente ${Math.round(result.newRate * 1000) / 10} % du PIB ; ses effets seront comptabilisés à la prochaine clôture mensuelle.`
    ))
  };
}

/** Schedules a dated event. Events are processed in date order, then insertion order. */
export function scheduleSimulationEvent(
  state: SimulationState,
  event: Omit<ScheduledSimulationEvent, "id">
): SimulationState {
  if (!Number.isInteger(event.dueDay) || event.dueDay <= state.day) {
    throw new RangeError("Scheduled events must be placed on a future simulation day");
  }
  const id = `event-${event.dueDay}-${state.scheduledEvents.length + 1}`;
  const scheduledEvents = [...state.scheduledEvents, { ...event, id }]
    .sort((a, b) => a.dueDay - b.dueDay);
  return { ...state, scheduledEvents };
}

/** Advances one or more in-game days. Paused games cannot be advanced accidentally. */
export function advanceSimulation(
  state: SimulationState,
  days = 1
): SimulationState {
  if (!Number.isInteger(days) || days < 1 || days > MAX_ADVANCE_DAYS) {
    throw new RangeError(`days must be an integer between 1 and ${MAX_ADVANCE_DAYS}`);
  }
  if (state.status !== "running") return state;

  let day = state.day;
  let rng = new SeededRandom(state.seed);
  rng.setState(state.rngState);
  let journal = [...state.journal];
  let inhabited = state.inhabited;
  let economies = state.economies;
  let environment = state.environment ?? initializeEnvironmentalConditions(state.world, state.spatial);
  let player = state.player;
  let politicalClimates = state.politicalClimates;
  let politicalGroups = state.politicalGroups;
  let electorates = state.electorates;
  let politicalParties = state.politicalParties;
  let partyRelations = state.partyRelations ?? initializePartyRelationMemories(politicalParties);
  let coalitionCommitments = state.coalitionCommitments ?? initializeCoalitionCommitments(state.elections, politicalParties, economies, day);
  let elections = state.elections;
  let governance = state.governance;
  let remaining = [...state.scheduledEvents];

  for (let step = 0; step < days; step += 1) {
    day += 1;
    const date = new Date(dateAtDay(day));
    if (date.getUTCMonth() === 0 && date.getUTCDate() === 1) {
      const growth = applyAnnualPopulationGrowth(inhabited, economies);
      inhabited = growth.inhabited;
      const gained = growth.changes.reduce((sum, entry) => sum + entry.after - entry.before, 0);
      journal = appendJournal(journal, createEntry(day, "society", "Bilan démographique annuel", `La population mondiale augmente de ${gained.toLocaleString("fr-FR")} habitants. Les évolutions sont réparties par État et établissement.`));
      journal = appendJournal(journal, createEntry(day, "system", "Bilan annuel", "Une nouvelle année de simulation commence."));
    }
    if (date.getUTCDate() === 1) {
      const programUpdate = applyGovernmentPrograms(economies, politicalParties, elections, governance);
      economies = programUpdate.economies;
      const commitmentUpdate = advanceCoalitionCommitments(coalitionCommitments, economies, day);
      coalitionCommitments = commitmentUpdate.commitments;
      for (const event of commitmentUpdate.relationEvents) partyRelations = recordPartyRelationEvent(partyRelations, event);
      for (const completed of coalitionCommitments.filter((entry) => entry.status === "fulfilled" && entry.completedDay === day)) {
        const stateName = inhabited.states.find((entry) => entry.id === completed.stateId)?.name ?? completed.stateId;
        journal = appendJournal(journal, createEntry(day, "politics", "Engagement de coalition tenu",
          `${stateName} : l'engagement de la coalition concernant ${completed.axis} a atteint son objectif (${completed.target.toFixed(1)} / 100). La réalisation est inscrite dans la mémoire des relations entre partenaires.`));
      }
      for (const change of programUpdate.changes) {
        const fiscalChanged = Math.abs(change.taxRate - change.previousTaxRate) >= 0.0005 || Math.abs(change.publicSpendingRate - change.previousPublicSpendingRate) >= 0.0005;
        const stateName = inhabited.states.find((entry) => entry.id === change.stateId)?.name ?? change.stateId;
        const blockingNames = change.blockingPartyIds.map((id) =>
          politicalParties.find((party) => party.id === id)?.name ?? id
        );
        const resistanceNote = change.coalitionResistance > 0
          ? ` La résistance interne à la coalition réduit le rythme des décisions de ${(change.coalitionResistance * 100).toFixed(0)} %${blockingNames.length ? ` ; partis bloqueurs : ${blockingNames.join(", ")}` : ""}.`
          : "";
        if (fiscalChanged) {
          journal = appendJournal(journal, createEntry(day, "politics", "Orientation budgétaire du gouvernement",
            `${stateName} : le programme de la coalition fait évoluer progressivement les prélèvements vers ${(change.taxRate * 100).toFixed(1)} % du PIB et les dépenses publiques vers ${(change.publicSpendingRate * 100).toFixed(1)} % du PIB.${resistanceNote}`));
        }
        for (const policy of change.implementationChanges) {
          journal = appendJournal(journal, createEntry(day, "politics", "Mise en œuvre d'une politique publique",
            `${stateName} : l'exécution du volet ${policy.axis === "socialProtection" ? "protection sociale" : policy.axis === "defense" ? "défense" : policy.axis === "economicRegulation" ? "régulation économique" : "infrastructures"} progresse de ${policy.previous.toFixed(1)} à ${policy.current.toFixed(1)} / 100. Le rythme dépend des capacités institutionnelles et de la situation budgétaire.${resistanceNote}`));
        }
      }
      environment = updateEnvironmentalConditions(environment, state.world, inhabited, economies, state.spatial);
      environment = updateSoilFertility(environment, state.world, inhabited, economies, state.spatial);
      environment = updateWaterAvailability(environment, state.world, inhabited, economies, state.spatial);
      environment = updateMineralStocks(environment, state.world, inhabited, economies, state.spatial);
      environment = updateFossilFuelStocks(environment, state.world, inhabited, economies, state.spatial);
      const forestStockRatios = getStateForestStockRatios(environment, inhabited, state.spatial);
      const soilFertilityRatios = getStateSoilFertilityRatios(environment, inhabited, state.spatial);
      const mineralStockRatios = getStateMineralStockRatios(environment, inhabited, state.spatial);
      const waterAvailabilityRatios = getStateWaterAvailabilityRatios(environment, inhabited, state.spatial);
      const fossilFuelStockRatios = getStateFossilFuelStockRatios(environment, inhabited, state.spatial);
      // Cross-border exchanges are settled from each state's current surplus,
      // remaining demand and shared land borders before monthly productivity.
      const energyTrade = settleInternationalEnergyTrade(inhabited, state.spatial, economies);
      const budget = closeMonthlyBudgets(inhabited, energyTrade.economies, state.spatial, forestStockRatios, soilFertilityRatios, mineralStockRatios, waterAvailabilityRatios, fossilFuelStockRatios);
      economies = budget.economies;
      player = recoverMonthlyPoliticalCapital(player);
      const groupUpdate = updatePoliticalGroups(politicalGroups, economies);
      politicalGroups = groupUpdate.groups;
      electorates = updateElectorates(electorates, economies);
      const previousParties = politicalParties;
      const partyUpdate = updatePoliticalParties(politicalParties, politicalClimates, groupUpdate.stateSignals);
      const strategyUpdate = updatePartyStrategies(partyUpdate.parties, electorates, day);
      politicalParties = strategyUpdate.parties;
      for (const revision of strategyUpdate.revisions) {
        const party = politicalParties.find((entry) => entry.id === revision.partyId);
        journal = appendJournal(journal, createEntry(day, "politics", "Révision du programme politique",
          `${party?.name ?? revision.partyId} révise son programme (version ${revision.revision}) : ${revision.reason}. Les engagements évoluent progressivement ; l’identité idéologique du parti demeure inchangée.`));
      }
      const previousCoalitionStatuses = new Map(elections.map((entry) => [entry.stateId, entry.coalitionStatus]));
      elections = refreshElectionSystems(elections, politicalParties);
      elections = applyCoalitionDynamics(
        elections,
        assessCoalitionDynamics(elections, politicalParties, coalitionCommitments, partyRelations)
      );
      const responseUpdate = updateCoalitionResponses(elections);
      elections = responseUpdate.systems;
      for (const change of responseUpdate.changes) {
        const party = politicalParties.find((entry) => entry.id === change.partyId);
        const stateName = inhabited.states.find((entry) => entry.id === change.stateId)?.name ?? change.stateId;
        const responseText = change.action === "request_renegotiation"
          ? "demande la renégociation de l'accord gouvernemental"
          : change.action === "block_decisions"
            ? "commence à bloquer certaines décisions gouvernementales"
            : change.action === "threaten_to_leave"
              ? "menace de quitter le gouvernement"
              : "renouvelle sa coopération au sein du gouvernement";
        const priorText = change.previousAction
          ? " Après une phase de pression précédente, le parti "
          : " Le parti ";
        journal = appendJournal(journal, createEntry(day, "politics", "Tensions au sein de la coalition",
          `${stateName} :${priorText}${party?.name ?? change.partyId} ${responseText}. Niveau de satisfaction : ${elections.find((entry) => entry.stateId === change.stateId)?.partySatisfaction?.find((entry) => entry.partyId === change.partyId)?.satisfaction.toFixed(1) ?? "—"} / 100.`));
      }
      for (const system of elections) {
        if (!system.coalitionStatus) continue;
        const previousStatus = previousCoalitionStatuses.get(system.stateId);
        if (previousStatus && previousStatus !== system.coalitionStatus) {
          const stateName = inhabited.states.find((entry) => entry.id === system.stateId)?.name ?? system.stateId;
          const description = system.coalitionStatus === "crisis"
            ? "La satisfaction des partenaires est tombée à un niveau critique. Le gouvernement est menacé."
            : system.coalitionStatus === "strained"
              ? "Les divergences et les retards d'exécution fragilisent l'accord gouvernemental."
              : "La confiance et l'exécution du programme ont rétabli une stabilité suffisante.";
          journal = appendJournal(journal, createEntry(day, "politics", "Évolution de la stabilité de la coalition",
            `${stateName} : ${description} Santé politique estimée : ${system.coalitionHealth?.toFixed(1) ?? "—"} / 100.`));
        }
      }
      for (const party of politicalParties) {
        const previous = previousParties.find((entry) => entry.id === party.id);
        if (previous && party.status === "governing" && Math.abs(party.support - previous.support) >= 1) {
          const stateName = inhabited.states.find((entry) => entry.id === party.stateId)?.name ?? party.stateId;
          const trend = party.support > previous.support ? "renforce" : "perd";
          journal = appendJournal(journal, createEntry(day, "politics", "Évolution du bloc au pouvoir", stateName + " : " + party.name + " " + trend + " du soutien politique (" + Math.round(previous.support) + " % → " + Math.round(party.support) + " %)."));
        }
      }
      const politicalUpdate = updatePoliticalClimates(politicalClimates, economies, groupUpdate.stateSignals, partyUpdate.stateSignals);
      politicalClimates = politicalUpdate.climates;
      governance = updateInstitutionalGovernance(governance, politicalClimates, economies);
      const playerReaction = politicalUpdate.changes.find((entry) => entry.stateId === player.stateId);
      if (playerReaction && Math.abs(playerReaction.approvalChange) >= 0.1) {
        const direction = playerReaction.approvalChange > 0 ? "progresse" : "recule";
        journal = appendJournal(journal, createEntry(day, "politics", "Évolution de l’opinion publique", `La popularité du gouvernement ${direction} de ${Math.abs(playerReaction.approvalChange).toFixed(1)} point(s) ce mois-ci, sous l’effet de l’enveloppe de dépenses publiques et de la situation budgétaire.`));
      }
      const balance = budget.budgetEvents.reduce((sum, entry) => sum + entry.balance, 0);
      const deficits = budget.budgetEvents.filter((entry) => entry.balance < 0).length;
      journal = appendJournal(journal, createEntry(day, "economy", "Clôture budgétaire mensuelle", `Solde public agrégé : ${Math.round(balance).toLocaleString("fr-FR")} crédits ; ${deficits} État(s) sur ${budget.budgetEvents.length} enregistrent un déficit ce mois-ci. Les déficits épuisent les réserves avant d'alimenter la dette.`));
      journal = appendJournal(journal, createEntry(day, "system", "Point mensuel", "Les comptes publics sont clôturés et une nouvelle période commence."));
    }

    const electionUpdate = resolveDueElections(elections, politicalParties, day, electorates, partyRelations);
    if (electionUpdate.results.length > 0) {
      elections = electionUpdate.systems;
      politicalParties = electionUpdate.parties;
      const controlledParty = politicalParties.find((party) => party.id === player.partyId);
      const controlledRegime = governance.find((entry) => entry.stateId === player.stateId)?.regime ?? "transitional_council";
      player = { ...player, executiveRole: resolvePlayerExecutiveRole(controlledRegime, controlledParty?.status === "governing") };
      for (const result of electionUpdate.results) {
        const previousIds = new Set(result.previousGovernmentPartyIds);
        const nextIds = new Set(result.winningPartyIds);
        for (const fromPartyId of result.winningPartyIds) {
          for (const toPartyId of result.winningPartyIds) {
            if (fromPartyId !== toPartyId && !(previousIds.has(fromPartyId) && previousIds.has(toPartyId))) {
              partyRelations = recordPartyRelationEvent(partyRelations, {
                fromPartyId, toPartyId, type: "coalition_formed", day,
                summary: "Formation d'une nouvelle coalition gouvernementale."
              });
            }
          }
        }
        for (const fromPartyId of result.previousGovernmentPartyIds) {
          for (const toPartyId of result.previousGovernmentPartyIds) {
            if (fromPartyId !== toPartyId && !(nextIds.has(fromPartyId) && nextIds.has(toPartyId))) {
              partyRelations = recordPartyRelationEvent(partyRelations, {
                fromPartyId, toPartyId, type: "coalition_left", day,
                summary: "Fin de la participation commune au gouvernement."
              });
            }
          }
        }
        coalitionCommitments = synchronizeCoalitionCommitments(coalitionCommitments, elections, politicalParties, economies, day);
        const stateName = inhabited.states.find((entry) => entry.id === result.stateId)?.name ?? result.stateId;
        const coalitionNames = politicalParties
          .filter((party) => result.winningPartyIds.includes(party.id))
          .map((party) => party.name.replace(`${stateName} — `, ""));
        const changed = result.previousGovernmentPartyIds.slice().sort().join("|") !== result.winningPartyIds.slice().sort().join("|");
        const headline = changed ? "Alternance ou recomposition gouvernementale" : "Élections générales";
        const outcome = changed ? "Une nouvelle coalition prend la tête du gouvernement" : "La coalition sortante conserve le pouvoir";
        journal = appendJournal(journal, createEntry(day, "politics", headline,
          `${stateName} : ${outcome}. Bloc gouvernemental : ${coalitionNames.join(" + ") || "aucun bloc majoritaire"} ; soutien parlementaire estimé : ${Math.round(result.governmentSupport)} % ; stabilité de coalition : ${Math.round(result.coalitionStability)} / 100. Négociation : ${result.negotiationRationale} Programme commun adopté ; coût de compromis : ${result.compromiseCost.toFixed(1)}. Influence à la négociation : ${result.negotiationConcessions.map((entry) => { const party = politicalParties.find((candidate) => candidate.id === entry.partyId); return `${party?.name ?? entry.partyId} ${entry.influence.toFixed(1)} % (concession programmatique ${entry.programDistance.toFixed(1)} / 100)`; }).join(" ; ") || "aucune"}.`));
      }
    }

    const due = remaining.filter((event) => event.dueDay <= day);
    remaining = remaining.filter((event) => event.dueDay > day);
    for (const event of due) {
      journal = appendJournal(journal, createEntry(day, "system", event.title, event.description));
    }
  }

  return {
    ...state,
    day,
    date: dateAtDay(day),
    inhabited,
    economies,
    environment,
    player,
    politicalClimates,
    politicalGroups,
    electorates,
    governance,
    politicalParties,
    partyRelations,
    coalitionCommitments,
    elections,
    rngState: rng.getState(),
    scheduledEvents: remaining,
    journal
  };
}

export function createSaveGame(state: SimulationState, savedAt = new Date().toISOString()): SaveGame {
  return { format: "asteria-save", schemaVersion: SAVE_SCHEMA_VERSION, savedAt, state };
}

export function serializeSaveGame(state: SimulationState, savedAt?: string): string {
  return JSON.stringify(createSaveGame(state, savedAt));
}

export function parseSaveGame(serialized: string): SimulationState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new Error("Save file is not valid JSON");
  }
  if (!isRecord(parsed) || parsed.format !== "asteria-save") {
    throw new Error("Unrecognized Asteria save file");
  }
  if ((parsed.schemaVersion !== 1 && parsed.schemaVersion !== 2 && parsed.schemaVersion !== 3 && parsed.schemaVersion !== 4 && parsed.schemaVersion !== 5 && parsed.schemaVersion !== 6 && parsed.schemaVersion !== 7 && parsed.schemaVersion !== 8 && parsed.schemaVersion !== 9 && parsed.schemaVersion !== 10 && parsed.schemaVersion !== 11 && parsed.schemaVersion !== 12 && parsed.schemaVersion !== 13 && parsed.schemaVersion !== SAVE_SCHEMA_VERSION) || !isRecord(parsed.state)) {
    throw new Error("Unsupported save schema version");
  }
  const state = parsed.state;
  if (
    (state.schemaVersion !== 1 && state.schemaVersion !== 2 && state.schemaVersion !== 3 && state.schemaVersion !== 4 && state.schemaVersion !== 5 && state.schemaVersion !== 6 && state.schemaVersion !== 7 && state.schemaVersion !== 8 && state.schemaVersion !== 9 && state.schemaVersion !== 10 && state.schemaVersion !== 11 && state.schemaVersion !== 12 && state.schemaVersion !== 13 && state.schemaVersion !== SAVE_SCHEMA_VERSION) ||
    (state.engineVersion !== "0.1.0" && state.engineVersion !== "0.2.0" && state.engineVersion !== "0.3.0" && state.engineVersion !== "0.4.0" && state.engineVersion !== "0.5.0" && state.engineVersion !== "0.6.0" && state.engineVersion !== "0.7.0" && state.engineVersion !== "0.8.0" && state.engineVersion !== "0.9.0" && state.engineVersion !== "1.0.0" && state.engineVersion !== "1.1.0" && state.engineVersion !== "1.2.0" && state.engineVersion !== "1.3.0" && state.engineVersion !== "1.4.0" && state.engineVersion !== "1.5.0" && state.engineVersion !== SIMULATION_ENGINE_VERSION) ||
    typeof state.seed !== "string" ||
    !Number.isInteger(state.day) || (state.day as number) < 0 ||
    typeof state.date !== "string" || Number.isNaN(Date.parse(state.date)) ||
    (state.status !== "paused" && state.status !== "running") ||
    ![1, 2, 4, 8].includes(state.speed as number) ||
    !Number.isInteger(state.rngState) ||
    !Array.isArray(state.scheduledEvents) ||
    !Array.isArray(state.journal) ||
    !isRecord(state.world) || !isRecord(state.inhabited)
  ) {
    throw new Error("Save file is incomplete or incompatible with this engine version");
  }
  if (state.date !== dateAtDay(state.day as number)) {
    throw new Error("Save date does not match its simulation day");
  }
  const inhabited = state.inhabited as unknown as InhabitedWorld;
  const storedSpatial = isRecord(state.spatial) ? state.spatial as unknown as SpatialWorld : null;
  const spatial = storedSpatial
    && storedSpatial.resourcePotentials.every((entry) => typeof entry.values.fossilFuels === "number")
    ? storedSpatial
    : buildSpatialWorld(state.world as unknown as GeneratedWorld, inhabited);
  const defaultEconomies = initializeStateEconomies(inhabited, spatial);
  const migratedEconomies = Array.isArray(state.economies)
    ? state.economies.map((entry) => {
      if (!isRecord(entry)) return entry;
      const baseline = defaultEconomies.find((economy) => economy.stateId === entry.stateId);
      if (!Array.isArray(entry.sectors)) {
        const sectors = baseline?.sectors ?? [];
        const annualGDP = typeof entry.annualGDP === "number" ? entry.annualGDP : 0;
        return { ...entry, sectors, ...calculateEnergyAccount(annualGDP, sectors) };
      }
      const annualGDP = typeof entry.annualGDP === "number" ? entry.annualGDP : 0;
      const sectors = entry.sectors.map((sector) => {
        if (!isRecord(sector) || typeof sector.development === "number") return sector;
        const capacity = typeof sector.capacity === "number" ? sector.capacity : 0;
        const annualOutput = typeof sector.annualOutput === "number" ? sector.annualOutput : 0;
        const naturalOutput = annualGDP * 0.12 * capacity / 100;
        const development = naturalOutput > 0
          ? Math.max(0, Math.min(100, annualOutput / naturalOutput * 100))
          : 0;
        return { ...sector, development };
      });
      // Existing saves predate the separate fossil-energy account. Add it from
      // the regenerated territorial baseline without altering their old sectors.
      if (!sectors.some((sector) => isRecord(sector) && sector.sector === "fossilEnergy")) {
        const fossilBaseline = baseline?.sectors?.find((sector) => sector.sector === "fossilEnergy");
        if (fossilBaseline) {
          const development = fossilBaseline.development ?? 0;
          const annualOutput = Math.round(annualGDP * 0.12
            * fossilBaseline.capacity / 100 * development / 100);
          sectors.push({
            ...fossilBaseline,
            annualOutput,
            estimatedWorkers: Math.round(annualOutput / 76_000)
          });
        }
      }
      return {
        ...entry,
        sectors,
        ...calculateEnergyAccount(annualGDP, sectors as StateEconomy["sectors"])
      };
    })
    : defaultEconomies;
  const migratedGovernance = Array.isArray(state.governance) ? state.governance as unknown as StateGovernance[] : generateStateGovernance(inhabited);
  const migratedParties = Array.isArray(state.politicalParties) ? normalizePoliticalParties(state.politicalParties as unknown as PoliticalParty[]) : initializePoliticalParties(inhabited, migratedGovernance);
  const storedPlayer = isRecord(state.player) ? state.player : null;
  const playerStateId = typeof storedPlayer?.stateId === "string"
    ? storedPlayer.stateId
    : inhabited.states[0]?.id ?? "";
  const storedPartyId = typeof storedPlayer?.partyId === "string" ? storedPlayer.partyId : null;
  const migratedPlayerParty = migratedParties.find((party) => party.id === storedPartyId)
    ?? migratedParties.find((party) => party.stateId === playerStateId && party.status === "governing")
    ?? migratedParties.find((party) => party.stateId === playerStateId);
  const migrated = {
    ...state,
    spatial,
    environment: Array.isArray(state.environment)
      ? (() => {
        const defaults = initializeEnvironmentalConditions(state.world as unknown as GeneratedWorld, spatial);
        const defaultByCell = new Map(defaults.map((entry) => [entry.cellId, entry]));
        return state.environment.map((entry) => {
          if (!isRecord(entry)) return entry;
          const baseline = defaultByCell.get(typeof entry.cellId === "number" ? entry.cellId : -1);
          return {
            ...entry,
            forestCover: typeof entry.forestCover === "number" ? entry.forestCover : baseline?.forestCover ?? 0,
            soilFertility: typeof entry.soilFertility === "number" ? entry.soilFertility : baseline?.soilFertility ?? 0,
            waterAvailability: typeof entry.waterAvailability === "number" ? entry.waterAvailability : baseline?.waterAvailability ?? 0,
            mineralStock: typeof entry.mineralStock === "number" ? entry.mineralStock : baseline?.mineralStock ?? 0,
            fossilFuelStock: typeof entry.fossilFuelStock === "number" ? entry.fossilFuelStock : baseline?.fossilFuelStock ?? 0
          };
        });
      })()
      : initializeEnvironmentalConditions(state.world as unknown as GeneratedWorld, spatial),
    schemaVersion: SAVE_SCHEMA_VERSION,
    engineVersion: SIMULATION_ENGINE_VERSION,
    economies: migratedEconomies,
    player: storedPlayer
      ? {
          ...storedPlayer,
          partyId: storedPartyId ?? migratedPlayerParty?.id ?? `${playerStateId}-party-civic`,
          office: "party_leader",
          executiveRole: typeof storedPlayer.executiveRole === "string"
            ? storedPlayer.executiveRole
            : resolvePlayerExecutiveRole(
                migratedGovernance.find((entry) => entry.stateId === playerStateId)?.regime ?? "transitional_council",
                migratedPlayerParty?.status === "governing"
              )
        }
      : initializePlayer(state.inhabited as unknown as InhabitedWorld, migratedParties, migratedGovernance),
    politicalClimates: Array.isArray(state.politicalClimates)
      ? state.politicalClimates
      : initializePoliticalClimates(state.inhabited as unknown as InhabitedWorld),
    politicalGroups: Array.isArray(state.politicalGroups)
      ? state.politicalGroups
      : initializePoliticalGroups(state.inhabited as unknown as InhabitedWorld),
    electorates: Array.isArray(state.electorates)
      ? state.electorates
      : initializeElectorates(state.inhabited as unknown as InhabitedWorld),
    governance: migratedGovernance,
    politicalParties: migratedParties,
    partyRelations: Array.isArray(state.partyRelations)
      ? state.partyRelations as unknown as PartyRelationMemory[]
      : initializePartyRelationMemories(migratedParties),
    coalitionCommitments: Array.isArray(state.coalitionCommitments)
      ? state.coalitionCommitments as unknown as CoalitionCommitment[]
      : initializeCoalitionCommitments(
          Array.isArray(state.elections) ? state.elections as unknown as StateElectionSystem[] : initializeElectionSystems(migratedGovernance, migratedParties),
          migratedParties, migratedEconomies as StateEconomy[]
        ),
    elections: Array.isArray(state.elections) ? state.elections : initializeElectionSystems(migratedGovernance, migratedParties)
  };
  if (!Array.isArray(migrated.economies) || migrated.economies.length === 0 || !isRecord(migrated.player) || !isRecord(migrated.spatial) || !Array.isArray(migrated.politicalClimates) || !Array.isArray(migrated.politicalGroups) || !Array.isArray(migrated.electorates) || !Array.isArray(migrated.governance) || !Array.isArray(migrated.politicalParties) || !Array.isArray(migrated.partyRelations) || !Array.isArray(migrated.coalitionCommitments) || !Array.isArray(migrated.elections)) {
    throw new Error("Save file is missing state economy data");
  }
  return migrated as unknown as SimulationState;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
