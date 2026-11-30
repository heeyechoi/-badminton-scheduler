import { Button } from '../common/Button'
import { useAppStore } from '../../store/useAppStore'
import { formatClockTime } from '../../lib/time'
import { holdGameRequest } from '../../lib/gameRequests'
import './RequestItem.css'

/**
 * One incoming game request in the 대기 panel's 요청 section. 수락 is disabled
 * (with the reason shown) while anyone in it is blocked. 보류 keeps it listed
 * (marked, moved to the bottom) — there's no reject: it goes away when accepted,
 * withdrawn by the requester, or a game with all of them gets made.
 */
export function RequestItem({ req, blockers = [], onAccept }) {
  const players = useAppStore((s) => s.players)
  const name = (id) => players.find((p) => p.id === id)?.name ?? '(삭제된 선수)'

  return (
    <li className={`request-item ${req.heldAt ? 'is-held' : ''}`}>
      <div className="request-item-text">
        <span className="request-item-time">
          {formatClockTime(req.createdAt, { withSeconds: false })}
          {req.heldAt && <span className="request-item-held">보류</span>}
        </span>
        <span>
          <strong>{name(req.fromId)}</strong> 님이 <strong>{(req.withIds ?? []).map(name).join(', ')}</strong> 님과
          게임하고 싶어해요
        </span>
      </div>
      {blockers.length > 0 && (
        <p className="request-item-blocked">
          {blockers.map((b) => `${b.name}(${b.reason})`).join(', ')} — 모두 가능해지면 수락할 수 있어요
        </p>
      )}
      <div className="request-item-actions">
        {!req.heldAt && (
          <Button variant="secondary" size="sm" onClick={() => holdGameRequest(req)}>
            보류
          </Button>
        )}
        <Button size="sm" onClick={() => onAccept(req)} disabled={blockers.length > 0}>
          수락
        </Button>
      </div>
    </li>
  )
}
