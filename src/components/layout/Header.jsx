import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useNow } from '../../hooks/useElapsedTimer'
import { formatCountdownKorean, formatClockTime } from '../../lib/time'
import { SettingsModal } from './SettingsModal'
import { AnnouncementModal } from './AnnouncementModal'
import { GameLogModal } from '../gamelog/GameLogModal'
import { HelpModal } from './HelpModal'
import { RequestLogModal } from '../requests/RequestLogModal'
import { useGameRequests } from '../requests/useGameRequests'
import './Header.css'

export function Header() {
  const session = useAppStore((s) => s.session)
  const soundEnabled = useAppStore((s) => s.soundEnabled)
  const setSoundEnabled = useAppStore((s) => s.setSoundEnabled)
  const announcement = useAppStore((s) => s.announcement)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [gameLogOpen, setGameLogOpen] = useState(false)
  const [announcementOpen, setAnnouncementOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [requestLogOpen, setRequestLogOpen] = useState(false)
  const { listed: listedRequests, swappable: swapRequests } = useGameRequests()

  // Toasts while this admin screen is open (not for requests already waiting
  // when the page loaded): a new request — pointing to where it landed — and a
  // listed request whose players all freed up, so 수락 now works.
  const seenRequests = useRef(null)
  useEffect(() => {
    const key = (r) => `${r.fromId}:${r.createdAt}`
    const now = new Map([
      ...listedRequests.map(({ req, blockers }) => [key(req), blockers.length ? 'blocked' : 'ok']),
      ...swapRequests.map(({ req }) => [key(req), 'swap']),
    ])
    const prev = seenRequests.current
    if (prev) {
      const fresh = [...now].filter(([k]) => !prev.has(k))
      const unblocked = [...now].some(([k, v]) => v === 'ok' && prev.has(k) && prev.get(k) !== 'ok')
      if (fresh.some(([, v]) => v === 'swap'))
        useAppStore.setState({ toast: '새 게임 요청이 왔어요 (대기 목록의 해당 게임 아래)' })
      else if (fresh.length) useAppStore.setState({ toast: '새 게임 요청이 왔어요 (대기 아래 요청)' })
      else if (unblocked) useAppStore.setState({ toast: '이제 수락할 수 있는 요청이 있어요 (대기 아래 요청)' })
    }
    seenRequests.current = now
  }, [listedRequests, swapRequests])
  const [copiedKind, setCopiedKind] = useState(null) // 'admin' | 'viewer' | null
  const now = useNow()

  const getAdminUrl = () => {
    const url = new URL(window.location.href)
    url.search = ''
    url.searchParams.set('admin', '1')
    return url.toString()
  }

  const getDisplayUrl = () => {
    const url = new URL(window.location.href)
    url.searchParams.set('display', '1')
    return url.toString()
  }

  const openDisplayView = () => {
    window.open(getDisplayUrl(), '_blank')
  }

  const copyLink = async (kind) => {
    const url = kind === 'admin' ? getAdminUrl() : getDisplayUrl()
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('아래 링크를 복사하세요', url)
      return
    }
    setCopiedKind(kind)
    setTimeout(() => setCopiedKind((k) => (k === kind ? null : k)), 1500)
  }

  return (
    <header className="app-header">
      <div className="app-header-title">
        🏸 {session.name || '배드민턴 게임 스케줄러'}
        <button
          type="button"
          className="help-btn"
          onClick={() => setHelpOpen(true)}
          aria-label="사용방법"
          title="사용방법"
        >
          i
        </button>
      </div>
      <div className="app-header-right">
        <div className="session-timer">
          <div className="session-timer-item session-timer-current">
            <span className="session-timer-label">현재</span>
            <span className="session-timer-value">{formatClockTime(now)}</span>
          </div>
          <span className="session-timer-sep session-timer-current">·</span>
          <div className="session-timer-item">
            <span className="session-timer-label">종료</span>
            <span className="session-timer-value">
              {session.startedAt
                ? formatClockTime(session.startedAt + session.durationMinutes * 60 * 1000, {
                    withSeconds: false,
                  })
                : '--:--'}
            </span>
          </div>
          <span className="session-timer-sep">·</span>
          <div className="session-timer-item">
            <span className="session-timer-label">남은</span>
            <span className="session-timer-value session-timer-value-primary">
              {formatCountdownKorean(session.startedAt, session.durationMinutes, now)}
            </span>
            {session.startedAt && now < session.startedAt && (
              <span className="session-timer-note">시작 전</span>
            )}
          </div>
        </div>
        <button type="button" className="preview-btn" onClick={openDisplayView}>
          미리보기
        </button>
        <button type="button" className="preview-btn" onClick={() => copyLink('admin')}>
          {copiedKind === 'admin' ? '복사됨!' : '🔗 관리자 링크 복사'}
        </button>
        <button type="button" className="preview-btn" onClick={() => copyLink('viewer')}>
          {copiedKind === 'viewer' ? '복사됨!' : '🔗 참여자 링크 복사'}
        </button>
        <button type="button" className="preview-btn" onClick={() => setGameLogOpen(true)}>
          게임로그 보기
        </button>
        <button
          type="button"
          className="settings-btn"
          onClick={() => setRequestLogOpen(true)}
          aria-label="요청 로그"
          title="요청 로그"
        >
          📥
        </button>
        <button
          type="button"
          className={`settings-btn ${announcement ? 'has-announcement' : ''}`}
          onClick={() => setAnnouncementOpen(true)}
          aria-label="공지사항"
          title={announcement ? `공지사항: ${announcement}` : '공지사항'}
        >
          💬
        </button>
        <button
          type="button"
          className="settings-btn"
          onClick={() => setSoundEnabled(!soundEnabled)}
          aria-label={soundEnabled ? '소리 끄기' : '소리 켜기'}
          title={soundEnabled ? '소리 끄기' : '소리 켜기'}
        >
          {soundEnabled ? '🔊' : '🔇'}
        </button>
        <button
          type="button"
          className="settings-btn"
          onClick={() => setSettingsOpen(true)}
          aria-label="설정"
        >
          ⚙️
        </button>
      </div>
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {gameLogOpen && <GameLogModal onClose={() => setGameLogOpen(false)} />}
      {announcementOpen && <AnnouncementModal onClose={() => setAnnouncementOpen(false)} />}
      {helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}
      {requestLogOpen && <RequestLogModal onClose={() => setRequestLogOpen(false)} />}
    </header>
  )
}
