import { useDraggable, useDroppable } from '@dnd-kit/core'
import { PlayerSlot } from './PlayerSlot'
import { courtDragId } from '../../lib/dragIds'
import { Badge } from '../common/Badge'
import { useNow } from '../../hooks/useElapsedTimer'
import { formatElapsed } from '../../lib/time'
import { useAppStore, MIN_COUNTED_GAME_MS } from '../../store/useAppStore'
import { replayCourtAnnouncement } from '../../lib/sound'
import './CourtCard.css'

const RECENTLY_FILLED_MS = 20000
const OVERTIME_MS = 10 * 60 * 1000

export function CourtCard({ court, game, playersById }) {
  const endGame = useAppStore((s) => s.endGame)
  const cancelGame = useAppStore((s) => s.cancelGame)
  const setCourtDisabled = useAppStore((s) => s.setCourtDisabled)
  const now = useNow()

  const isDisabled = court.status === 'disabled'
  const isActive = court.status === 'in-use' && game
  const isRecentlyFilled =
    isActive && court.justFilledAt && now - court.justFilledAt < RECENTLY_FILLED_MS
  const isOvertime = isActive && game.startedAt && now - game.startedAt > OVERTIME_MS

  // The whole card is one drag unit: grab a court with a game and drop it on
  // another court to move it there (empty) or trade courts (in use). Shown in
  // a DragOverlay (App.jsx) since the court row scrolls and would clip it.
  const dragId = courtDragId(court.id)
  const { setNodeRef: setDropRef, isOver, active } = useDroppable({ id: dragId, disabled: isDisabled })
  const { attributes, listeners, setNodeRef: setDragRef, isDragging } = useDraggable({
    id: dragId,
    disabled: !isActive,
  })
  const courtDragActive = String(active?.id ?? '').startsWith('court:')
  const isDropTarget = isOver && courtDragActive && !isDragging

  const handleCancel = () => {
    if (window.confirm('이 게임을 취소할까요? 게임 횟수에 포함되지 않습니다.')) {
      cancelGame(court.id)
    }
  }

  const handleEnd = () => {
    const tooShort = game.startedAt && Date.now() - game.startedAt < MIN_COUNTED_GAME_MS
    if (
      tooShort &&
      !window.confirm('5분이 안 된 게임이에요. 종료하면 게임 횟수와 로그에 포함되지 않습니다. 종료할까요?')
    )
      return
    endGame(court.id)
  }

  const handleAnnounce = () => {
    const names = [...game.teamA, ...game.teamB]
      .map((id) => playersById.get(id)?.name)
      .filter(Boolean)
    replayCourtAnnouncement(court.number, names)
  }

  const slots = game
    ? [
        { teamKey: 'teamA', index: 0, id: game.teamA[0] },
        { teamKey: 'teamA', index: 1, id: game.teamA[1] },
        { teamKey: 'teamB', index: 0, id: game.teamB[0] },
        { teamKey: 'teamB', index: 1, id: game.teamB[1] },
      ]
    : [
        { teamKey: 'teamA', index: 0, id: null },
        { teamKey: 'teamA', index: 1, id: null },
        { teamKey: 'teamB', index: 0, id: null },
        { teamKey: 'teamB', index: 1, id: null },
      ]

  return (
    <div
      ref={setDropRef}
      className={`court-card ${isDisabled ? 'court-card-disabled' : ''} ${
        isRecentlyFilled ? 'court-card-recent' : ''
      } ${isOvertime ? 'court-card-overtime' : ''} ${isDragging ? 'court-card-dragging' : ''} ${
        isDropTarget ? 'court-card-drop-target' : ''
      }`}
    >
      <div
        ref={setDragRef}
        {...(isActive ? listeners : {})}
        {...(isActive ? attributes : {})}
        className={`court-card-drag-area ${isActive ? 'is-draggable' : ''}`}
        title={isActive ? '끌어서 다른 코트로 옮기기' : undefined}
      >
      <div className="court-card-header">
        <div className="court-card-title-group">
          <span className="court-card-title">{court.number}코트</span>
          {isActive && (
            <button
              type="button"
              className="court-announce-btn"
              onClick={handleAnnounce}
              title="이 코트 선수 이름 읽어주기"
              aria-label={`${court.number}코트 선수 이름 읽어주기`}
            >
              🔊
            </button>
          )}
        </div>
        {isActive && (
          <div className="court-card-meta">
            {isRecentlyFilled && <Badge tone="lime">새 배정</Badge>}
            <Badge tone="neutral">{game.type}</Badge>
            <span className="court-card-elapsed">{formatElapsed(game.startedAt, now)}</span>
          </div>
        )}
      </div>

      <div className="court-card-grid">
        {slots.map((slot) => (
          <PlayerSlot key={`${slot.teamKey}-${slot.index}`} player={slot.id ? playersById.get(slot.id) : null} />
        ))}
      </div>
      </div>

      <div className="court-card-footer">
        {isActive ? (
          <>
            <button type="button" className="court-cancel-btn" onClick={handleCancel}>
              게임 취소
            </button>
            <button type="button" className="court-end-btn" onClick={handleEnd}>
              게임 종료
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`court-toggle-btn ${isDisabled ? 'is-disabled' : ''}`}
            onClick={() => setCourtDisabled(court.id, !isDisabled)}
          >
            {isDisabled ? '코트 재사용' : '코트 사용 중지'}
          </button>
        )}
      </div>
    </div>
  )
}
