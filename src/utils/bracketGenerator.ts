import type { BracketMatch, CategoryCompetition, Team } from '../types';

export const ROUND_NAME_PRESETS = [
  'Round of 32',
  'Round of 16',
  'Qualifying Round',
  'Winners Round 1',
  'Quarterfinals',
  'Semifinals',
  '3rd Place',
  'Final',
];

export function isThirdPlaceRound(round: string): boolean {
  const r = round.trim().toLowerCase();
  return (
    r === '3rd place' ||
    r === 'third place' ||
    r === 'bronze' ||
    r.includes('juara 3') ||
    r.includes('3rd')
  );
}

export function getRoundSortRank(round: string, explicitOrder?: number): number {
  if (typeof explicitOrder === 'number' && Number.isFinite(explicitOrder) && explicitOrder > 0) {
    return explicitOrder;
  }
  const r = round.trim().toLowerCase();
  if (r.includes('64')) return 10;
  if (r.includes('32')) return 20;
  if (r.includes('play-in') || r.includes('prelim')) return 25;
  if (
    r.includes('16') ||
    r.includes('qualify') ||
    r.includes('penyisihan') ||
    r === 'winners round 1' ||
    r === 'round 1'
  ) {
    return 30;
  }
  if (r.includes('quarter') || r.includes('perempat') || r === 'winners round 2' || r === 'round 2') {
    return 40;
  }
  if (r.includes('semi') || r === 'winners round 3' || r === 'round 3') {
    return 50;
  }
  if (isThirdPlaceRound(round)) return 55;
  if (r.includes('final') || r === 'winners round 4' || r === 'round 4') {
    return 60;
  }
  return 45;
}

/**
 * Generates standard tournament seeding order for a power-of-2 bracket.
 * Example for size=16: [1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]
 */
export function buildSeedOrder(bracketSize: number): number[] {
  let order = [1, 2];
  while (order.length < bracketSize) {
    const nextSize = order.length * 2;
    const expanded: number[] = [];
    for (const seed of order) {
      expanded.push(seed, nextSize + 1 - seed);
    }
    order = expanded;
  }
  return order.slice(0, bracketSize);
}

export function getDefaultRoundName(roundIndex: number, totalRounds: number): string {
  const remaining = totalRounds - roundIndex;
  if (remaining === 1) return 'Final';
  if (remaining === 2) return 'Semifinals';
  if (remaining === 3) return 'Quarterfinals';
  if (remaining === 4) return 'Round of 16';
  if (remaining === 5) return 'Round of 32';
  return `Round ${roundIndex + 1}`;
}

export function getShortRoundTag(round: string): string {
  const r = round.trim().toLowerCase();
  if (r.includes('32')) return 'R32';
  if (r.includes('16')) return 'R16';
  if (r.includes('qualify') || r === 'winners round 1') return 'R1';
  if (r.includes('quarter') || r === 'winners round 2') return 'QF';
  if (r.includes('semi') || r === 'winners round 3') return 'SF';
  if (isThirdPlaceRound(round)) return '3RD';
  if (r.includes('final')) return 'FINAL';
  return round.slice(0, 4).toUpperCase();
}

export interface GenerateBracketOptions {
  categoryIdPrefix: string;
  teamIds: (string | null)[];
  drawMode?: 'seeded' | 'sequential';
  includeThirdPlace?: boolean;
  venue?: string;
  roundDates?: string[];
  roundTimes?: string[];
  roundNames?: string[];
}

