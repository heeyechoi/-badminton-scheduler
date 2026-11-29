import { useState } from 'react'
import { CourtCard } from './CourtCard'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useAppStore } from '../../store/useAppStore'
import { playersById as buildPlayersById } from '../../store/selectors'
import './CourtBoard.css'

export function CourtBoard() {
  const courts = useAppStore((s) => s.courts)
  const gamesById = useAppStore((s) => s.gamesById)
  const players = useAppStore((s) => s.players)
  const toast = useAppStore((s) => s.toast)
  const clearToast = useAppStore((s) => s.clearToast)

  const isMobile = useIsMobile(640)
  const [collapsed, setCollapsed] = useState(false)

  const map = buildPlayersById(players)
  const inUse = courts.filter((c) => c.status === 'in-use').length
  const showCourts = !isMobile || !collapsed

  return (
    <section className={`court-board ${isMobile && collapsed ? 'is-collapsed' : ''}`}>
      {/* Phone only: the court row eats a big chunk of a short screen, so let the
          operator fold it away to get the roster + manual builder into view. */}
      {isMobile && (
        <button
          type="button"
          className="court-board-toggle"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
        >
          <span className="court-board-toggle-title">코트 현황</span>
          <span className="court-board-toggle-count">
            {inUse}/{courts.length} 사용중
          </span>
          <span className="court-board-toggle-chevron">{collapsed ? '▼' : '▲'}</span>
        </button>
      )}
      {showCourts && (
        <div className="court-board-row">
          {courts.map((court) => (
            <CourtCard
              key={court.id}
              court={court}
              game={court.currentGameId ? gamesById[court.currentGameId] : null}
              playersById={map}
            />
          ))}
        </div>
      )}
      {toast && (
        <div className="court-board-toast" onAnimationEnd={clearToast}>
          {toast}
        </div>
      )}
    </section>
  )
}
