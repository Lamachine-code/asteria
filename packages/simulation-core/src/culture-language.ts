import { SeededRandom } from "./random.js";
import type { InhabitedWorld } from "./inhabited-world.js";

export interface CulturalCommunity {
  readonly id: string;
  readonly name: string;
  readonly population: number;
  readonly settlementIds: readonly string[];
  /** Population by current political state; communities may cross borders. */
  readonly populationByState: Readonly<Record<string, number>>;
}

export interface LanguageGroup {
  readonly id: string;
  readonly name: string;
  readonly speakers: number;
  readonly settlementIds: readonly string[];
  readonly speakersByState: Readonly<Record<string, number>>;
}

export interface SettlementIdentity {
  readonly settlementId: string;
  readonly culturalCommunityId: string;
  readonly languageId: string;
}

export interface CulturalWorld {
  readonly sourceSeed: string;
  readonly communities: readonly CulturalCommunity[];
  readonly languages: readonly LanguageGroup[];
  readonly settlementIdentities: readonly SettlementIdentity[];
}

const NAME_PARTS_A = ["A", "Bel", "Cor", "Da", "Esh", "Far", "I", "Ka", "Lor", "Ma", "Ner", "O"];
const NAME_PARTS_B = ["dan", "esh", "ira", "kor", "mar", "oth", "ren", "sha", "tan", "vel", "wen", "ya"];

function makeName(random: SeededRandom, used: Set<string>): string {
  let name = "";
  do {
    name = NAME_PARTS_A[random.int(0, NAME_PARTS_A.length)]!
      + NAME_PARTS_B[random.int(0, NAME_PARTS_B.length)]!;
  } while (used.has(name));
  used.add(name);
  return name;
}

function gridDistance(a: number, b: number, width: number): number {
  const ax = a % width;
  const ay = Math.floor(a / width);
  const bx = b % width;
  const by = Math.floor(b / width);
  const dx0 = Math.abs(ax - bx);
  return Math.hypot(Math.min(dx0, width - dx0), ay - by);
}

function nearestCenter(
  settlementCellId: number,
  centers: readonly number[],
  width: number
): number {
  let bestIndex = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  centers.forEach((center, index) => {
    const candidate = gridDistance(settlementCellId, center, width);
    if (candidate < bestDistance) {
      bestDistance = candidate;
      bestIndex = index;
    }
  });
  return bestIndex;
}

/**
 * Creates neutral, geography-based starting distributions for cultural
 * communities and languages. They are independent of regime and ethnicity
 * stereotypes, and may span political borders. Later simulation systems can
 * change these distributions through migration, education and language policy.
 */
export function generateCulturalWorld(
  inhabited: InhabitedWorld,
  gridWidth: number
): CulturalWorld {
  if (!Number.isInteger(gridWidth) || gridWidth < 2) {
    throw new RangeError("gridWidth must be an integer greater than one");
  }
  if (inhabited.settlements.length === 0) {
    throw new Error("Cannot generate cultures without settlements");
  }

  const random = new SeededRandom(`${inhabited.sourceSeed}:culture-language-v1`);
  const settlements = inhabited.settlements;
  const communityCount = Math.min(settlements.length, Math.max(3, Math.ceil(settlements.length / 18)));
  const languageCount = Math.min(settlements.length, Math.max(3, Math.ceil(communityCount * 0.8)));

  const shuffledSettlements = [...settlements];
  for (let index = shuffledSettlements.length - 1; index > 0; index -= 1) {
    const swapIndex = random.int(0, index + 1);
    [shuffledSettlements[index], shuffledSettlements[swapIndex]] =
      [shuffledSettlements[swapIndex]!, shuffledSettlements[index]!];
  }
  const communityCenters = shuffledSettlements.slice(0, communityCount).map((entry) => entry.cellId);
  const languageCenters = shuffledSettlements.slice(0, languageCount).map((entry) => entry.cellId);

  const usedNames = new Set<string>();
  const communitiesMeta = Array.from({ length: communityCount }, (_, index) => ({
    id: `culture-${index + 1}`,
    name: makeName(random, usedNames)
  }));
  const languagesMeta = Array.from({ length: languageCount }, (_, index) => ({
    id: `language-${index + 1}`,
    name: makeName(random, usedNames)
  }));

  const communitySettlementIds = communitiesMeta.map((): string[] => []);
  const languageSettlementIds = languagesMeta.map((): string[] => []);
  const communityPopulation = communitiesMeta.map(() => 0);
  const languageSpeakers = languagesMeta.map(() => 0);
  const communityByState = communitiesMeta.map((): Record<string, number> => ({}));
  const languageByState = languagesMeta.map((): Record<string, number> => ({}));

  const settlementIdentities = settlements.map((settlement) => {
    const communityIndex = nearestCenter(settlement.cellId, communityCenters, gridWidth);
    const languageIndex = nearestCenter(settlement.cellId, languageCenters, gridWidth);

    communitySettlementIds[communityIndex]!.push(settlement.id);
    languageSettlementIds[languageIndex]!.push(settlement.id);
    communityPopulation[communityIndex] = communityPopulation[communityIndex]! + settlement.population;
    languageSpeakers[languageIndex] = languageSpeakers[languageIndex]! + settlement.population;

    const communityState = communityByState[communityIndex]!;
    communityState[settlement.stateId] = (communityState[settlement.stateId] ?? 0) + settlement.population;
    const languageState = languageByState[languageIndex]!;
    languageState[settlement.stateId] = (languageState[settlement.stateId] ?? 0) + settlement.population;

    return {
      settlementId: settlement.id,
      culturalCommunityId: communitiesMeta[communityIndex]!.id,
      languageId: languagesMeta[languageIndex]!.id
    };
  });

  return {
    sourceSeed: inhabited.sourceSeed,
    communities: communitiesMeta.map((entry, index) => ({
      ...entry,
      population: communityPopulation[index]!,
      settlementIds: communitySettlementIds[index]!,
      populationByState: communityByState[index]!
    })),
    languages: languagesMeta.map((entry, index) => ({
      ...entry,
      speakers: languageSpeakers[index]!,
      settlementIds: languageSettlementIds[index]!,
      speakersByState: languageByState[index]!
    })),
    settlementIdentities
  };
}