export function generateSingleEliminationMatches(
  options: GenerateBracketOptions
): BracketMatch[] {
  const {
    categoryIdPrefix,
    teamIds,
    drawMode = 'seeded',
    includeThirdPlace = false,
    venue = 'Central Courtyard Court',
    roundDates = [],
    roundTimes = [],
    roundNames,
  } = options;

  const count = Math.max(2, teamIds.length);
  let bracketSize = 2;
  while (bracketSize < count) {
    bracketSize *= 2;
  }
  const totalRounds = Math.round(Math.log2(bracketSize));

  const slotOrdering =
    drawMode === 'seeded'
      ? buildSeedOrder(bracketSize)
      : Array.from({ length: bracketSize }, (_, idx) => idx + 1);

  const roundMatches: BracketMatch[][] = [];

  for (let r = 0; r < totalRounds; r++) {
    const matchCount = bracketSize / Math.pow(2, r + 1);
    const roundName = roundNames?.[r] || getDefaultRoundName(r, totalRounds);
    const dateLabel = roundDates[r] || roundDates[roundDates.length - 1] || 'Dec 2026';
    const baseTime = roundTimes[r] || '';

    const list: BracketMatch[] = [];
    for (let m = 0; m < matchCount; m++) {
      const id = `${categoryIdPrefix}-r${r + 1}-m${m + 1}`;
      list.push({
        id,
        round: roundName,
        roundOrder: r + 1,
        matchOrder: m + 1,
        teamAId: null,
        teamBId: null,
        seedA: null,
        seedB: null,
        isBye: false,
        nextMatchId: null,
        nextMatchSlot: null,
        scoreA: null,
        scoreB: null,
        winnerId: null,
        status: 'Upcoming',
        date: dateLabel,
        time: baseTime,
        venue,
        note: '',
        events: [],
      });
    }
    roundMatches.push(list);
  }

  // Link each match to its next round target
  for (let r = 0; r < totalRounds - 1; r++) {
    const current = roundMatches[r];
    const next = roundMatches[r + 1];
    for (let m = 0; m < current.length; m++) {
      const targetIdx = Math.floor(m / 2);
      const targetSlot: 'A' | 'B' = m % 2 === 0 ? 'A' : 'B';
      const targetMatch = next[targetIdx];
      current[m].nextMatchId = targetMatch.id;
      current[m].nextMatchSlot = targetSlot;

      const tag = `${getShortRoundTag(current[m].round)} ${m + 1}`;
      if (targetSlot === 'A') {
        targetMatch.sourceLabelA = `Winner ${tag}`;
      } else {
        targetMatch.sourceLabelB = `Winner ${tag}`;
      }
    }
  }

  // Populate Round 1 teams & seeds, resolving automatic Byes
  const firstRound = roundMatches[0];
  for (let m = 0; m < firstRound.length; m++) {
    const seed1 = slotOrdering[m * 2];
    const seed2 = slotOrdering[m * 2 + 1];
    const teamAId = seed1 <= teamIds.length ? teamIds[seed1 - 1] ?? null : null;
    const teamBId = seed2 <= teamIds.length ? teamIds[seed2 - 1] ?? null : null;

    const match = firstRound[m];
    match.teamAId = teamAId;
    match.teamBId = teamBId;
    match.seedA = teamAId ? seed1 : null;
    match.seedB = teamBId ? seed2 : null;

    const isABye = Boolean(teamAId && !teamBId);
    const isBBye = Boolean(!teamAId && teamBId);

    if (isABye || isBBye) {
      const advancingId = isABye ? teamAId : teamBId;
      const advancingSeed = isABye ? seed1 : seed2;
      match.isBye = true;
      match.winnerId = advancingId;
      match.status = 'Completed';
      match.note = 'Bye — Advances without playing';
      if (isABye) match.sourceLabelB = 'BYE';
      if (isBBye) match.sourceLabelA = 'BYE';

      // Auto-advance Bye winner into Round 2
      if (match.nextMatchId && roundMatches[1]) {
        const nextMatch = roundMatches[1].find((nm) => nm.id === match.nextMatchId);
        if (nextMatch) {
          if (match.nextMatchSlot === 'A') {
            nextMatch.teamAId = advancingId;
            nextMatch.seedA = advancingSeed;
          } else {
            nextMatch.teamBId = advancingId;
            nextMatch.seedB = advancingSeed;
          }
        }
      }
    }
  }

  const flattened = roundMatches.flat();

  if (includeThirdPlace && totalRounds >= 2) {
    const sfMatches = roundMatches[totalRounds - 2];
    flattened.push({
      id: `${categoryIdPrefix}-3rd`,
      round: '3rd Place',
      roundOrder: totalRounds,
      matchOrder: 2,
      teamAId: null,
      teamBId: null,
      sourceLabelA: sfMatches[0] ? `Loser SF 1` : 'Loser SF 1',
      sourceLabelB: sfMatches[1] ? `Loser SF 2` : 'Loser SF 2',
      isBye: false,
      nextMatchId: null,
      nextMatchSlot: null,
      scoreA: null,
      scoreB: null,
      winnerId: null,
      status: 'Upcoming',
      date: roundDates[totalRounds - 1] || roundDates[roundDates.length - 1] || 'Dec 2026',
      time: roundTimes[totalRounds - 1] || '',
      venue,
      note: 'Bronze Medal Match',
      events: [],
    });
  }

  return flattened;
}

