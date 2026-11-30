import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { useNow } from '../../hooks/useElapsedTimer'
import { formatCountdownKorean, formatClockTime } from '../../lib/time'
import { SettingsModal } from './SettingsModal'
import { AnnouncementModal } from './AnnouncementModal'
import { GameLogModal } from '../gamelog/GameLogModal'
import { HelpModal } from './HelpModal'
import { RequestInboxModal } from './RequestInboxModal'
import { currentRequests } from '../../lib/gameRequests'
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
  const [inboxOpen, setInboxOpen] = useState(false)
  const gameRequests = useAppStore((s) => s.gameRequests)
  const requests = currentRequests(gameRequests, session.startedAt)

  // Toast when a request arrives while this admin screen is open (not for the
  // ones already waiting when the page loaded).
  const seenRequestKeys = useRef(null)
  useEffect(() => {
    const keys = requests.map((r) => `${r.fromId}:${r.createdAt}`)
    if (seenRequestKeys.current && keys.some((k) => !seenRequestKeys.current.has(k))) {
      useAppStore.setState({ toast: '새 게임 요청이 왔어요 (📥 요청함)' })
    }
    seenRequestKeys.current = new Set(keys)
  }, [requests])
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
          className="settings-btn inbox-btn"
          onClick={() => setInboxOpen(true)}
          aria-label={`게임 요청함${requests.length ? ` (${requests.length}건)` : ''}`}
          title="게임 요청함"
        >
          📥
          {requests.length > 0 && <span className="inbox-badge">{requests.length}</span>}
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
      {inboxOpen && <RequestInboxModal requests={requests} onClose={() => setInboxOpen(false)} />}
    </header>
  )
}
