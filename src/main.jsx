import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ref, onValue, update } from 'firebase/database'
import './styles/tokens.css'
import './styles/base.css'
import './styles/forms.css'
import App from './App.jsx'
import { DisplayView } from './components/display/DisplayView.jsx'
import { useAppStore } from './store/useAppStore.js'
import { db, LIVE_STATE_PATH } from './lib/firebase.js'
import { playCourtAssignedAnnouncement, unlockAudioOnFirstInteraction } from './lib/sound.js'
import { LOCAL_MODE, PERSIST_KEY, LOCAL_REQUESTS_KEY, LOCAL_REQUEST_LOG_KEY } from './lib/localMode.js'
import { readLocalRequests, readLocalRequestLog } from './lib/gameRequests.js'

// The display view runs in its own browser tab/window (e.g. dragged to a second
// monitor), so it needs to pick up state changes made from the admin tab instead
// of only loading them once at open time. This only reaches other tabs on the
// SAME device/browser — Firebase (below) is what reaches other people's devices.
window.addEventListener('storage', (event) => {
  if (event.key === PERSIST_KEY) useAppStore.persist.rehydrate()
})

const isDisplay = new URLSearchParams(window.location.search).get('display') === '1'
// Creating a ref opens the Firebase connection, so local test mode never makes one.
const liveStateRef = LOCAL_MODE ? null : ref(db, LIVE_STATE_PATH)

// Realtime Database omits empty arrays from snapshot.val(). Zustand's setState
// shallow-merges partial objects, so explicitly restore the empty queue instead
// of leaving a viewer's previous queueOrder in memory.
const applyLiveState = (data) =>
  useAppStore.setState({
    ...data,
    queueOrder: data.queueOrder ?? [],
    // Same omission problem: once the last request is removed the key vanishes
    // from the snapshot, so reset it explicitly or a stale request would linger.
    gameRequests: data.gameRequests ?? {},
    requestLog: data.requestLog ?? {},
  })

