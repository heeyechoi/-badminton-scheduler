import { ref, set, remove } from 'firebase/database'
import { db, LIVE_STATE_PATH } from './firebase'

// Game requests live under liveState/gameRequests/{requesterId} — the only
// path the DB rules let clients write. Admin devices push the board with
// update() (not set()), listing only their own keys, so they never wipe this
// child. Keyed by requester: a new request from the same person replaces their
// previous one instead of piling up.
const requestRef = (fromId) => ref(db, `${LIVE_STATE_PATH}/gameRequests/${fromId}`)

/** Participant side: ask the operator for a game with these people. */
export function sendGameRequest({ fromId, withIds, sessionStartedAt }) {
  return set(requestRef(fromId), { fromId, withIds, sessionStartedAt, createdAt: Date.now() })
}

/** Removes a request (accepted, declined, or withdrawn by the requester). */
export function removeGameRequest(fromId) {
  return remove(requestRef(fromId))
}

/** Requests that belong to the current session, oldest first. */
export function currentRequests(gameRequests, sessionStartedAt) {
  return Object.values(gameRequests ?? {})
    .filter((r) => r && r.fromId && r.sessionStartedAt === sessionStartedAt)
    .sort((a, b) => a.createdAt - b.createdAt)
}
