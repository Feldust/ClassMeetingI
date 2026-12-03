import React, { useState, useMemo } from 'react';
import {
  Trophy,
  Calendar,
  MapPin,
  Clock,
  X,
  Check,
  Sparkles,
  UserCheck,
  Activity,
  Users,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { BracketMatch, SiteCopyConfig, Team } from '../types';
import {
  getRoundSortRank,
  getShortRoundTag,
  isThirdPlaceRound,
} from '../utils/bracketGenerator';

interface BracketViewProps {
  matches: BracketMatch[];
  teams: Team[];
  siteCopy?: Partial<SiteCopyConfig>;
  onSoundTap: () => void;
  onSelectMatch?: (match: BracketMatch) => void;
}

interface RoundColumn {
  key: string;
  title: string;
  shortTag: string;
  rank: number;
  matches: BracketMatch[];
}

export const BracketView: React.FC<BracketViewProps> = ({
  matches,
  teams,
  siteCopy,
  onSoundTap,
  onSelectMatch,
}) => {
  const titleMatchTag = siteCopy?.bracketTitleMatchTag || 'Title Match';
  const championLabel = siteCopy?.bracketChampionLabel || 'Tournament Champion';
  const helperNote =
    siteCopy?.bracketHelperNote ||
    'Click any bracket fixture above to inspect scorers ("Goal by"), MVPs, referees, venues, and team captains.';

  const [internalSelectedMatch, setInternalSelectedMatch] = useState<BracketMatch | null>(null);
  const [showTeamProgress, setShowTeamProgress] = useState(false);

  const handleOpenMatch = (match: BracketMatch) => {
    onSoundTap();
    if (onSelectMatch) {
      onSelectMatch(match);
    } else {
      setInternalSelectedMatch(match);
    }
  };

  const teamMap = useMemo(() => new Map<string, Team>(teams.map((t) => [t.id, t])), [teams]);

  const resolveColumnTitle = (rawRound: string): string => {
    const trimmed = rawRound.trim();
    if (trimmed === 'Qualifying Round' && siteCopy?.bracketColQualifying) {
      return siteCopy.bracketColQualifying;
    }
    if (trimmed === 'Quarterfinals' && siteCopy?.bracketColQuarterfinals) {
      return siteCopy.bracketColQuarterfinals;
    }
    if (trimmed === 'Semifinals' && siteCopy?.bracketColSemifinals) {
      return siteCopy.bracketColSemifinals;
    }
    if (trimmed === 'Final' && siteCopy?.bracketColFinal) {
      return siteCopy.bracketColFinal;
    }
    return trimmed || 'Round';
  };

  const { columns, thirdPlaceMatches, isBinaryTree } = useMemo(() => {
    const thirdPlace: BracketMatch[] = [];
    const mainMap = new Map<string, RoundColumn>();

    for (const m of matches) {
      if (isThirdPlaceRound(m.round)) {
        thirdPlace.push(m);
        continue;
      }
      const rank = getRoundSortRank(m.round, m.roundOrder);
      const key = `${rank}::${m.round.trim().toLowerCase()}`;
      const existing = mainMap.get(key);
      if (existing) {
        existing.matches.push(m);
      } else {
        mainMap.set(key, {
          key,
          title: resolveColumnTitle(m.round),
          shortTag: getShortRoundTag(m.round),
          rank,
          matches: [m],
        });
      }
    }

    const sortedColumns = Array.from(mainMap.values())
      .sort((a, b) => a.rank - b.rank)
      .map((col) => ({
        ...col,
        matches: [...col.matches].sort((a, b) => a.matchOrder - b.matchOrder),
      }));

    thirdPlace.sort((a, b) => a.matchOrder - b.matchOrder);

    // Check whether columns form a clean binary elimination tree (N, N/2, N/4, ..., 1)
    let binary = sortedColumns.length >= 2;
    if (binary) {
      for (let i = 0; i < sortedColumns.length - 1; i++) {
        const currLen = sortedColumns[i].matches.length;
        const nextLen = sortedColumns[i + 1].matches.length;
        if (currLen === 0 || nextLen === 0 || currLen !== nextLen * 2) {
          binary = false;
          break;
        }
      }
    }

    return { columns: sortedColumns, thirdPlaceMatches: thirdPlace, isBinaryTree: binary };
  }, [matches, siteCopy]);

  const getTeamLabel = (
    teamId: string | null,
    isByeSlot: boolean,
    sourceLabel?: string
  ) => {
    if (isByeSlot) {
      return {
        name: 'BYE — Advances automatically',
        short: 'BYE',
        captain: '—',
        motto: '',
        isPlaceholder: true,
        isBye: true,
      };
    }
    if (!teamId) {
      return {
        name: sourceLabel || 'To Be Determined',
        short: 'TBD',
        captain: '—',
        motto: '',
        isPlaceholder: true,
        isBye: false,
      };
    }
    const found = teamMap.get(teamId);
    if (!found) {
      return {
        name: teamId,
        short: teamId.slice(0, 5).toUpperCase(),
        captain: '—',
        motto: '',
        isPlaceholder: false,
        isBye: false,
      };
    }
    return {
      name: found.name,
      short: found.shortCode?.trim() || found.name.slice(0, 5).toUpperCase(),
      captain: found.captain?.trim() || '—',
      motto: found.motto?.trim() || '',
      isPlaceholder: false,
      isBye: false,
    };
  };

  const lastColumn = columns[columns.length - 1] || null;
  const hasFinalRound =
    lastColumn !== null &&
    (lastColumn.matches.length === 1 ||
      lastColumn.title.toLowerCase().includes('final'));
  const finalMatch = hasFinalRound ? lastColumn.matches[0] || null : null;
  const championTeam =
    finalMatch && finalMatch.winnerId ? teamMap.get(finalMatch.winnerId) || null : null;

  // Compute participating teams & tournament status for Team Progress panel
  const teamProgressRows = useMemo(() => {
    const tracker = new Map<
      string,
      {
        team: Team;
        seed: number | null;
        wins: number;
        losses: number;
        eliminatedIn: string | null;
        isChampion: boolean;
      }
    >();

    for (const m of matches) {
      for (const side of ['A', 'B'] as const) {
        const id = side === 'A' ? m.teamAId : m.teamBId;
        const seed = side === 'A' ? m.seedA : m.seedB;
        if (!id) continue;
        const team = teamMap.get(id);
        if (!team) continue;
        if (!tracker.has(id)) {
          tracker.set(id, {
            team,
            seed: typeof seed === 'number' ? seed : null,
            wins: 0,
            losses: 0,
            eliminatedIn: null,
            isChampion: false,
          });
        } else if (typeof seed === 'number' && tracker.get(id)!.seed === null) {
          tracker.get(id)!.seed = seed;
        }
      }
    }

    for (const m of matches) {
      if (m.status !== 'Completed' || !m.winnerId || m.isBye) continue;
      const winEntry = tracker.get(m.winnerId);
      if (winEntry) {
        winEntry.wins += 1;
        if (finalMatch && m.id === finalMatch.id) {
          winEntry.isChampion = true;
        }
      }
      const loserId =
        m.teamAId && m.teamAId !== m.winnerId
          ? m.teamAId
          : m.teamBId && m.teamBId !== m.winnerId
          ? m.teamBId
          : null;
      if (loserId) {
        const loseEntry = tracker.get(loserId);
        if (loseEntry) {
          loseEntry.losses += 1;
          loseEntry.eliminatedIn = m.round;
        }
      }
    }

    return Array.from(tracker.values()).sort((a, b) => {
      if (a.isChampion !== b.isChampion) return a.isChampion ? -1 : 1;
      if (a.losses !== b.losses) return a.losses - b.losses;
      if (a.seed !== null && b.seed !== null) return a.seed - b.seed;
      if (a.seed !== null) return -1;
      if (b.seed !== null) return 1;
      return a.team.name.localeCompare(b.team.name);
    });
  }, [matches, teamMap, finalMatch]);

  const renderMatchNode = (match: BracketMatch, tagLabel: string) => {
    const isABye = Boolean(match.isBye && !match.teamAId && match.teamBId);
    const isBBye = Boolean(match.isBye && match.teamAId && !match.teamBId);

    const teamA = getTeamLabel(match.teamAId, isABye, match.sourceLabelA);
    const teamB = getTeamLabel(match.teamBId, isBBye, match.sourceLabelB);

    const isWinnerA = Boolean(match.winnerId && match.winnerId === match.teamAId);
    const isWinnerB = Boolean(match.winnerId && match.winnerId === match.teamBId);
    const eventCount = match.events?.length || 0;

    return (
      <button
        key={match.id}
        type="button"
        onClick={() => handleOpenMatch(match)}
        className={`w-full text-left rounded-xl bg-white dark:bg-[#1C1917] border transition-colors duration-150 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-500 ${
          match.isBye
            ? 'border-stone-200/70 dark:border-stone-800/80 opacity-90 hover:border-stone-400 dark:hover:border-stone-600'
            : match.status === 'Live'
            ? 'border-amber-500/70 dark:border-amber-500/50 hover:border-amber-600'
            : 'border-stone-200/90 dark:border-stone-800 hover:border-stone-400 dark:hover:border-stone-600'
        }`}
      >
        {/* Header metadata */}
        <div className="px-3 py-1.5 border-b border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
          <div className="flex items-center gap-1.5 truncate">
            <span className="font-medium text-stone-600 dark:text-stone-300">{tagLabel}</span>
            {match.time && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{match.time}</span>
              </>
            )}
          </div>
          <span
            className={`font-medium whitespace-nowrap shrink-0 ${
              match.isBye
                ? 'text-stone-400 dark:text-stone-500'
                : match.status === 'Live'
                ? 'text-amber-700 dark:text-amber-400'
                : match.status === 'Completed'
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-stone-400 dark:text-stone-500'
            }`}
          >
            {match.isBye ? 'BYE' : match.status}
          </span>
        </div>

        {/* Team Rows */}
        <div className="divide-y divide-stone-100 dark:divide-stone-800/70">
          {(
            [
              {
                side: 'A',
                team: teamA,
                seed: match.seedA,
                score: match.scoreA,
                isWinner: isWinnerA,
              },
              {
                side: 'B',
                team: teamB,
                seed: match.seedB,
                score: match.scoreB,
                isWinner: isWinnerB,
              },
            ] as const
          ).map((row) => (
            <div
              key={row.side}
              className={`px-3 py-2 flex items-center justify-between gap-2.5 ${
                row.isWinner ? 'bg-[var(--accent-soft)]' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {typeof row.seed === 'number' && row.seed > 0 ? (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 shrink-0 tabular-nums">
                    #{row.seed}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-stone-400 dark:text-stone-500 w-7 shrink-0 truncate">
                    {row.team.short}
                  </span>
                )}
                <span
                  className={`text-xs sm:text-sm truncate ${
                    row.team.isBye
                      ? 'italic text-stone-400 dark:text-stone-500 text-xs'
                      : row.team.isPlaceholder
                      ? 'italic text-stone-400 dark:text-stone-500 text-xs'
                      : row.isWinner
                      ? 'font-semibold text-stone-950 dark:text-stone-50'
                      : 'text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {row.team.name}
                </span>
                {row.isWinner && (
                  <Check
                    className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                    aria-label="Winner"
                  />
                )}
              </div>
              <span
                className={`font-mono tabular-nums text-xs sm:text-sm shrink-0 ${
                  row.isWinner
                    ? 'font-semibold text-stone-950 dark:text-stone-50'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {row.team.isBye ? '—' : row.score !== null ? row.score : '—'}
              </span>
            </div>
          ))}
        </div>

        {/* Footer Cue when highlights / scorers are recorded */}
        {(eventCount > 0 || match.mvp) && (
          <div className="px-3 py-1.5 bg-stone-50/80 dark:bg-stone-900/50 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
            <span className="truncate">
              {eventCount > 0
                ? `${eventCount} match highlight${eventCount > 1 ? 's' : ''}`
                : 'Details ready'}
            </span>
            <span className="text-[var(--accent-text)] font-medium shrink-0 ml-2">
              View stats →
            </span>
          </div>
        )}
      </button>
    );
  };

  if (columns.length === 0 && thirdPlaceMatches.length === 0) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#1C1917] border border-stone-200/90 dark:border-stone-800 p-8 text-center">
        <p className="text-sm text-stone-600 dark:text-stone-400">
          No bracket matches have been scheduled for this category yet.
        </p>
      </div>
    );
  }

  const baseSlots = isBinaryTree ? columns[0].matches.length : 0;

  return (
    <div>
      <div className="overflow-x-auto pb-3">
        {isBinaryTree ? (
          <div className="inline-flex min-w-full items-stretch">
            {columns.map((col, colIdx) => {
              const spanRows = Math.pow(2, colIdx);
              const isLastCol = colIdx === columns.length - 1;

              return (
                <React.Fragment key={col.key}>
                  {/* Round Column */}
                  <div className="flex-1 min-w-[244px] flex flex-col">
                    <div className="pb-2.5 mb-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                      <h4 className="font-serif text-base font-medium text-stone-900 dark:text-stone-100 truncate">
                        {col.title}
                      </h4>
                      <span className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums shrink-0">
                        {isLastCol && col.matches.length === 1
                          ? titleMatchTag
                          : `${col.matches.length} ${col.matches.length === 1 ? 'Match' : 'Matches'}`}
                      </span>
                    </div>

                    <div
                      className="grid flex-1 gap-y-3"
                      style={{
                        gridTemplateRows: `repeat(${baseSlots}, minmax(96px, 1fr))`,
                      }}
                    >
                      {col.matches.map((m, mIdx) => {
                        const rowStart = mIdx * spanRows + 1;
                        return (
                          <div
                            key={m.id}
                            className="flex flex-col justify-center"
                            style={{
                              gridRow: `${rowStart} / span ${spanRows}`,
                            }}
                          >
                            {renderMatchNode(
                              m,
                              isLastCol && col.matches.length === 1
                                ? 'Grand Final'
                                : `${col.shortTag} ${mIdx + 1}`
                            )}

                            {/* Champion callout right below the Grand Final */}
                            {isLastCol && col.matches.length === 1 && (
                              <div className="mt-4 rounded-xl bg-[#F5F1E8] dark:bg-stone-900/80 border border-stone-200/90 dark:border-stone-800 p-4">
                                <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1.5">
                                  <Trophy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                                  <span>{championLabel}</span>
                                </div>
                                {championTeam ? (
                                  <div>
                                    <p className="font-serif text-lg font-semibold text-stone-950 dark:text-stone-50">
                                      {championTeam.name}
                                    </p>
                                    {championTeam.captain?.trim() &&
                                      championTeam.captain.trim() !== '—' && (
                                        <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                                          Captained by {championTeam.captain}
                                        </p>
                                      )}
                                  </div>
                                ) : (
                                  <p className="text-sm text-stone-600 dark:text-stone-400">
                                    Awaiting Championship Final result (
                                    {finalMatch?.date || 'Scheduled'})
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Optional 3rd Place match tucked beneath Champion card */}
                            {isLastCol &&
                              col.matches.length === 1 &&
                              thirdPlaceMatches.length > 0 && (
                                <div className="mt-4 space-y-2">
                                  <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                                    3rd Place Match
                                  </p>
                                  {thirdPlaceMatches.map((tm, tIdx) =>
                                    renderMatchNode(
                                      tm,
                                      thirdPlaceMatches.length > 1
                                        ? `3rd Place ${tIdx + 1}`
                                        : '3rd Place'
                                    )
                                  )}
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Visual Tree Connector Column */}
                  {!isLastCol && (
                    <div className="w-7 shrink-0 flex flex-col" aria-hidden="true">
                      <div className="pb-2.5 mb-4 border-b border-transparent">
                        <span className="text-base invisible">·</span>
                      </div>
                      <div
                        className="grid flex-1 gap-y-3"
                        style={{
                          gridTemplateRows: `repeat(${baseSlots}, minmax(96px, 1fr))`,
                        }}
                      >
                        {Array.from({ length: col.matches.length / 2 }).map((_, pairIdx) => {
                          const pairSpan = spanRows * 2;
                          const rowStart = pairIdx * pairSpan + 1;
                          return (
                            <div
                              key={`${col.key}-conn-${pairIdx}`}
                              className="relative w-full h-full"
                              style={{
                                gridRow: `${rowStart} / span ${pairSpan}`,
                              }}
                            >
                              {/* Top feeder arm */}
                              <div className="absolute left-0 w-1/2 top-[25%] h-[25%] border-t border-r border-stone-300 dark:border-stone-700 rounded-tr-sm" />
                              {/* Bottom feeder arm */}
                              <div className="absolute left-0 w-1/2 top-[50%] h-[25%] border-b border-r border-stone-300 dark:border-stone-700 rounded-br-sm" />
                              {/* Outgoing stem */}
                              <div className="absolute left-1/2 w-1/2 top-[50%] border-t border-stone-300 dark:border-stone-700" />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        ) : (
          /* Flexible Multi-Column Layout for custom / non-power-of-2 round shapes */
          <div
            className="grid gap-6 items-stretch"
            style={{
              minWidth: `${Math.max(1, columns.length) * 265}px`,
              gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(240px, 1fr))`,
            }}
          >
            {columns.map((col, colIdx) => {
              const isLastCol = colIdx === columns.length - 1;
              return (
                <div key={col.key} className="flex flex-col justify-between gap-4">
                  <div className="pb-2 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                    <h4 className="font-serif text-base font-medium text-stone-900 dark:text-stone-100 truncate">
                      {col.title}
                    </h4>
                    <span className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums shrink-0">
                      {col.matches.length} {col.matches.length === 1 ? 'Match' : 'Matches'}
                    </span>
                  </div>

                  <div className="flex flex-col justify-around flex-1 gap-4">
                    {col.matches.map((m, idx) =>
                      renderMatchNode(
                        m,
                        isLastCol && hasFinalRound && col.matches.length === 1
                          ? 'Grand Final'
                          : `${col.shortTag} ${idx + 1}`
                      )
                    )}

                    {isLastCol && hasFinalRound && (
                      <div className="rounded-xl bg-[#F5F1E8] dark:bg-stone-900/80 border border-stone-200/90 dark:border-stone-800 p-4">
                        <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 mb-1.5">
                          <Trophy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                          <span>{championLabel}</span>
                        </div>
                        {championTeam ? (
                          <div>
                            <p className="font-serif text-lg font-semibold text-stone-950 dark:text-stone-50">
                              {championTeam.name}
                            </p>
                            {championTeam.captain?.trim() &&
                              championTeam.captain.trim() !== '—' && (
                                <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                                  Captained by {championTeam.captain}
                                </p>
                              )}
                          </div>
                        ) : (
                          <p className="text-sm text-stone-600 dark:text-stone-400">
                            Awaiting Championship Final result ({finalMatch?.date || 'Scheduled'})
                          </p>
                        )}
                      </div>
                    )}

                    {isLastCol && thirdPlaceMatches.length > 0 && (
                      <div className="space-y-2 pt-2">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                          3rd Place Match
                        </p>
                        {thirdPlaceMatches.map((tm, tIdx) =>
                          renderMatchNode(
                            tm,
                            thirdPlaceMatches.length > 1 ? `3rd Place ${tIdx + 1}` : '3rd Place'
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Helper note + Toggleable Team Progress Table */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-stone-500 dark:text-stone-400">{helperNote}</p>

        {teamProgressRows.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onSoundTap();
              setShowTeamProgress((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#1C1917] text-stone-700 dark:text-stone-300 hover:border-stone-400 dark:hover:border-stone-600 transition-colors cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>Team Progress ({teamProgressRows.length})</span>
            {showTeamProgress ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {showTeamProgress && teamProgressRows.length > 0 && (
        <div className="mt-4 rounded-2xl bg-white dark:bg-[#1C1917] border border-stone-200/90 dark:border-stone-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 text-stone-500 dark:text-stone-400 text-xs">
                  <th className="py-2.5 pl-4 pr-3 font-medium w-16">Seed</th>
                  <th className="py-2.5 px-3 font-medium">Team</th>
                  <th className="py-2.5 px-3 font-medium text-right">W – L</th>
                  <th className="py-2.5 pl-3 pr-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                {teamProgressRows.map((row) => (
                  <tr
                    key={row.team.id}
                    className="hover:bg-stone-50/70 dark:hover:bg-stone-900/40 transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-3 font-mono tabular-nums text-xs text-stone-500 dark:text-stone-400">
                      {row.seed ? `#${row.seed}` : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-stone-900 dark:text-stone-100">
                      {row.team.name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                      {row.wins} – {row.losses}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 text-right">
                      {row.isChampion ? (
                        <span className="font-semibold text-[var(--accent-text)]">Champion</span>
                      ) : row.eliminatedIn ? (
                        <span className="text-stone-500 dark:text-stone-400">
                          Eliminated ({row.eliminatedIn})
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                          Unbeaten
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Rich Match Detail Modal (when BracketView manages its own modal state) */}
      {!onSelectMatch && internalSelectedMatch && (
        <MatchBreakdownModal
          match={internalSelectedMatch}
          teams={teams}
          onClose={() => setInternalSelectedMatch(null)}
        />
      )}
    </div>
  );
};

interface MatchBreakdownModalProps {
  match: BracketMatch;
  teams: Team[];
  onClose: () => void;
}

export const MatchBreakdownModal: React.FC<MatchBreakdownModalProps> = ({
  match,
  teams,
  onClose,
}) => {
  const teamMap = new Map<string, Team>(teams.map((t) => [t.id, t]));
  const getTeamLabel = (
    teamId: string | null,
    isByeSlot = false,
    sourceLabel?: string
  ) => {
    if (isByeSlot) {
      return { name: 'BYE — Advances without playing', short: 'BYE', captain: '—', motto: '' };
    }
    if (!teamId) {
      return { name: sourceLabel || 'To Be Determined', short: 'TBD', captain: '—', motto: '' };
    }
    const found = teamMap.get(teamId);
    if (!found) {
      return { name: teamId, short: teamId.slice(0, 5).toUpperCase(), captain: '—', motto: '' };
    }
    return {
      name: found.name,
      short: found.shortCode?.trim() || found.name.slice(0, 5).toUpperCase(),
      captain: found.captain?.trim() || '—',
      motto: found.motto?.trim() || '',
    };
  };

  const isABye = Boolean(match.isBye && !match.teamAId && match.teamBId);
  const isBBye = Boolean(match.isBye && match.teamAId && !match.teamBId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-2xl bg-[#FBF9F5] dark:bg-[#1C1917] border border-stone-200 dark:border-stone-800 shadow-2xl text-stone-900 dark:text-stone-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-stone-200 dark:border-stone-800 flex items-start justify-between gap-4 shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span>{match.round}</span>
              <span aria-hidden="true">·</span>
              <span>Match {match.matchOrder}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--accent-text)]">
                {match.isBye ? 'BYE (Auto-Advance)' : match.status}
              </span>
            </div>
            <h3 className="font-serif text-xl font-semibold mt-1">Match Breakdown</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fixture modal"
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-stone-200/60 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Team Cards */}
          <div className="space-y-2.5">
            {(['A', 'B'] as const).map((side) => {
              const tId = side === 'A' ? match.teamAId : match.teamBId;
              const seed = side === 'A' ? match.seedA : match.seedB;
              const score = side === 'A' ? match.scoreA : match.scoreB;
              const isByeSlot = side === 'A' ? isABye : isBBye;
              const sourceLabel = side === 'A' ? match.sourceLabelA : match.sourceLabelB;
              const info = getTeamLabel(tId, isByeSlot, sourceLabel);
              const won = Boolean(match.winnerId && match.winnerId === tId);

              return (
                <div
                  key={side}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-4 ${
                    won
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {typeof seed === 'number' && seed > 0 ? (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400">
                          #{seed}
                        </span>
                      ) : (
                        <span className="font-mono text-[11px] text-stone-400 dark:text-stone-500">
                          {info.short}
                        </span>
                      )}
                      <p className="font-medium text-sm text-stone-950 dark:text-stone-100 truncate">
                        {info.name}
                      </p>
                      {won && (
                        <span className="text-[11px] font-semibold text-[var(--accent-text)]">
                          {match.isBye ? 'Advances' : 'Winner'}
                        </span>
                      )}
                    </div>
                    {!isByeSlot && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                        Captain: {info.captain}
                        {info.motto ? ` · "${info.motto}"` : ''}
                      </p>
                    )}
                  </div>
                  <div className="font-mono tabular-nums text-2xl font-semibold text-stone-900 dark:text-stone-100 shrink-0">
                    {isByeSlot ? '—' : score !== null ? score : '—'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Match Summary & MVP */}
          {(match.summary || match.mvp) && (
            <div className="rounded-xl bg-white dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 p-4 space-y-2.5">
              {match.mvp && (
                <div className="flex items-center gap-2 text-xs">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span className="text-stone-500 dark:text-stone-400">Match MVP:</span>
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {match.mvp}
                  </span>
                </div>
              )}
              {match.summary && (
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {match.summary}
                </p>
              )}
            </div>
          )}

          {/* Match Highlights / Scorers Timeline */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              <Activity className="w-3.5 h-3.5 text-[var(--accent-text)]" />
              <span>Match Events &amp; Highlights</span>
            </div>

            {match.events && match.events.length > 0 ? (
              <div className="rounded-xl bg-white dark:bg-stone-900/60 border border-stone-200/80 dark:border-stone-800 divide-y divide-stone-100 dark:divide-stone-800">
                {match.events.map((ev) => {
                  const sideTeam =
                    ev.teamSide === 'A'
                      ? getTeamLabel(match.teamAId, isABye, match.sourceLabelA)
                      : getTeamLabel(match.teamBId, isBBye, match.sourceLabelB);

                  return (
                    <div
                      key={ev.id}
                      className="px-4 py-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                            {sideTeam.short}
                          </span>
                          <span className="font-semibold text-[var(--accent-text)]">
                            {ev.type}
                          </span>
                          <span className="font-medium text-stone-950 dark:text-stone-100">
                            {ev.player}
                          </span>
                        </div>
                        {ev.detail && (
                          <p className="text-stone-500 dark:text-stone-400 leading-relaxed">
                            {ev.detail}
                          </p>
                        )}
                      </div>
                      {ev.minuteOrStage && (
                        <span className="font-mono tabular-nums text-[11px] text-stone-500 dark:text-stone-400 shrink-0 pt-0.5">
                          {ev.minuteOrStage}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-stone-500 dark:text-stone-400 italic">
                No play-by-play events or goal logs recorded for this fixture yet.
              </p>
            )}
          </div>

          {/* Venue, Schedule & Referee Metadata */}
          <div className="pt-3 border-t border-stone-200/80 dark:border-stone-800 space-y-2 text-xs text-stone-600 dark:text-stone-400">
            <div className="flex flex-wrap items-center gap-3">
              {match.date && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-stone-400" />
                  {match.date}
                </span>
              )}
              {match.time && (
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  {match.time}
                </span>
              )}
              {match.venue && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" />
                  {match.venue}
                </span>
              )}
            </div>
            {match.referee && (
              <div className="flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-stone-400" />
                <span>Official: {match.referee}</span>
              </div>
            )}
            {match.note && (
              <p className="text-stone-700 dark:text-stone-300 pt-1">Note: {match.note}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
