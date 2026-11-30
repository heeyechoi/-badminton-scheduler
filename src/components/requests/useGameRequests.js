import { useAppStore } from '../../store/useAppStore'
import { useEffect } from 'react'
import { currentRequests, isSettling, resolveGameRequest } from '../../lib/gameRequests'
import { requestBlockers, reservedPlayerIds } from '../../store/selectors'

export const requestMemberIds = (req) => [req.fromId, ...(req.withIds ?? [])]

/**
 * This session's open game requests, split by where the admin handles them:
 * - `swappable`: blocked only because someone is already in a queued game (no
 *   one resting) → offered right under that game as "요청 조합으로 변경",
 *   keyed by its game id (the first queued game, in queue order, holding a
 *   requested player).
 * - `listed`: everything else, oldest first with 보류 ones last → the 대기
 *   panel's 요청 section, each with its blockers (empty = 수락 works now,
 *   which loads 수동매칭).
 */
export function useGameRequests() {
  const gameRequests = useAppStore((s) => s.gameRequests)
  const sessionStartedAt = useAppStore((s) => s.session.startedAt)
  const players = useAppStore((s) => s.players)
  const queueOrder = useAppStore((s) => s.queueOrder)
  const gamesById = useAppStore((s) => s.gamesById)
  const reserved = reservedPlayerIds(queueOrder, gamesById)
  const swappable = []
  const listed = []
  for (const req of currentRequests(gameRequests, sessionStartedAt)) {
    const ids = requestMemberIds(req)
    const blockers = requestBlockers(ids, players, reserved)
    // A held (보류) request is never offered as a swap — it waits in the list.
    const gameId =
      !req.heldAt && blockers.length && blockers.every((b) => b.reason === '대기열')
        ? queueOrder.find((qid) => {
            const g = gamesById[qid]
            return g && [...g.teamA, ...g.teamB].some((pid) => pid && ids.includes(pid))
          })
        : null
    if (gameId) swappable.push({ req, gameId })
    else listed.push({ req, blockers })
  }
  // Held requests sink below the fresh ones (each group stays oldest first).
  listed.sort((a, b) => Boolean(a.req.heldAt) - Boolean(b.req.heldAt))
  return { swappable, listed }
}

/**
 * Admin side: a request disappears by itself ("성사") once a game holding all
 * of its players has been made after it was sent — queued or on court, however
 * it got made (recommendation, 수동매칭, drag). Idempotent across admin devices.
 */
export function useAutoSettleRequests() {
  const gameRequests = useAppStore((s) => s.gameRequests)
  const sessionStartedAt = useAppStore((s) => s.session.startedAt)
  const gamesById = useAppStore((s) => s.gamesById)
  useEffect(() => {
    const games = Object.values(gamesById ?? {})
    for (const req of currentRequests(gameRequests, sessionStartedAt)) {
      if (isSettling(req)) continue
      const ids = requestMemberIds(req)
      const made = games.some((g) => {
        if (!g || g.createdAt < req.createdAt) return false
        const inGame = new Set([...g.teamA, ...g.teamB].filter(Boolean))
        return ids.every((id) => inGame.has(id))
      })
      if (made) {
        resolveGameRequest(req, '성사')
        useAppStore.setState({ toast: '요청한 조합으로 게임이 잡혀서 요청이 정리됐어요' })
      }
    }
  }, [gameRequests, sessionStartedAt, gamesById])
}
