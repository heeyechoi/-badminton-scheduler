import { ref, set, remove } from 'firebase/database'
import { db, LIVE_STATE_PATH } from './firebase'
import { LOCAL_MODE, LOCAL_REQUESTS_KEY } from './localMode'
import { useAppStore } from '../store/useAppStore'

// Game requests live under liveState/gameRequests/{requesterId} — the only
// path the DB rules let clients write. Admin devices push the board with
// update() (not set()), listing only their own keys, so they never wipe this
// child. Keyed by requester: a new request from the same person replaces their
// previous one instead of piling up.
const requestRef = (fromId) => ref(db, `${LIVE_STATE_PATH}/gameRequests/${fromId}`)

// Local test mode (lib/localMode.js): requests live in localStorage instead,
// and reach the other tab (admin <-> display) through the storage event that
// main.jsx listens for. The store is updated directly for the same tab.
export function readLocalRequests() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_REQUESTS_KEY)) ?? {}
  } catch {
    return {}
  }
}

function writeLocalRequests(mutate) {
  const next = readLocalRequests()
  mutate(next)
  localStorage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(next))
  useAppStore.setState({ gameRequests: next })
  return Promise.resolve()
}

/** Participant side: ask the operator for a game with these people. */
export function sendGameRequest({ fromId, withIds, sessionStartedAt }) {
  const request = { fromId, withIds, sessionStartedAt, createdAt: Date.now() }
  if (LOCAL_MODE) return writeLocalRequests((all) => (all[fromId] = request))
  return set(requestRef(fromId), request)
}

/** Removes a request (accepted, declined, or withdrawn by the requester). */
export function removeGameRequest(fromId) {
  if (LOCAL_MODE) return writeLocalRequests((all) => delete all[fromId])
  return remove(requestRef(fromId))
}

/** Requests that belong to the current session, oldest first. */
export function currentRequests(gameRequests, sessionStartedAt) {
  return Object.values(gameRequests ?? {})
    .filter((r) => r && r.fromId && r.sessionStartedAt === sessionStartedAt)
    .sort((a, b) => a.createdAt - b.createdAt)
}
