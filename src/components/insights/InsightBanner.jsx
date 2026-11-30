import { useAppStore } from '../../store/useAppStore'
import { useNow } from '../../hooks/useElapsedTimer'
import { reservedPlayerIds } from '../../store/selectors'
import { skillCode } from '../../data/skillLevels'
import {
  currentInsightSlot,
  neededGames,
  INSIGHT_FIRST_MS,
  INSIGHT_EVERY_MS,
} from '../../lib/sessionInsights'
import './InsightBanner.css'

function elapsedLabel(slot) {
  const min = (INSIGHT_FIRST_MS + slot * INSIGHT_EVERY_MS) / 60000
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${h}시간${m ? ` ${m}분` : ''}`
}

/**
 * Admin reminder: from 1 hour into the session, every 30 minutes, suggests
 * which games seem needed (who's behind on games, who needs 혼복/남복/여복).
 * It stays up until 확인 is pressed — the acknowledged slot is stored on the
 * session, so it syncs across admin devices and a reload doesn't bring it
 * back. The names are computed live, so they stay current while it's open.
 */
export function InsightBanner() {
  const session = useAppStore((s) => s.session)
  const players = useAppStore((s) => s.players)
  const queueOrder = useAppStore((s) => s.queueOrder)
  const gamesById = useAppStore((s) => s.gamesById)
  const updateSessionSettings = useAppStore((s) => s.updateSessionSettings)
  const now = useNow(15000)

  const slot = currentInsightSlot(session, now)
  // Tied to startedAt so a reset / changed start time starts the reminders over.
  const ack = session.insightAck?.startedAt === session.startedAt ? session.insightAck.slot : -1
  if (slot < 0 || slot <= ack) return null
  const { fewest, needs } = neededGames(players, reservedPlayerIds(queueOrder, gamesById))
  if (fewest.length === 0 && needs.length === 0) return null

  const byNeed = needs.reduce((acc, x) => ((acc[x.need] ??= []).push(x), acc), {})

  return (
    <div className="insight-banner" role="status">
      <div className="insight-banner-head">
        <span className="insight-banner-title">
          🔔 운동 {elapsedLabel(slot)} 경과 — 이런 게임이 필요해 보여요
        </span>
        <button
          type="button"
          className="insight-banner-ok"
          onClick={() => updateSessionSettings({ insightAck: { startedAt: session.startedAt, slot } })}
        >
          확인
        </button>
      </div>
      <ul className="insight-banner-list">
        {fewest.length > 0 && (
          <li>
            <strong>게임 수가 적어요</strong>{' '}
            {fewest
              .map(({ player, count }) => `${player.name} ${skillCode(player.skill)}(${count}게임)`)
              .join(' · ')}
          </li>
        )}
        {['혼복', '남복', '여복'].map(
          (need) =>
            byNeed[need] && (
              <li key={need}>
                <strong>{need}이 필요해요</strong>{' '}
                {byNeed[need]
                  .map(
                    ({ player, mix, own, ownLabel }) =>
                      `${player.name} ${skillCode(player.skill)}(혼${mix}·${ownLabel}${own})`,
                  )
                  .join(' · ')}
              </li>
            ),
        )}
      </ul>
    </div>
  )
}
