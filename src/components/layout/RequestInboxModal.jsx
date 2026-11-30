import { Modal } from '../common/Modal'
import { Button } from '../common/Button'
import { useAppStore } from '../../store/useAppStore'
import { formatClockTime } from '../../lib/time'
import { removeGameRequest } from '../../lib/gameRequests'
import './RequestInboxModal.css'

export function RequestInboxModal({ requests, onClose }) {
  const players = useAppStore((s) => s.players)
  const loadBuilderFromRequest = useAppStore((s) => s.loadBuilderFromRequest)
  const byId = new Map(players.map((p) => [p.id, p]))
  const name = (id) => byId.get(id)?.name ?? '(삭제된 선수)'

  const accept = (req) => {
    const excluded = loadBuilderFromRequest([req.fromId, ...(req.withIds ?? [])])
    removeGameRequest(req.fromId)
    useAppStore.setState({
      toast: excluded.length
        ? `수동매칭에 넣었어요 (휴식중·대기열 예약 제외: ${excluded.join(', ')})`
        : '수동매칭에 넣었어요. 확인 후 등록해주세요',
    })
    onClose()
  }

  return (
    <Modal title="게임 요청함" onClose={onClose} width={480}>
      {requests.length === 0 ? (
        <p className="inbox-empty">받은 요청이 없어요.</p>
      ) : (
        <ul className="inbox-list">
          {requests.map((req) => (
            <li key={req.fromId} className="inbox-item">
              <div className="inbox-text">
                <span className="inbox-time">{formatClockTime(req.createdAt, { withSeconds: false })}</span>
                <span>
                  <strong>{name(req.fromId)}</strong> 님이{' '}
                  <strong>{(req.withIds ?? []).map(name).join(', ')}</strong> 님과 게임하고 싶어해요
                </span>
              </div>
              <div className="inbox-actions">
                <Button variant="secondary" size="sm" onClick={() => removeGameRequest(req.fromId)}>
                  거절
                </Button>
                <Button size="sm" onClick={() => accept(req)}>
                  수락
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
