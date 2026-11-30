import { Fragment } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { QueueItemCard } from './QueueItemCard'
import { useAppStore } from '../../store/useAppStore'
import {
  queueGames,
  playersById as buildPlayersById,
  queueReadinessCounts,
} from '../../store/selectors'
import { RequestItem } from '../requests/RequestItem'
import { RequestSwapPrompt } from '../requests/RequestSwapPrompt'
import { requestMemberIds, useGameRequests } from '../requests/useGameRequests'
import { resolveGameRequest } from '../../lib/gameRequests'
import '../requests/RequestItem.css'
import './WaitingQueuePanel.css'

export function WaitingQueuePanel() {
  const queueOrder = useAppStore((s) => s.queueOrder)
  const gamesById = useAppStore((s) => s.gamesById)
  const players = useAppStore((s) => s.players)

  const games = queueGames(queueOrder, gamesById)
  const map = buildPlayersById(players)
  const { total, ready, reserved } = queueReadinessCounts(queueOrder, gamesById, players)
  // Incoming game requests: ones blocked only by a queued game are offered right
  // under that game (RequestSwapPrompt); all others — acceptable or not — are
  // listed in a separate 요청 section below the queue.
  const { listed, swappable } = useGameRequests()
  const loadBuilderFromRequest = useAppStore((s) => s.loadBuilderFromRequest)
  const acceptRequest = (req) => {
    if (loadBuilderFromRequest(requestMemberIds(req)).length) return
    resolveGameRequest(req, '수락')
    useAppStore.setState({ toast: '수동매칭에 넣었어요. 확인 후 등록해주세요' })
  }

  return (
    <section className="waiting-queue-panel">
      <div className="panel-header">
        <h2 className="section-title">대기</h2>
        <span className="queue-status-summary">
          <strong>현재 대기 {total}게임</strong> (준비완료 {ready}게임 | 예약 {reserved}게임)
        </span>
      </div>
      <SortableContext items={queueOrder} strategy={verticalListSortingStrategy}>
        <div className="queue-list">
          {games.length === 0 && <p className="empty-hint">대기 중인 게임이 없습니다.</p>}
          {games.map((game, i) => (
            <Fragment key={game.id}>
              <QueueItemCard order={i + 1} game={game} playersById={map} />
              {swappable
                .filter((s) => s.gameId === game.id)
                .map(({ req }) => (
                  <RequestSwapPrompt key={req.fromId} req={req} gameId={game.id} />
                ))}
            </Fragment>
          ))}
        </div>
      </SortableContext>
      <div className="queue-held">
        <h2 className="section-title queue-held-title">
          요청 {listed.length > 0 && <span className="queue-held-count">{listed.length}</span>}
        </h2>
        {listed.length === 0 ? (
          <p className="empty-hint">들어온 게임 요청이 없습니다.</p>
        ) : (
          <ul className="request-list">
            {listed.map(({ req, blockers }) => (
              <RequestItem key={req.fromId} req={req} blockers={blockers} onAccept={acceptRequest} />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
