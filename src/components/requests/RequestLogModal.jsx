import { useMemo, useState } from 'react'
import { Modal } from '../common/Modal'
import { useAppStore } from '../../store/useAppStore'
import { formatClockTime } from '../../lib/time'
import './RequestLogModal.css'

const OUTCOMES = ['대기중', '보류', '수락', '바꾸기 수락', '성사', '거절', '취소', '대체']
const TONE = { 대기중: 'pending', 보류: 'pending', 수락: 'ok', '바꾸기 수락': 'ok', 성사: 'ok', 거절: 'no', 취소: 'muted', 대체: 'muted' }

/** Read-only record of this session's game requests and how each was settled. */
export function RequestLogModal({ onClose }) {
  const requestLog = useAppStore((s) => s.requestLog)
  const gameRequests = useAppStore((s) => s.gameRequests)
  const sessionStartedAt = useAppStore((s) => s.session.startedAt)
  const players = useAppStore((s) => s.players)
  const [filter, setFilter] = useState(null)
  const name = (id) => players.find((p) => p.id === id)?.name ?? '(삭제된 선수)'

  const entries = useMemo(
    () =>
      Object.values(requestLog ?? {})
        .filter((e) => e && e.sessionStartedAt === sessionStartedAt)
        .map((e) => {
          // No outcome yet: still open if it's the requester's current request.
          const live = gameRequests?.[e.fromId]
          const open = live?.createdAt === e.createdAt
          return { ...e, status: e.outcome ?? (open ? (live.heldAt ? '보류' : '대기중') : '처리됨') }
        })
        .sort((a, b) => b.createdAt - a.createdAt),
    [requestLog, gameRequests, sessionStartedAt],
  )
  const counts = entries.reduce((acc, e) => ((acc[e.status] = (acc[e.status] ?? 0) + 1), acc), {})
  const shown = filter ? entries.filter((e) => e.status === filter) : entries

  return (
    <Modal title="요청 로그" onClose={onClose} width={560}>
      <div className="reqlog-filters">
        <button type="button" className={`reqlog-filter ${!filter ? 'is-active' : ''}`} onClick={() => setFilter(null)}>
          전체 {entries.length}
        </button>
        {OUTCOMES.filter((o) => counts[o]).map((o) => (
          <button
            key={o}
            type="button"
            className={`reqlog-filter ${filter === o ? 'is-active' : ''}`}
            onClick={() => setFilter(filter === o ? null : o)}
          >
            {o} {counts[o]}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="reqlog-empty">이번 세션에 들어온 게임 요청이 없어요.</p>
      ) : (
        <ul className="reqlog-list">
          {shown.map((e) => (
            <li key={e.key} className="reqlog-row">
              <span className="reqlog-time">{formatClockTime(e.createdAt, { withSeconds: false })}</span>
              <span className="reqlog-text">
                <strong>{name(e.fromId)}</strong> → {(e.withIds ?? []).map(name).join(', ')}
              </span>
              <span className={`reqlog-outcome tone-${TONE[e.status] ?? 'muted'}`}>
                {e.status}
                {e.resolvedAt && e.outcome !== '대체' && (
                  <span className="reqlog-resolved"> {formatClockTime(e.resolvedAt, { withSeconds: false })}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
