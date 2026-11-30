import { ref, set, remove, update } from 'firebase/database'
import { db, LIVE_STATE_PATH } from './firebase'
import { LOCAL_MODE, LOCAL_REQUESTS_KEY, LOCAL_REQUEST_LOG_KEY } from './localMode'
import { useAppStore } from '../store/useAppStore'

// Game requests live under liveState/gameRequests/{requesterId} — the only
// path the DB rules let clients write. Admin devices push the board with
// update() (not set()), listing only their own keys, so they never wipe this
// child. Keyed by requester: a new request from the same person replaces their
// previous one instead of piling up.
//
// Every request is also recorded in liveState/requestLog/{fromId_createdAt}
// (for the admin's 요청 로그): written when sent, then stamped with an outcome
// by whoever settles it — 수락 / 바꾸기 수락 by an admin, 성사 automatically, 취소 by the
// requester, 대체 when the requester sends a new one. Like gameRequests it's a
// child admins never push, so each entry is written exactly once per change by
// the device that made it — no last-write-wins clobbering between devices.
const requestRef = (fromId) => ref(db, `${LIVE_STATE_PATH}/gameRequests/${fromId}`)
const logKey = (req) => `${req.fromId}_${req.createdAt}`
const logRef = (key) => ref(db, `${LIVE_STATE_PATH}/requestLog/${key}`)

// Local test mode (lib/localMode.js): both live in localStorage instead, and
// reach the other tab (admin <-> display) through the storage event that
// main.jsx listens for. The store is updated directly for the same tab.
function readLocal(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? {}
  } catch {
    return {}
  }
}
export const readLocalRequests = () => readLocal(LOCAL_REQUESTS_KEY)
export const readLocalRequestLog = () => readLocal(LOCAL_REQUEST_LOG_KEY)

function writeLocal(key, stateKey, mutate) {
  const next = readLocal(key)
  mutate(next)
  localStorage.setItem(key, JSON.stringify(next))
  useAppStore.setState({ [stateKey]: next })
  return Promise.resolve()
}

const putRequest = (fromId, request) =>
  LOCAL_MODE
    ? writeLocal(LOCAL_REQUESTS_KEY, 'gameRequests', (all) => (request ? (all[fromId] = request) : delete all[fromId]))
    : request
      ? set(requestRef(fromId), request)
      : remove(requestRef(fromId))

const putLog = (entry) =>
  LOCAL_MODE
    ? writeLocal(LOCAL_REQUEST_LOG_KEY, 'requestLog', (all) => (all[entry.key] = entry))
    : set(logRef(entry.key), entry)

const logEntry = (req, outcome) => ({
  key: logKey(req),
  fromId: req.fromId,
  withIds: req.withIds ?? [],
  sessionStartedAt: req.sessionStartedAt,
  createdAt: req.createdAt,
  outcome,
  resolvedAt: outcome ? Date.now() : null,
})

/** Participant side: ask the operator for a game with these people. */
export async function sendGameRequest({ fromId, withIds, sessionStartedAt }) {
  const previous = useAppStore.getState().gameRequests?.[fromId]
  const request = { fromId, withIds, sessionStartedAt, createdAt: Date.now() }
  await putRequest(fromId, request)
  await putLog(logEntry(request, null))
  if (previous?.createdAt) await putLog(logEntry(previous, '대체')).catch(() => {})
}

// Requests this device is settling right now, so the auto-"성사" check (see
// useAutoSettleRequests) doesn't stamp over an explicit 수락 / 바꾸기 수락
// before the removal has round-tripped.
const settling = new Set()
export const isSettling = (req) => settling.has(logKey(req))

/**
 * Settles a request: removes it and stamps its log entry. outcome is one of
 * '수락' | '바꾸기 수락' (admin), '성사' (a game with all of them got made),
 * or '취소' (the requester).
 */
export async function resolveGameRequest(req, outcome) {
  settling.add(logKey(req))
  await putRequest(req.fromId, null)
  await putLog(logEntry(req, outcome)).catch((err) => console.error('request log write failed', err))
}

/**
 * Admin 보류: keep the request listed (marked held) instead of acting on it now.
 * It stays until accepted, withdrawn, or a game with all of them gets made.
 */
export function holdGameRequest(req) {
  const heldAt = Date.now()
  if (LOCAL_MODE)
    return writeLocal(LOCAL_REQUESTS_KEY, 'gameRequests', (all) => {
      if (all[req.fromId]?.createdAt === req.createdAt) all[req.fromId].heldAt = heldAt
    })
  return update(requestRef(req.fromId), { heldAt })
}

/** Requests that belong to the current session, oldest first. */
export function currentRequests(gameRequests, sessionStartedAt) {
  return Object.values(gameRequests ?? {})
    .filter((r) => r && r.fromId && r.sessionStartedAt === sessionStartedAt)
    .sort((a, b) => a.createdAt - b.createdAt)
}
