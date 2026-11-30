import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { makeId } from '../lib/id'
import { buildGame, findFreeCourt, gamePlayerIds, isGameComplete } from '../lib/courtAssignment'
import { classifyAndScoreSkill } from '../lib/skill'
import { deriveGameType, deriveManualGameType } from '../lib/gameType'
import { isUnavailable } from '../lib/playerStatus'
import { reservedPlayerIds, requestBlockers } from './selectors'
import { playCourtAssignedAnnouncement } from '../lib/sound'
import { PERSIST_KEY } from '../lib/localMode'
import { MAX_PROS_PER_GAME, proCount } from '../data/skillLevels'

const initialSession = {
  courtCount: 0,
  skillLevels: [],
  durationMinutes: 180,
  startedAt: null,
  // Shown in place of "배드민턴 게임 스케줄러" in the admin header and the
  // participant/preview screen when set — falls back to that default otherwise.
  name: '',
}

// Games ended before this much play time are dropped instead of counted (see endGame).
export const MIN_COUNTED_GAME_MS = 5 * 60 * 1000

function makeCourts(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: makeId(),
    number: i + 1,
    status: 'empty',
    currentGameId: null,
    justFilledAt: null,
  }))
}

// Keeps queued games that include someone still mid-game or resting (pre-booked
// ahead of time) sunk to the back of the queue, behind every fully-ready entry —
// a stable partition, so relative order within each group never shuffles.
function sortQueueByReadiness(queueOrder, gamesById, players) {
  const playerById = new Map(players.map((p) => [p.id, p]))
  const isReady = (gameId) => {
    const game = gamesById[gameId]
    return isGameComplete(game) && gamePlayerIds(game).every((pid) => !isUnavailable(playerById.get(pid)))
  }
  return [...queueOrder.filter(isReady), ...queueOrder.filter((id) => !isReady(id))]
}

// 선수 are invited guests who rally with members — never two in one game.
const PRO_LIMIT_TOAST = '선수는 한 게임에 1명만 들어갈 수 있어요'
const tooManyPros = (ids, players) => proCount(ids.filter(Boolean).map((id) => players.find((p) => p.id === id))) > MAX_PROS_PER_GAME

function makePlayer({ name, gender, skill, affiliation }) {
  return {
    id: makeId(),
    name,
    gender,
    skill,
    affiliation: affiliation ?? '',
    status: '대기중',
    totalGames: 0,
    casualGames: 0,
    intenseGames: 0,
    gamesByType: { 혼복: 0, 남복: 0, 여복: 0, 즐겜: 0 },
    pairHistory: {},
    createdAt: Date.now(),
    lastGameEndedAt: null,
  }
}