/**
 * Advances (or clears) a winner from `matchId` into its downstream bracket slot.
 * Prefers explicit `nextMatchId` + `nextMatchSlot` if set, and falls back to pairing by `matchOrder`
 * within the next logical round for legacy brackets.
 */
export function applyWinnerAdvancement(
  matches: BracketMatch[],
  matchId: string,
  winnerId: string | null
): BracketMatch[] {
  const source = matches.find((m) => m.id === matchId);
  if (!source) return matches;

  const winnerSeed =
    winnerId && winnerId === source.teamAId
      ? source.seedA ?? null
      : winnerId && winnerId === source.teamBId
      ? source.seedB ?? null
      : null;

  const previousWinnerId = source.winnerId;

  // 1. Explicit target match link
  if (source.nextMatchId) {
    const slot = source.nextMatchSlot || (source.matchOrder % 2 === 1 ? 'A' : 'B');
    return matches.map((m) => {
      if (m.id !== source.nextMatchId) return m;
      if (winnerId === null && previousWinnerId) {
        if (slot === 'A' && m.teamAId === previousWinnerId) {
          return { ...m, teamAId: null, seedA: null };
        }
        if (slot === 'B' && m.teamBId === previousWinnerId) {
          return { ...m, teamBId: null, seedB: null };
        }
        return m;
      }
      return slot === 'A'
        ? { ...m, teamAId: winnerId, seedA: winnerSeed }
        : { ...m, teamBId: winnerId, seedB: winnerSeed };
    });
  }

  // 2. Fallback: find next round by round rank
  const roundRanks = Array.from(
    new Set(
      matches
        .filter((m) => !isThirdPlaceRound(m.round))
        .map((m) => getRoundSortRank(m.round, m.roundOrder))
    )
  ).sort((a, b) => a - b);

  const currentRank = getRoundSortRank(source.round, source.roundOrder);
  const currentIdx = roundRanks.indexOf(currentRank);
  if (currentIdx === -1 || currentIdx >= roundRanks.length - 1) {
    return matches;
  }

  const nextRank = roundRanks[currentIdx + 1];
  const nextRoundMatches = matches
    .filter((m) => !isThirdPlaceRound(m.round) && getRoundSortRank(m.round, m.roundOrder) === nextRank)
    .sort((a, b) => a.matchOrder - b.matchOrder);

  const currentRoundMatches = matches
    .filter((m) => !isThirdPlaceRound(m.round) && getRoundSortRank(m.round, m.roundOrder) === currentRank)
    .sort((a, b) => a.matchOrder - b.matchOrder);

  const posInRound = currentRoundMatches.findIndex((m) => m.id === source.id);
  if (posInRound < 0) return matches;

  const targetMatch = nextRoundMatches[Math.floor(posInRound / 2)];
  if (!targetMatch) return matches;

  const isSlotA = posInRound % 2 === 0;
  return matches.map((m) => {
    if (m.id !== targetMatch.id) return m;
    if (winnerId === null && previousWinnerId) {
      if (isSlotA && m.teamAId === previousWinnerId) {
        return { ...m, teamAId: null, seedA: null };
      }
      if (!isSlotA && m.teamBId === previousWinnerId) {
        return { ...m, teamBId: null, seedB: null };
      }
      return m;
    }
    return isSlotA
      ? { ...m, teamAId: winnerId, seedA: winnerSeed }
      : { ...m, teamBId: winnerId, seedB: winnerSeed };
  });
}

export const BASKET_CLASSMEETING_CAT_ID = 'basket-classmeeting-2026';

export function buildDefaultKoloniTeams(): Team[] {
  return Array.from({ length: 15 }, (_, idx) => {
    const num = idx + 1;
    return {
      id: `koloni-${num}`,
      name: `Koloni ${num}`,
      shortCode: `K${num}`,
      cohort: 'Koloni',
      captain: '—',
      motto: 'Ignite As One',
    };
  });
}

/**
 * Resolves existing Koloni 1..15 teams from `existingTeams` by name (case-insensitive)
 * or creates any missing ones, returning both the merged teams array and the ordered 15 team IDs.
 */