// Local test mode (dev server + ?local=1, see lib/localMode.js): no Firebase at
// all. The first open — or ?reset=1 — loads the club's 2026-11-29 (Sunday)
// session from dev-fixtures/ (gitignored: real member names), with every
// timestamp shifted so that snapshot's moment becomes "now": active games keep
// their elapsed time and the session clock is still running.
async function seedLocalFixture() {
  const params = new URLSearchParams(window.location.search)
  const wantsReset = params.has('reset')
  if (!wantsReset && useAppStore.getState().players.length > 0) return
  try {
    const { default: fixture } = await import('../dev-fixtures/sunday-2026-11-29.json')
    const delta = Date.now() - fixture.capturedAt
    const lo = fixture.capturedAt - 24 * 60 * 60 * 1000
    const hi = fixture.capturedAt + 60 * 60 * 1000
    const shift = (v) => {
      if (typeof v === 'number') return v >= lo && v <= hi ? v + delta : v
      if (Array.isArray(v)) return v.map(shift)
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shift(x)]))
      return v
    }
    localStorage.removeItem(LOCAL_REQUESTS_KEY)
    localStorage.removeItem(LOCAL_REQUEST_LOG_KEY)
    applyLiveState(shift(fixture.state))
  } catch (err) {
    console.error('[local mode] could not load dev-fixtures/sunday-2026-11-29.json', err)
  }
  // Drop ?reset so a reload — or the display link copied from this URL —
  // doesn't wipe the test session again.
  if (wantsReset) {
    params.delete('reset')
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`)
  }
}

if (import.meta.env.DEV && LOCAL_MODE) {
  document.title = `[로컬 테스트] ${document.title}`
  if (!isDisplay) seedLocalFixture()
  useAppStore.setState({ gameRequests: readLocalRequests(), requestLog: readLocalRequestLog() })
  window.addEventListener('storage', (event) => {
    if (event.key === LOCAL_REQUESTS_KEY) useAppStore.setState({ gameRequests: readLocalRequests() })
    if (event.key === LOCAL_REQUEST_LOG_KEY) useAppStore.setState({ requestLog: readLocalRequestLog() })
  })
} else if (isDisplay) {
  // Viewers only mirror whatever the admin last pushed, regardless of device —
  // their one write is a game request under liveState/gameRequests (see
  // lib/gameRequests.js), never the board itself.
  onValue(
    liveStateRef,
    (snapshot) => {
      const data = snapshot.val()
      if (data) applyLiveState(data)
    },
    (err) => console.error('Firebase live-state read failed:', err),
  )
} else {
  // Admin tabs sync bidirectionally through the same liveState path, so the
  // same admin link can be opened from multiple devices at once and they all
  // converge on the same board (last write still wins on true simultaneous
  // edits — there's no merge/lock, just push-and-pull through one path).
  // update(), not set(): only these keys are replaced, so participant-written
  // children of liveState (gameRequests) survive every admin push.
  const pushState = (state) =>
    update(liveStateRef, {
      session: state.session,
      players: state.players,
      courts: state.courts,
      gamesById: state.gamesById,
      queueOrder: state.queueOrder,
      announcement: state.announcement,
    }).catch((err) => console.error('Firebase live-state push failed:', err))

  // Guards against echoing a just-received remote update straight back to
  // Firebase, which would otherwise ping-pong between the two writes.
  let applyingRemote = false
  let pushTimer = null
  let hasReceivedSnapshot = false

  // Court-assignment sound for changes made on ANOTHER admin device (e.g. 게임 종료
  // pressed on a phone auto-fills a court — the laptop on the speaker should
  // announce it too). The device that made the change already played it locally
  // inside the store action; by the time its own write echoes back here its local
  // state already holds that game, so it isn't announced twice. Every game id
  // this device has ever seen on a court is remembered, so a last-write-wins
  // flip-flop between devices can't re-announce the same game.
  const seenCourtGameIds = new Set()
  const rememberCourtGames = (courts) => {
    for (const c of courts ?? []) if (c?.currentGameId) seenCourtGameIds.add(c.currentGameId)
  }
  rememberCourtGames(useAppStore.getState().courts)
  unlockAudioOnFirstInteraction()

  const announceRemoteAssignments = (data) => {
    const { soundEnabled } = useAppStore.getState()
    const players = data.players ?? []
    for (const court of data.courts ?? []) {
      const gameId = court?.currentGameId
      if (!gameId || court.status !== 'in-use' || seenCourtGameIds.has(gameId)) continue
      seenCourtGameIds.add(gameId)
      const game = data.gamesById?.[gameId]
      if (!soundEnabled || !game) continue
      const names = [...(game.teamA ?? []), ...(game.teamB ?? [])]
        .map((pid) => players.find((p) => p.id === pid)?.name)
        .filter(Boolean)
      playCourtAssignedAnnouncement(court.number, names)
    }
  }

  useAppStore.subscribe((state) => {
    if (applyingRemote) return
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => pushState(state), 400)
  })

  onValue(
    liveStateRef,
    (snapshot) => {
      const data = snapshot.val()
      if (data) {
        // First snapshot after opening the page: games already on court were
        // assigned before we got here — just remember them, don't announce.
        rememberCourtGames(useAppStore.getState().courts)
        if (hasReceivedSnapshot) announceRemoteAssignments(data)
        else rememberCourtGames(data.courts)
        applyingRemote = true
        applyLiveState(data)
        applyingRemote = false
      } else if (!hasReceivedSnapshot) {
        // Nobody has a session running yet — seed Firebase from whatever this
        // admin's localStorage last had (same reasoning as the old unconditional
        // push: the store's persist middleware hydrates synchronously during
        // module init, before this subscription even registers, so without this
        // a viewer opening before any edit would see nothing).
        pushState(useAppStore.getState())
      }
      hasReceivedSnapshot = true
    },
    (err) => console.error('Firebase live-state read failed:', err),
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>{isDisplay ? <DisplayView /> : <App />}</StrictMode>,
)