export const useAppStore = create(
  persist(
    (set, get) => ({
      session: initialSession,
      players: [],
      courts: [],
      gamesById: {},
      queueOrder: [],

      filters: { genders: [], skills: [], hideInGame: true, sortByGameCount: false, sortBy: 'skill' },
      // Fixed 4-slot array (null = empty seat) rather than a compacted list, so a
      // specific slot can be targeted directly by drag-drop or the picker dropdown.
      builderSelection: [null, null, null, null],
      builderType: '혼복',
      targetPlayerIds: [],
      targetModeEnabled: true,
      theme: { male: null, female: null },
      rejectedSignatures: {},
      toast: null,
      soundEnabled: true,
      // Mirrored from liveState/gameRequests (written by participants, see
      // lib/gameRequests.js). Never persisted or pushed by admins.
      gameRequests: {},
      // Mirrored from liveState/requestLog — every request and how it was settled.
      requestLog: {},
      setSoundEnabled: (enabled) => set({ soundEnabled: enabled }),
      // Shown as a banner at the top of the participant/preview screen — synced
      // to viewers the same way courts/queue are (see main.jsx's push list).
      announcement: '',
      setAnnouncement: (text) => set({ announcement: text }),

      initSession: ({ courtCount, skillLevels, durationMinutes, startAt, name }) =>
        set({
          session: {
            courtCount,
            skillLevels,
            durationMinutes,
            startedAt: startAt ?? Date.now(),
            name: name ?? '',
          },
          courts: makeCourts(courtCount),
        }),

      updateSessionSettings: (patch) =>
        set((state) => ({ session: { ...state.session, ...patch } })),

      // Grows by appending empty courts, or shrinks from the end — refuses (returns
      // false) if any court that would be removed is currently in use.
      setCourtCount: (newCount) => {
        const { courts } = get()
        if (newCount === courts.length) return true
        if (newCount > courts.length) {
          const additional = Array.from({ length: newCount - courts.length }, (_, i) => ({
            id: makeId(),
            number: courts.length + i + 1,
            status: 'empty',
            currentGameId: null,
            justFilledAt: null,
          }))
          set((state) => ({
            courts: [...state.courts, ...additional],
            session: { ...state.session, courtCount: newCount },
          }))
          return true
        }
        const toRemove = courts.slice(newCount)
        if (toRemove.some((c) => c.status === 'in-use')) return false
        set((state) => ({
          courts: state.courts.slice(0, newCount),
          session: { ...state.session, courtCount: newCount },
        }))
        return true
      },

      setTargetModeEnabled: (enabled) =>
        set({ targetModeEnabled: enabled, targetPlayerIds: enabled ? get().targetPlayerIds : [] }),

      setThemeColor: (gender, hexColor) =>
        set((state) => ({ theme: { ...state.theme, [gender]: hexColor } })),

      resetTheme: () => set({ theme: { male: null, female: null } }),

      addPlayer: (form) => set((state) => ({ players: [...state.players, makePlayer(form)] })),

      addPlayers: (forms) =>
        set((state) => ({ players: [...state.players, ...forms.map(makePlayer)] })),

      updatePlayer: (id, patch) =>
        set((state) => ({
          players: state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),

      removePlayer: (id) =>
        set((state) => ({ players: state.players.filter((p) => p.id !== id) })),

      togglePlayerRest: (id) => {
        let turnedOffRest = false
        set((state) => {
          const players = state.players.map((p) => {
            if (p.id !== id) return p
            if (p.status !== '대기중' && p.status !== '휴식중') return p
            turnedOffRest = p.status === '휴식중'
            return { ...p, status: turnedOffRest ? '대기중' : '휴식중' }
          })
          return {
            players,
            queueOrder: sortQueueByReadiness(state.queueOrder, state.gamesById, players),
          }
        })
        // Rest ending might make a queued pre-booked game ready — give every idle court a chance.
        if (turnedOffRest) get()._fillAllEmptyCourts()
      },

      setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),

      toggleTargetPlayer: (id) =>
        set((state) => ({
          targetPlayerIds: state.targetPlayerIds.includes(id)
            ? state.targetPlayerIds.filter((tid) => tid !== id)
            : [...state.targetPlayerIds, id],
        })),

      clearTargetPlayers: () => set({ targetPlayerIds: [] }),

      toggleBuilderSelect: (playerId) =>
        set((state) => {
          const current = state.builderSelection
          let nextSelection
          const existingIndex = current.indexOf(playerId)
          if (existingIndex !== -1) {
            nextSelection = [...current]
            nextSelection[existingIndex] = null
          } else {
            const emptyIndex = current.indexOf(null)
            if (emptyIndex === -1) return {}
            nextSelection = [...current]
            nextSelection[emptyIndex] = playerId
          }
          const selectedPlayers = nextSelection
            .filter(Boolean)
            .map((id) => state.players.find((p) => p.id === id))
            .filter(Boolean)
          return {
            builderSelection: nextSelection,
            builderType: deriveManualGameType(selectedPlayers),
          }
        }),

      // Places a specific player into a specific slot (drag-drop from the roster,
      // or the empty-slot picker dropdown) — removes them from any other slot they
      // may already occupy first, so a player is never selected twice at once.
      setBuilderSlotPlayer: (index, playerId) =>
        set((state) => {
          const nextSelection = state.builderSelection.map((id, i) =>
            i === index ? playerId : id === playerId ? null : id,
          )
          const selectedPlayers = nextSelection
            .filter(Boolean)
            .map((id) => state.players.find((p) => p.id === id))
            .filter(Boolean)
          return {
            builderSelection: nextSelection,
            builderType: deriveManualGameType(selectedPlayers),
          }
        }),

      // Swaps the players (or empty seats) at two builder slot positions.
      swapBuilderSlots: (indexA, indexB) =>
        set((state) => {
          const nextSelection = [...state.builderSelection]
          ;[nextSelection[indexA], nextSelection[indexB]] = [nextSelection[indexB], nextSelection[indexA]]
          return { builderSelection: nextSelection }
        }),

      resetBuilder: () => set({ builderSelection: [null, null, null, null], builderType: '혼복' }),

      // Accepting a participant's game request: replaces the manual builder with
      // the requested players. Anyone who can't be picked right now (resting, or
      // already in a queued game) is left out — returns their names so the caller
      // can tell the operator.
      // All-or-nothing: if anyone in the request is resting or already reserved
      // in a queued game, nothing is loaded and their names come back — the 요청 section
      // keeps it so it can be accepted once they're free again.
      loadBuilderFromRequest: (playerIds) => {
        const { players, queueOrder, gamesById } = get()
        const blocked = requestBlockers(playerIds, players, reservedPlayerIds(queueOrder, gamesById))
        if (blocked.length) return blocked
        const picked = [...new Set(playerIds)].map((id) => players.find((x) => x.id === id)).filter(Boolean).slice(0, 4)
        set({
          builderSelection: [0, 1, 2, 3].map((i) => picked[i]?.id ?? null),
          builderType: deriveManualGameType(picked),
        })
        return []
      },

      clearToast: () => set({ toast: null }),

      // A game request whose only blocker is that some of its players are already
      // booked in a queued game: replace that queued game with the requested
      // combination, placed at the very back of the queue. The replaced game is
      // dropped (its other players go back to the pool); if a requested player was
      // also in a different queued game, only their seat there is opened up (a game
      // left with fewer than 2 players is dropped too). Returns false if anyone in
      // the request is resting or missing, or the game is no longer queued.
      replaceQueuedGameWithRequest: (gameId, playerIds) => {
        const { players, gamesById } = get()
        const ids = [...new Set(playerIds)].filter((id) => players.some((p) => p.id === id)).slice(0, 4)
        const selected = ids.map((id) => players.find((p) => p.id === id))
        if (gamesById[gameId]?.status !== 'queued' || ids.length < 2 || selected.some((p) => p.status === '휴식중'))
          return false
        if (tooManyPros(ids, players)) {
          set({ toast: PRO_LIMIT_TOAST })
          return false
        }
        const game = buildGame(selected, deriveManualGameType(selected))
        set((state) => {
          const nextGames = { ...state.gamesById }
          delete nextGames[gameId]
          let order = state.queueOrder.filter((id) => id !== gameId)
          for (const qid of order) {
            const g = nextGames[qid]
            if (!g || !gamePlayerIds(g).some((pid) => pid && ids.includes(pid))) continue
            const open = (team) => team.map((pid) => (ids.includes(pid) ? null : pid))
            const updated = { ...g, teamA: open(g.teamA), teamB: open(g.teamB) }
            if (gamePlayerIds(updated).filter(Boolean).length < 2) {
              delete nextGames[qid]
              order = order.filter((id) => id !== qid)
            } else nextGames[qid] = updated
          }
          nextGames[game.id] = game
          return { gamesById: nextGames, queueOrder: [...order, game.id] }
        })
        // Normally no court is idle while games wait, but if one is, let it pick up.
        get()._fillAllEmptyCourts()
        return true
      },


      // 2 or 3 selected players register as a "partial" queued game with open
      // seats — it can never take a court until the remaining seats are filled
      // in later (drag a roster player into the empty slot).
      registerBuilderGame: () => {
        const { builderSelection, builderType, players, queueOrder, gamesById } = get()
        const playerIds = builderSelection.filter(Boolean)
        if (playerIds.length < 2) return
        // Selection can go stale: someone picked into the builder may since have been
        // queued via a recommendation or set to rest. Registering anyway would put
        // them in two queued games at once — drop them from the builder instead.
        const reserved = reservedPlayerIds(queueOrder, gamesById)
        const stale = playerIds.filter(
          (id) => reserved.has(id) || players.find((p) => p.id === id)?.status === '휴식중',
        )
        if (stale.length) {
          set({
            builderSelection: builderSelection.map((id) => (stale.includes(id) ? null : id)),
            toast: '이미 대기열에 있거나 휴식중인 선수를 제외했어요. 다시 확인 후 등록해주세요',
          })
          return
        }
        if (get()._createGameFromPlayerIds(playerIds, builderType))
          set({ builderSelection: [null, null, null, null] })
      },

      acceptSuggestion: (suggestion) => {
        get()._createGameFromPlayerIds(
          suggestion.players.map((p) => p.id),
          suggestion.type,
        )
      },

      rejectSuggestion: (signature) =>
        set((state) => ({
          rejectedSignatures: { ...state.rejectedSignatures, [signature]: Date.now() },
        })),

      clearRejectedSignatures: () => set({ rejectedSignatures: {} }),

      _createGameFromPlayerIds: (playerIds, type) => {
        const { players, courts, queueOrder, gamesById } = get()
        const selected = playerIds.map((id) => players.find((p) => p.id === id))
        // Last-line guard for every creation path (builder, recommendation): never
        // book anyone already queued, resting, missing, or listed twice.
        const reserved = reservedPlayerIds(queueOrder, gamesById)
        if (
          selected.some((p) => !p || p.status === '휴식중' || reserved.has(p.id)) ||
          new Set(playerIds).size !== playerIds.length
        )
          return false
        if (tooManyPros(playerIds, players)) {
          set({ toast: PRO_LIMIT_TOAST })
          return false
        }
        const game = buildGame(selected, type)

        // A player who is already mid-game or resting can still be pre-booked into a
        // future game, but that game can never start immediately — it must wait in the
        // queue until they're actually free, regardless of free courts. A game missing
        // players (fewer than 4 selected) can never take a court either — it just
        // holds open seats in the queue until someone fills them in later.
        const hasBusyMember = selected.some(isUnavailable)
        const freeCourt = isGameComplete(game) && !hasBusyMember ? findFreeCourt(courts) : null

        if (freeCourt) {
          game.status = 'active'
          game.startedAt = Date.now()
          game.courtId = freeCourt.id
          set((state) => ({
            gamesById: { ...state.gamesById, [game.id]: game },
            courts: state.courts.map((c) =>
              c.id === freeCourt.id
                ? { ...c, status: 'in-use', currentGameId: game.id, justFilledAt: null }
                : c,
            ),
            players: state.players.map((p) =>
              playerIds.includes(p.id) ? { ...p, status: '게임중' } : p,
            ),
          }))
          const playerNames = selected.map((p) => p.name)
          if (get().soundEnabled) playCourtAssignedAnnouncement(freeCourt.number, playerNames)
        } else {
          set((state) => {
            const gamesById = { ...state.gamesById, [game.id]: game }
            return {
              gamesById,
              queueOrder: sortQueueByReadiness([...state.queueOrder, game.id], gamesById, state.players),
            }
          })
        }
        return true
      },

      endGame: (courtId) => {
        const { courts, gamesById, players } = get()
        const court = courts.find((c) => c.id === courtId)
        if (!court?.currentGameId) return
        const game = gamesById[court.currentGameId]
        const playerIds = gamePlayerIds(game)
        const now = Date.now()

        // A game shorter than MIN_COUNTED_GAME_MS wasn't a real game (wrong court,
        // wrong players, ended by mistake) — free the court like 게임 취소 instead,
        // so it never reaches anyone's game count, type tally, pair history or the log.
        if (game.startedAt && now - game.startedAt < MIN_COUNTED_GAME_MS) {
          get().cancelGame(courtId)
          set({ toast: '5분 미만 게임은 횟수에 포함되지 않아요' })
          return
        }

        const updatedPlayers = players.map((p) => {
          if (!playerIds.includes(p.id)) return p
          const others = playerIds.filter((id) => id !== p.id)
          const pairHistory = { ...p.pairHistory }
          for (const otherId of others) pairHistory[otherId] = (pairHistory[otherId] ?? 0) + 1
          const gamesByType = { 혼복: 0, 남복: 0, 여복: 0, 즐겜: 0, ...p.gamesByType }
          gamesByType[game.type] = (gamesByType[game.type] ?? 0) + 1
          return {
            ...p,
            status: '대기중',
            totalGames: p.totalGames + 1,
            casualGames: p.casualGames + (game.classification === '즐겜' ? 1 : 0),
            intenseGames: p.intenseGames + (game.classification === '빡겜' ? 1 : 0),
            gamesByType,
            pairHistory,
            lastGameEndedAt: now,
          }
        })

        set((state) => ({
          players: updatedPlayers,
          gamesById: {
            ...state.gamesById,
            [game.id]: { ...game, status: 'completed', endedAt: now },
          },
          courts: state.courts.map((c) =>
            c.id === courtId ? { ...c, status: 'empty', currentGameId: null, justFilledAt: null } : c,
          ),
          queueOrder: sortQueueByReadiness(state.queueOrder, state.gamesById, updatedPlayers),
        }))

        get()._fillAllEmptyCourts()
      },

      // For a mistakenly-registered game: frees the court and the players without
      // counting it toward anyone's game count, classification tally, or pair history.
      cancelGame: (courtId) => {
        const { courts, gamesById } = get()
        const court = courts.find((c) => c.id === courtId)
        if (!court?.currentGameId) return
        const game = gamesById[court.currentGameId]
        const playerIds = gamePlayerIds(game)

        set((state) => {
          const { [game.id]: _removed, ...remainingGames } = state.gamesById
          const updatedPlayers = state.players.map((p) =>
            playerIds.includes(p.id) ? { ...p, status: '대기중' } : p,
          )
          return {
            players: updatedPlayers,
            gamesById: remainingGames,
            courts: state.courts.map((c) =>
              c.id === courtId ? { ...c, status: 'empty', currentGameId: null, justFilledAt: null } : c,
            ),
            queueOrder: sortQueueByReadiness(state.queueOrder, remainingGames, updatedPlayers),
          }
        })

        get()._fillAllEmptyCourts()
      },

      // For a game that was ended by mistake (e.g. 게임 종료 pressed on the wrong
      // court): removes a *completed* game from the log and rolls back everything
      // endGame added for it — game count, type/classification tallies and pair
      // history. Active games go through cancelGame on the court instead.
      deleteCompletedGame: (gameId) => {
        const { gamesById } = get()
        const game = gamesById[gameId]
        if (!game || game.status !== 'completed') return
        const playerIds = gamePlayerIds(game)
        const { [gameId]: _removed, ...remainingGames } = gamesById
        const remainingCompleted = Object.values(remainingGames).filter((g) => g.status === 'completed')

        set((state) => ({
          gamesById: remainingGames,
          players: state.players.map((p) => {
            if (!playerIds.includes(p.id)) return p
            const gamesByType = { 혼복: 0, 남복: 0, 여복: 0, 즐겜: 0, ...p.gamesByType }
            gamesByType[game.type] = Math.max(0, (gamesByType[game.type] ?? 0) - 1)
            const pairHistory = { ...p.pairHistory }
            for (const otherId of playerIds) {
              if (otherId === p.id || pairHistory[otherId] == null) continue
              pairHistory[otherId] -= 1
              if (pairHistory[otherId] <= 0) delete pairHistory[otherId]
            }
            const ends = remainingCompleted
              .filter((g) => gamePlayerIds(g).includes(p.id) && g.endedAt)
              .map((g) => g.endedAt)
            return {
              ...p,
              totalGames: Math.max(0, p.totalGames - 1),
              casualGames: Math.max(0, p.casualGames - (game.classification === '즐겜' ? 1 : 0)),
              intenseGames: Math.max(0, p.intenseGames - (game.classification === '빡겜' ? 1 : 0)),
              gamesByType,
              pairHistory,
              lastGameEndedAt: ends.length ? Math.max(...ends) : null,
            }
          }),
          toast: '게임 기록을 삭제했어요',
        }))
      },

      // Readiness can change without freeing the specific court an operator is
      // watching (e.g. ending game A frees a player pre-booked for a queue entry
      // that's actually destined for court B, which has been sitting empty) — so
      // any event that might unblock the queue re-checks every idle court, not just one.
      _fillAllEmptyCourts: () => {
        for (const court of get().courts) {
          if (court.status === 'empty') get()._tryFillCourt(court.id)
        }
      },

      _tryFillCourt: (courtId) => {
        const { queueOrder, gamesById, courts, players } = get()
        const court = courts.find((c) => c.id === courtId)
        if (!court || court.status !== 'empty' || queueOrder.length === 0) return

        const playerById = new Map(players.map((p) => [p.id, p]))
        // Skip queued games that still have an open seat (partial registration) or
        // include someone still mid-game or resting elsewhere (pre-booked ahead of
        // time) — promote the first entry that's actually complete and fully free.
        const readyId = queueOrder.find((gameId) => {
          const game = gamesById[gameId]
          return (
            isGameComplete(game) &&
            gamePlayerIds(game).every((pid) => !isUnavailable(playerById.get(pid)))
          )
        })
        if (!readyId) return

        const now = Date.now()
        const nextGame = gamesById[readyId]
        const nextPlayerIds = gamePlayerIds(nextGame)
        set((state) => ({
          queueOrder: state.queueOrder.filter((id) => id !== readyId),
          gamesById: {
            ...state.gamesById,
            [readyId]: { ...nextGame, status: 'active', startedAt: now, courtId },
          },
          courts: state.courts.map((c) =>
            c.id === courtId
              ? { ...c, status: 'in-use', currentGameId: readyId, justFilledAt: now }
              : c,
          ),
          players: state.players.map((p) =>
            nextPlayerIds.includes(p.id) ? { ...p, status: '게임중' } : p,
          ),
        }))
        const playerNames = nextPlayerIds.map((pid) => playerById.get(pid)?.name).filter(Boolean)
        if (get().soundEnabled) playCourtAssignedAnnouncement(court.number, playerNames)
      },

      // Drag a whole court game onto another court (e.g. the people headed for 2코트
      // walked onto 3코트 by mistake): onto an empty court it just moves; onto a
      // court with a game the two games trade courts. Players, timers and game
      // records are untouched — only which court each game sits on changes.
      moveCourtGame: (fromCourtId, toCourtId) => {
        const { courts, gamesById } = get()
        const from = courts.find((c) => c.id === fromCourtId)
        const to = courts.find((c) => c.id === toCourtId)
        if (!from || !to || from.id === to.id || from.status !== 'in-use' || to.status === 'disabled') return
        const movingId = from.currentGameId
        const otherId = to.status === 'in-use' ? to.currentGameId : null
        if (!gamesById[movingId]) return
        set((state) => ({
          courts: state.courts.map((c) => {
            if (c.id === to.id) return { ...c, status: 'in-use', currentGameId: movingId, justFilledAt: from.justFilledAt }
            if (c.id === from.id)
              return otherId
                ? { ...c, status: 'in-use', currentGameId: otherId, justFilledAt: to.justFilledAt }
                : { ...c, status: 'empty', currentGameId: null, justFilledAt: null }
            return c
          }),
          gamesById: {
            ...state.gamesById,
            [movingId]: { ...state.gamesById[movingId], courtId: to.id },
            ...(otherId ? { [otherId]: { ...state.gamesById[otherId], courtId: from.id } } : {}),
          },
          toast: otherId
            ? `${from.number}코트와 ${to.number}코트 게임을 바꿨어요`
            : `${from.number}코트 게임을 ${to.number}코트로 옮겼어요`,
        }))
        // The court it left may be empty now — let a waiting game take it.
        if (!otherId) get()._tryFillCourt(from.id)
      },

      setCourtDisabled: (courtId, disabled) => {
        const { courts } = get()
        const court = courts.find((c) => c.id === courtId)
        if (!court || court.status === 'in-use') return
        set((state) => ({
          courts: state.courts.map((c) =>
            c.id === courtId ? { ...c, status: disabled ? 'disabled' : 'empty' } : c,
          ),
        }))
        if (!disabled) get()._tryFillCourt(courtId)
      },

      reorderQueue: (newOrder) => set({ queueOrder: newOrder }),

      // A queued game was never assigned a court, so removing it just drops the entry —
      // nobody's status needs to change since "reserved" is derived from queue membership.
      removeFromQueue: (gameId) =>
        set((state) => {
          const { [gameId]: _removed, ...remainingGames } = state.gamesById
          return {
            gamesById: remainingGames,
            queueOrder: state.queueOrder.filter((id) => id !== gameId),
          }
        }),

      // Swaps two occupied slots — works across any combination of active court
      // games and queued games (a swap that pulls someone out of an active court
      // frees them back to 대기중; one that puts them into an active court starts
      // them playing; queue<->queue swaps never touch status, since "reserved" is
      // purely derived from queue membership).
      swapPlayers: (gameIdA, teamKeyA, indexA, gameIdB, teamKeyB, indexB) => {
        const { gamesById, players } = get()
        const gA = gamesById[gameIdA]
        const gB = gamesById[gameIdB]
        if (!gA || !gB) return

        // An empty seat can be a swap target (filling it in from elsewhere), but an
        // active on-court game can never be the one left with the resulting empty
        // seat — a game in progress always needs its 4 real players.
        const outgoingA = gA[teamKeyA][indexA]
        const outgoingB = gB[teamKeyB][indexB]
        if ((gA.status === 'active' && outgoingB === null) || (gB.status === 'active' && outgoingA === null)) {
          return
        }

        const byId = (id) => players.find((p) => p.id === id)

        function recomputeType(game) {
          if (!isGameComplete(game)) return { ...game, classification: null }
          const groupPlayers = gamePlayerIds(game).map(byId)
          const type = deriveGameType(groupPlayers)
          const { classification } = classifyAndScoreSkill(groupPlayers)
          return { ...game, type, classification }
        }

        // A player's raw status can be 게임중 for a totally unrelated reason (already
        // playing a DIFFERENT active court while merely reserved in gA/gB's queued
        // slot) — using that raw status as a proxy for "are they leaving an active
        // game" incorrectly resets them to 대기중 in that case, even though their
        // real court game is untouched. Whether status changes must depend on the
        // actual game they're leaving/entering, not their possibly-unrelated status.
        function resolveStatus(player, fromGameStatus, toGameStatus) {
          if (toGameStatus === 'active') return '게임중'
          if (fromGameStatus === 'active') return '대기중'
          return player.status
        }

        let updatedA
        let updatedB
        let playerAId
        let playerBId

        if (gameIdA === gameIdB) {
          const teamA = [...gA.teamA]
          const teamB = [...gA.teamB]
          const teams = { teamA, teamB }
          playerAId = teams[teamKeyA][indexA]
          playerBId = teams[teamKeyB][indexB]
          teams[teamKeyA][indexA] = playerBId
          teams[teamKeyB][indexB] = playerAId
          updatedA = recomputeType({ ...gA, teamA, teamB })
          updatedB = updatedA
        } else {
          const teamAArr = [...gA[teamKeyA]]
          const teamBArr = [...gB[teamKeyB]]
          playerAId = teamAArr[indexA]
          playerBId = teamBArr[indexB]
          teamAArr[indexA] = playerBId
          teamBArr[indexB] = playerAId
          updatedA = recomputeType({ ...gA, [teamKeyA]: teamAArr })
          updatedB = recomputeType({ ...gB, [teamKeyB]: teamBArr })
        }

        if (tooManyPros(gamePlayerIds(updatedA), players) || tooManyPros(gamePlayerIds(updatedB), players)) {
          set({ toast: PRO_LIMIT_TOAST })
          return
        }

        const toast =
          updatedA.type !== gA.type || updatedB.type !== gB.type
            ? '게임 종류가 즐겜으로 변경되었습니다'
            : null

        set((state) => ({
          gamesById: {
            ...state.gamesById,
            [updatedA.id]: updatedA,
            [updatedB.id]: updatedB,
          },
          players: state.players.map((p) => {
            if (p.id === playerAId) {
              return { ...p, status: resolveStatus(byId(playerAId), gA.status, updatedB.status) }
            }
            if (p.id === playerBId) {
              return { ...p, status: resolveStatus(byId(playerBId), gB.status, updatedA.status) }
            }
            return p
          }),
          toast,
        }))
        // A partial queued game may have just become complete — if a court is free,
        // it should start immediately instead of waiting for some other event.
        get()._fillAllEmptyCourts()
      },

      // Drags a roster card directly into an occupied or empty slot (court or queue),
      // replacing whoever was there (or filling in an open seat on a partial queued
      // game). Replacing someone already there needs the incoming player free right
      // now; filling an open seat is a pre-booking, so a busy (게임중) player is fine
      // there — but 휴식중 can't be queued at all, and neither can someone already
      // reserved elsewhere, so both are refused regardless of which case this is.
      swapInRosterPlayer: (gameId, teamKey, index, playerId) => {
        const { gamesById, players, queueOrder } = get()
        const game = gamesById[gameId]
        const incoming = players.find((p) => p.id === playerId)
        if (!game || !incoming) return
        if (reservedPlayerIds(queueOrder, gamesById).has(playerId)) return
        if (incoming.status === '휴식중') return

        const outgoingId = game[teamKey][index]
        if (outgoingId === playerId) return
        if (outgoingId !== null && isUnavailable(incoming)) return
        const teamArr = [...game[teamKey]]
        teamArr[index] = playerId

        const updatedTeamState = { ...game, [teamKey]: teamArr }
        if (tooManyPros(gamePlayerIds(updatedTeamState), players)) {
          set({ toast: PRO_LIMIT_TOAST })
          return
        }
        let type = game.type
        let classification = game.classification
        if (isGameComplete(updatedTeamState)) {
          const byId = (id) => (id === playerId ? incoming : players.find((p) => p.id === id))
          const groupPlayers = gamePlayerIds(updatedTeamState).map(byId)
          type = deriveGameType(groupPlayers)
          classification = classifyAndScoreSkill(groupPlayers).classification
        }
        const updatedGame = { ...updatedTeamState, type, classification }
        const toast = type !== game.type ? '게임 종류가 즐겜으로 변경되었습니다' : null

        set((state) => ({
          gamesById: { ...state.gamesById, [gameId]: updatedGame },
          players: state.players.map((p) => {
            if (p.id === playerId) return { ...p, status: game.status === 'active' ? '게임중' : p.status }
            // Only an active game's outgoing player is actually leaving a court. Swapping
            // someone out of a *queued* game must not touch their status — if they're
            // pre-booked while still playing on another court, resetting them to 대기중
            // would let them be put on a second court while still mid-game.
            if (p.id === outgoingId && game.status === 'active')
              return { ...p, status: p.status === '게임중' ? '대기중' : p.status }
            return p
          }),
          toast,
        }))
        // A partial queued game may have just become complete — if a court is free,
        // it should start immediately instead of waiting for some other event.
        get()._fillAllEmptyCourts()
      },

      resetSession: () =>
        set((state) => ({
          courts: makeCourts(state.session.courtCount),
          gamesById: {},
          queueOrder: [],
          builderSelection: [null, null, null, null],
          rejectedSignatures: {},
          targetPlayerIds: [],
          players: state.players.map((p) => ({
            ...p,
            status: '대기중',
            totalGames: 0,
            casualGames: 0,
            intenseGames: 0,
            gamesByType: { 혼복: 0, 남복: 0, 여복: 0, 즐겜: 0 },
            pairHistory: {},
            lastGameEndedAt: null,
          })),
          session: { ...state.session, startedAt: Date.now() },
        })),

      fullReset: () =>
        set({
          session: initialSession,
          players: [],
          courts: [],
          gamesById: {},
          queueOrder: [],
          filters: { genders: [], skills: [], hideInGame: true, sortByGameCount: false, sortBy: 'skill' },
          builderSelection: [null, null, null, null],
          builderType: '혼복',
          targetPlayerIds: [],
          rejectedSignatures: {},
          announcement: '',
        }),
    }),
    {
      name: PERSIST_KEY,
      partialize: (state) => ({
        session: state.session,
        players: state.players,
        courts: state.courts,
        gamesById: state.gamesById,
        queueOrder: state.queueOrder,
        // "이 선수와 모두 게임하도록" tracks progress across the whole session,
        // so it must survive a page reload, not just live in memory.
        targetPlayerIds: state.targetPlayerIds,
        targetModeEnabled: state.targetModeEnabled,
        theme: state.theme,
        soundEnabled: state.soundEnabled,
        announcement: state.announcement,
      }),
    },
  ),
)