export function resolveKoloni15Teams(existingTeams: Team[]): {
  mergedTeams: Team[];
  koloniTeamIds: string[];
} {
  const byNormalizedName = new Map<string, Team>();
  for (const t of existingTeams) {
    byNormalizedName.set(t.name.trim().toLowerCase(), t);
  }

  const nextTeams = [...existingTeams];
  const koloniTeamIds: string[] = [];

  for (let i = 1; i <= 15; i++) {
    const label = `Koloni ${i}`;
    const existing = byNormalizedName.get(label.toLowerCase());
    if (existing) {
      koloniTeamIds.push(existing.id);
    } else {
      const created: Team = {
        id: `koloni-${i}`,
        name: label,
        shortCode: `K${i}`,
        cohort: 'Koloni',
        captain: '—',
        motto: 'Ignite As One',
      };
      nextTeams.push(created);
      koloniTeamIds.push(created.id);
    }
  }

  return { mergedTeams: nextTeams, koloniTeamIds };
}

/**
 * Generates the exact 15-team seeded single-elimination bracket matching
 * SportSchedulerPro `BASKET CLASSMEETING I 2026` (Koloni 1..15, Seed 1 Bye in Round 1).
 */
export function createBasketClassmeetingCategory(
  koloniTeamIds: string[],
  existingCategoryId?: string
): CategoryCompetition {
  const matches = generateSingleEliminationMatches({
    categoryIdPrefix: 'bsk26',
    teamIds: koloniTeamIds.slice(0, 15),
    drawMode: 'seeded',
    includeThirdPlace: false,
    venue: 'Lapangan Basket SMA Kolese Loyola',
    roundDates: [
      '3 – 4 Desember 2026',
      '5 Desember 2026',
      '7 Desember 2026',
      '9 Desember 2026',
    ],
    roundTimes: ['', '', '', ''],
    roundNames: ['Winners Round 1', 'Quarterfinals', 'Semifinals', 'Final'],
  });

  // Refine match-specific dates & schedule notes for the 15-team bracket
  const r1Times = ['', '08:00', '08:45', '09:30', '10:15', '11:00', '13:00', '13:45'];
  const r1Dates = [
    '3 Desember 2026',
    '3 Desember 2026',
    '3 Desember 2026',
    '3 Desember 2026',
    '4 Desember 2026',
    '4 Desember 2026',
    '4 Desember 2026',
    '4 Desember 2026',
  ];
  const qfTimes = ['08:30', '09:30', '10:30', '11:30'];
  const sfTimes = ['09:00', '10:30'];

  const scheduledMatches = matches.map((m) => {
    if (m.roundOrder === 1) {
      const idx = m.matchOrder - 1;
      return {
        ...m,
        date: r1Dates[idx] || '3 Desember 2026',
        time: r1Times[idx] || '',
        note: m.isBye ? 'Advances without playing (Bye)' : `Seed #${m.seedA} vs Seed #${m.seedB}`,
      };
    }
    if (m.roundOrder === 2) {
      const idx = m.matchOrder - 1;
      return {
        ...m,
        date: '5 Desember 2026',
        time: qfTimes[idx] || '09:00',
        note: idx === 0 ? 'Koloni 1 (Bye) vs Winner Match 2' : `Quarterfinal ${m.matchOrder}`,
      };
    }
    if (m.roundOrder === 3) {
      const idx = m.matchOrder - 1;
      return {
        ...m,
        date: '7 Desember 2026',
        time: sfTimes[idx] || '09:00',
        note: `Semifinal ${m.matchOrder}`,
      };
    }
    if (m.roundOrder === 4) {
      return {
        ...m,
        date: '9 Desember 2026',
        time: '13:00',
        note: 'Championship Final',
      };
    }
    return m;
  });

  return {
    id: existingCategoryId || BASKET_CLASSMEETING_CAT_ID,
    name: 'Basket Classmeeting I 2026',
    tagline: '15-Team Single Elimination · Seeded Draw (Koloni 1 – Koloni 15).',
    description:
      'Official basketball knockout bracket for Classmeeting I 2026 featuring 15 Koloni teams in a seeded single-elimination format with Seed #1 receiving a Round 1 Bye.',
    venue: 'Lapangan Basket SMA Kolese Loyola',
    format: '15-Team Single Elimination · Seeded Draw',
    scheduleWindow: '3 – 9 Desember 2026',
    imageUrl: '/src/assets/images/hero_class_meeting_1795157529622.jpg',
    matches: scheduledMatches,
  };
}
