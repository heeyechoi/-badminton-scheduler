import { effectiveGameCount } from '../store/selectors'
import { PRO_SKILL } from '../data/skillLevels'

// Session-wide numbers for the 게임 로그 "전체보기" dashboard and the periodic
// "이런 게임이 필요해 보여요" reminder. Counts come from completed games (the
// same data as each player's card), so the dashboard matches what cards show.

const sameGenderType = (p) => (p.gender === '남' ? '남복' : '여복')

/** Completed games this session, by type and by 빡겜/즐겜. */
export function sessionStats(gamesById) {
  const done = Object.values(gamesById ?? {}).filter((g) => g?.status === 'completed')
  const byType = { 혼복: 0, 남복: 0, 여복: 0, 즐겜: 0 }
  const byClass = { 빡겜: 0, 즐겜: 0 }
  for (const g of done) {
    byType[g.type] = (byType[g.type] ?? 0) + 1
    if (g.classification) byClass[g.classification] = (byClass[g.classification] ?? 0) + 1
  }
  return { total: done.length, byType, byClass }
}

/** 혼복 vs own-gender doubles for one player, and which one they're short of. */
export function typeBalance(p) {
  const same = sameGenderType(p)
  const mix = p.gamesByType?.혼복 ?? 0
  const own = p.gamesByType?.[same] ?? 0
  return {
    mix,
    own,
    ownLabel: p.gender === '남' ? '남' : '여',
    gap: Math.abs(mix - own),
    need: mix < own ? '혼복' : same,
  }
}

/**
 * Fewest games first (card count: completed + playing + queued); ties go to
 * whoever has waited longest since their last game.
 */
export function fewestGames(players, reservedIds, n = 3) {
  return players
    .map((p) => ({ player: p, count: effectiveGameCount(p, reservedIds.has(p.id)) }))
    .sort((a, b) => a.count - b.count || (a.player.lastGameEndedAt ?? 0) - (b.player.lastGameEndedAt ?? 0))
    .slice(0, n)
}

/** Biggest 혼복 vs 남복/여복 gaps (2+ — the same threshold that turns a card's tally orange). */
export function typeImbalance(players, n = 3) {
  return players
    .map((p) => ({ player: p, ...typeBalance(p) }))
    .filter((x) => x.gap >= 2)
    .sort((a, b) => b.gap - a.gap || a.player.name.localeCompare(b.player.name, 'ko'))
    .slice(0, n)
}

/**
 * Reminder content: among people who could take a new game right now (not
 * resting, not on court, not already queued) — who's behind on games, and who
 * needs 혼복 / 남복 / 여복 to even out. Empty lists = nothing worth saying.
 */
export function neededGames(players, reservedIds) {
  const free = players.filter((p) => p.status === '대기중' && !reservedIds.has(p.id))
  if (free.length === 0) return { fewest: [], needs: [] }
  const all = players.map((p) => effectiveGameCount(p, reservedIds.has(p.id)))
  const avg = all.reduce((a, b) => a + b, 0) / all.length
  // "Behind" = at least one game under the session average.
  // 선수 (invited guests) aren't flagged as "behind on games".
  const fewest = fewestGames(
    free.filter((p) => p.skill !== PRO_SKILL),
    reservedIds,
    3,
  ).filter((x) => x.count <= avg - 1)
  const needs = typeImbalance(free, 4)
  return { fewest, needs }
}

// Reminder slots: the first at 1 hour into the session, then every 30 minutes,
// until the session's planned end.
export const INSIGHT_FIRST_MS = 60 * 60 * 1000
export const INSIGHT_EVERY_MS = 30 * 60 * 1000

/** Index of the latest reminder slot reached (0 = the 1-hour mark), or -1. */
export function currentInsightSlot(session, now) {
  if (!session?.startedAt) return -1
  const elapsed = now - session.startedAt
  const endMs = (session.durationMinutes ?? 0) * 60 * 1000
  if (elapsed < INSIGHT_FIRST_MS || (endMs && elapsed > endMs)) return -1
  return Math.floor((elapsed - INSIGHT_FIRST_MS) / INSIGHT_EVERY_MS)
}
