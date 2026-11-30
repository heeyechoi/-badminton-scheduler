import { useEffect, useState } from 'react'
import { DndContext, DragOverlay, PointerSensor, closestCenter, pointerWithin, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { Header } from './components/layout/Header'
import { Landing } from './components/layout/Landing'
import { SetupModal } from './components/layout/SetupModal'
import { CourtBoard } from './components/courts/CourtBoard'
import { ParticipantsPanel } from './components/participants/ParticipantsPanel'
import { ManualGameBuilder } from './components/builder/ManualGameBuilder'
import { RecommendationPanel } from './components/recommend/RecommendationPanel'
import { WaitingQueuePanel } from './components/queue/WaitingQueuePanel'
import { useAutoSettleRequests } from './components/requests/useGameRequests'
import { InsightBanner } from './components/insights/InsightBanner'
import { useAppStore } from './store/useAppStore'
import { useIsMobile } from './hooks/useIsMobile'
import { parseDragId } from './lib/dragIds'
import { lightenHex } from './lib/colorBlend'
import './App.css'

const MOBILE_TABS = [
  { id: 'participants', label: '수동매칭·참가자' },
  { id: 'recommend', label: '추천매칭' },
  { id: 'queue', label: '대기' },
]

export default function App() {
  const sessionStarted = useAppStore((s) => Boolean(s.session.startedAt))
  const hasAdminParam = new URLSearchParams(window.location.search).get('admin') === '1'
  const isMobile = useIsMobile(640)
  const [mobileTab, setMobileTab] = useState('participants')
  const gamesById = useAppStore((s) => s.gamesById)
  const queueOrder = useAppStore((s) => s.queueOrder)
  const swapPlayers = useAppStore((s) => s.swapPlayers)
  const swapInRosterPlayer = useAppStore((s) => s.swapInRosterPlayer)
  const reorderQueue = useAppStore((s) => s.reorderQueue)
  const setBuilderSlotPlayer = useAppStore((s) => s.setBuilderSlotPlayer)
  const swapBuilderSlots = useAppStore((s) => s.swapBuilderSlots)
  const theme = useAppStore((s) => s.theme)
  const courts = useAppStore((s) => s.courts)
  const players = useAppStore((s) => s.players)
  const moveCourtGame = useAppStore((s) => s.moveCourtGame)
  const [draggingCourtId, setDraggingCourtId] = useState(null)
  useAutoSettleRequests()

  // A small activation distance keeps plain clicks (participant selection, buttons)
  // from being swallowed as accidental zero-length drags.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  useEffect(() => {
    const root = document.documentElement.style
    if (theme.male) {
      root.setProperty('--color-male', theme.male)
      root.setProperty('--color-male-bg', lightenHex(theme.male, 0.85))
      root.setProperty('--color-male-bg-dim', lightenHex(theme.male, 0.92))
    } else {
      root.removeProperty('--color-male')
      root.removeProperty('--color-male-bg')
      root.removeProperty('--color-male-bg-dim')
    }
    if (theme.female) {
      root.setProperty('--color-female', theme.female)
      root.setProperty('--color-female-bg', lightenHex(theme.female, 0.85))
      root.setProperty('--color-female-bg-dim', lightenHex(theme.female, 0.92))
    } else {
      root.removeProperty('--color-female')
      root.removeProperty('--color-female-bg')
      root.removeProperty('--color-female-bg-dim')
    }
  }, [theme])

  if (!sessionStarted) {
    return hasAdminParam ? <SetupModal /> : <Landing />
  }

  // A dragged court only lands on a court card the pointer is actually over —
  // released anywhere else (queue, roster…) it just snaps back, never swapping
  // with whichever court happens to be "closest".
  const collisionDetection = (args) => {
    if (!String(args.active.id).startsWith('court:')) return closestCenter(args)
    const droppableContainers = args.droppableContainers.filter((c) => String(c.id).startsWith('court:'))
    return pointerWithin({ ...args, droppableContainers })
  }

  const handleDragStart = ({ active }) => {
    const from = parseDragId(active.id)
    setDraggingCourtId(from.kind === 'court' ? from.courtId : null)
  }

  const draggingCourt = courts.find((c) => c.id === draggingCourtId)
  const draggingNames = draggingCourt
    ? (() => {
        const g = gamesById[draggingCourt.currentGameId]
        return g ? [...g.teamA, ...g.teamB].map((id) => players.find((p) => p.id === id)?.name).filter(Boolean) : []
      })()
    : []

  const handleDragEnd = (event) => {
    setDraggingCourtId(null)
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = parseDragId(active.id)
    const to = parseDragId(over.id)

    if (from.kind === 'court' && to.kind === 'court') {
      moveCourtGame(from.courtId, to.courtId)
      return
    }

    if (from.kind === 'queue-item' && to.kind === 'queue-item') {
      const oldIndex = queueOrder.indexOf(from.gameId)
      const newIndex = queueOrder.indexOf(to.gameId)
      if (oldIndex === -1 || newIndex === -1) return
      reorderQueue(arrayMove(queueOrder, oldIndex, newIndex))
      return
    }

    if (from.kind === 'roster' && to.kind === 'slot') {
      if (!gamesById[to.gameId]) return
      swapInRosterPlayer(to.gameId, to.teamKey, to.index, from.playerId)
      return
    }

    if (from.kind === 'slot' && to.kind === 'slot') {
      if (!gamesById[from.gameId] || !gamesById[to.gameId]) return
      swapPlayers(from.gameId, from.teamKey, from.index, to.gameId, to.teamKey, to.index)
      return
    }

    if (from.kind === 'roster' && to.kind === 'builder-slot') {
      setBuilderSlotPlayer(to.index, from.playerId)
      return
    }

    if (from.kind === 'builder-slot' && to.kind === 'builder-slot') {
      swapBuilderSlots(from.index, to.index)
    }
  }

  return (
    <div className="app-shell">
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setDraggingCourtId(null)}
      >
        <Header />
        <InsightBanner />
        <CourtBoard />
        {isMobile ? (
          <div className="app-mobile-tabs">
            <div className="mobile-tab-bar" role="tablist">
              {MOBILE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={mobileTab === tab.id}
                  className={`mobile-tab-btn ${mobileTab === tab.id ? 'is-active' : ''}`}
                  onClick={() => setMobileTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="app-mobile-tab-panel">
              {mobileTab === 'participants' && (
                <>
                  <ParticipantsPanel />
                  <ManualGameBuilder />
                </>
              )}
              {mobileTab === 'recommend' && <RecommendationPanel />}
              {mobileTab === 'queue' && <WaitingQueuePanel />}
            </div>
          </div>
        ) : (
          <div className="app-main-grid">
            <ParticipantsPanel />
            <RecommendationPanel />
            <div className="app-queue-column">
              <ManualGameBuilder />
              <WaitingQueuePanel />
            </div>
          </div>
        )}
        <DragOverlay dropAnimation={null}>
          {draggingCourt ? (
            <div className="court-drag-overlay">
              {draggingCourt.number}코트<span>{draggingNames.join(' · ')}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  )
}
