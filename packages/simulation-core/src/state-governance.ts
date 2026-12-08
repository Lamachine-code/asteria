import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";

export type RegimeType =
  | "parliamentary_republic"
  | "presidential_republic"
  | "constitutional_monarchy"
  | "absolute_monarchy"
  | "one_party_state"
  | "military_junta"
  | "transitional_council";

export type InstitutionType =
  | "government"
  | "civil_service"
  | "justice"
  | "police"
  | "armed_forces"
  | "public_services";

export interface InstitutionProfile {
  readonly type: InstitutionType;
  /** Ability to perform its core tasks, from 0 to 1. */
  readonly capacity: number;
  /** Ability to act according to its mandate without direct political interference. */
  readonly autonomy: number;
  /** Public acceptance of the institution, from 0 to 1. */
  readonly legitimacy: number;
}

export interface HistoricalEvent {
  readonly id: string;
  readonly yearsAgo: number;
  readonly type: "state_founding" | "constitutional_settlement" | "institutional_reform";
  readonly title: string;
  readonly description: string;
}

export interface StateGovernance {
  readonly stateId: string;
  readonly regime: RegimeType;
  readonly institutions: readonly InstitutionProfile[];
  readonly history: readonly HistoricalEvent[];
}

const REGIMES: readonly RegimeType[] = [
  "parliamentary_republic",
  "presidential_republic",
  "constitutional_monarchy",
  "absolute_monarchy",
  "one_party_state",
  "military_junta",
  "transitional_council"
];

const INSTITUTIONS: readonly InstitutionType[] = [
  "government", "civil_service", "justice", "police", "armed_forces", "public_services"
];

const REGIME_LABELS: Record<RegimeType, string> = {
  parliamentary_republic: "République parlementaire",
  presidential_republic: "République présidentielle",
  constitutional_monarchy: "Monarchie constitutionnelle",
  absolute_monarchy: "Monarchie absolue",
  one_party_state: "État à parti unique",
  military_junta: "Junte militaire",
  transitional_council: "Conseil de transition"
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function createInstitution(
  random: SeededRandom,
  type: InstitutionType,
  regime: RegimeType
): InstitutionProfile {
  const capacity = clamp01(random.range(0.28, 0.78));
  const legitimacy = clamp01(random.range(0.32, 0.82));
  let autonomy = random.range(0.25, 0.8);

  if (type === "government") autonomy = random.range(0.65, 0.92);
  if (type === "justice" || type === "civil_service") {
    autonomy += regime === "military_junta" || regime === "absolute_monarchy" ? -0.16 : 0.08;
  }
  if (type === "armed_forces" && regime === "military_junta") autonomy += 0.12;
  if (type === "police" && (regime === "one_party_state" || regime === "military_junta")) {
    autonomy -= 0.12;
  }

  return {
    type,
    capacity,
    autonomy: clamp01(autonomy),
    legitimacy
  };
}

/**
 * Creates a deterministic first-pass governance profile for every generated state.
 * These are starting conditions, not fixed cultural attributes or moral rankings.
 */
export function generateStateGovernance(world: InhabitedWorld): readonly StateGovernance[] {
  const random = new SeededRandom(`${world.sourceSeed}:governance-v1`);

  return world.states.map((state) => {
    const regime = REGIMES[random.int(0, REGIMES.length)]!;
    const institutions = INSTITUTIONS.map((type) => createInstitution(random, type, regime));
    const foundingYearsAgo = random.int(70, 241);
    const settlementYearsAgo = random.int(20, Math.max(21, foundingYearsAgo - 9));
    const reformYearsAgo = random.int(2, Math.max(3, Math.min(36, settlementYearsAgo - 1)));
    const regimeLabel = REGIME_LABELS[regime];

    const history = ([
      {
        id: `${state.id}-history-founding`,
        yearsAgo: foundingYearsAgo,
        type: "state_founding",
        title: "Formation de l'État",
        description: `Les autorités locales ont établi les institutions fondatrices de ${state.name}.`
      },
      {
        id: `${state.id}-history-settlement`,
        yearsAgo: settlementYearsAgo,
        type: "constitutional_settlement",
        title: "Organisation du pouvoir",
        description: `Un nouvel accord politique a organisé le pouvoir sous la forme actuelle : ${regimeLabel.toLowerCase()}.`
      },
      {
        id: `${state.id}-history-reform`,
        yearsAgo: reformYearsAgo,
        type: "institutional_reform",
        title: "Réforme institutionnelle",
        description: `Une réforme a modifié le fonctionnement de plusieurs institutions publiques de ${state.name}.`
      }
    ] satisfies HistoricalEvent[]).sort((a, b) => b.yearsAgo - a.yearsAgo);

    return { stateId: state.id, regime, institutions, history };
  });
}
