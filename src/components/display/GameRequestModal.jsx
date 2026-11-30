import { useMemo, useState } from 'react'
import { Modal } from '../common/Modal'
import { Button } from '../common/Button'
import { useAppStore } from '../../store/useAppStore'
import { genderColorClass } from '../../lib/genderColor'
import { sendGameRequest, resolveGameRequest } from '../../lib/gameRequests'
import './GameRequestModal.css'

const MY_ID_KEY = 'badminton-my-player-id'
const MAX_WITH = 3

// Per-device convenience only — remembers who "나" is on this phone.
function loadMyId() {
  try {
    return localStorage.getItem(MY_ID_KEY)
  } catch {
    return null
  }
}
function saveMyId(id) {
  try {
    localStorage.setItem(MY_ID_KEY, id)
  } catch {
    // Storage blocked — they'll just pick their name again next time.
  }
}

function PlayerPicker({ players, selectedIds, onToggle, disabledIds = new Set() }) {
  const [query, setQuery] = useState('')
  const shown = players.filter((p) => p.name.includes(query.trim()))
  return (
    <div className="gr-picker">
      <input
        className="text-input"
        placeholder="이름 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="gr-chip-list">
        {shown.length === 0 && <p className="gr-empty">검색 결과가 없어요.</p>}
        {shown.map((p) => (
          <button
            type="button"
            key={p.id}
            disabled={disabledIds.has(p.id)}
            className={`gr-chip ${genderColorClass(p)} ${selectedIds.includes(p.id) ? 'is-selected' : ''}`}
            onClick={() => onToggle(p.id)}
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  )
}

export function GameRequestModal({ onClose }) {
  const players = useAppStore((s) => s.players)
  const session = useAppStore((s) => s.session)
  const gameRequests = useAppStore((s) => s.gameRequests)
  const sorted = useMemo(() => [...players].sort((a, b) => a.name.localeCompare(b.name, 'ko')), [players])
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])

  const storedId = loadMyId()
  const [myId, setMyId] = useState(storedId && byId.has(storedId) ? storedId : null)
  const [withIds, setWithIds] = useState([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [sent, setSent] = useState(false)

  const me = myId ? byId.get(myId) : null
  const pending = me ? gameRequests?.[me.id] : null
  const pendingIsCurrent = pending && pending.sessionStartedAt === session.startedAt

  const pickMe = (id) => {
    setMyId(id)
    saveMyId(id)
    setWithIds((ids) => ids.filter((x) => x !== id))
  }

  const toggleWith = (id) =>
    setWithIds((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= MAX_WITH ? ids : [...ids, id],
    )

  const send = async () => {
    setSending(true)
    setError(null)
    try {
      await sendGameRequest({ fromId: me.id, withIds, sessionStartedAt: session.startedAt })
      setSent(true)
      setWithIds([])
    } catch {
      setError('요청을 보내지 못했어요. 잠시 후 다시 시도해주세요.')
    } finally {
      setSending(false)
    }
  }

  const withdraw = async () => {
    try {
      await resolveGameRequest(pending, '취소')
      setSent(false)
    } catch {
      setError('요청을 취소하지 못했어요.')
    }
  }

  return (
    <Modal title="게임 요청" onClose={onClose} width={480}>
      <div className="gr-body">
        {!me ? (
          <>
            <p className="gr-step">먼저 내 이름을 골라주세요</p>
            <PlayerPicker players={sorted} selectedIds={[]} onToggle={pickMe} />
          </>
        ) : (
          <>
            <div className="gr-me">
              <span>
                나: <strong>{me.name}</strong>
              </span>
              <button type="button" className="gr-link" onClick={() => setMyId(null)}>
                바꾸기
              </button>
            </div>

            {pendingIsCurrent && (
              <div className="gr-pending">
                <span>
                  보낸 요청:{' '}
                  {(pending.withIds ?? []).map((id) => byId.get(id)?.name).filter(Boolean).join(', ')}
                  {' '}— 관리자 확인 대기중
                </span>
                <button type="button" className="gr-link" onClick={withdraw}>
                  요청 취소
                </button>
              </div>
            )}
            {sent && !pendingIsCurrent && <p className="gr-done">요청이 처리됐어요.</p>}

            <p className="gr-step">
              누구랑 게임하고 싶어요? <span className="gr-hint">(최대 {MAX_WITH}명)</span>
            </p>
            <PlayerPicker
              players={sorted}
              selectedIds={withIds}
              onToggle={toggleWith}
              disabledIds={new Set([me.id])}
            />
            {pendingIsCurrent && <p className="gr-hint">새로 보내면 이전 요청은 바뀌어요.</p>}
            {error && <p className="gr-error">{error}</p>}
            <div className="gr-actions">
              <Button variant="secondary" onClick={onClose}>
                닫기
              </Button>
              <Button disabled={withIds.length === 0 || sending} onClick={send}>
                {sending ? '보내는 중…' : '요청 보내기'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
