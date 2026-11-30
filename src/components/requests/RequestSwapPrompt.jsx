import { Button } from '../common/Button'
import { useAppStore } from '../../store/useAppStore'
import { holdGameRequest, resolveGameRequest } from '../../lib/gameRequests'
import { requestMemberIds } from './useGameRequests'
import './RequestItem.css'

/**
 * Shown right under a queued game when a game request includes someone already
 * booked in it: 바꾸기 수락 replaces that game with the requested combination
 * and sends it to the back of the queue; 보류 moves it to the 요청 list (held).
 */
export function RequestSwapPrompt({ req, gameId }) {
  const players = useAppStore((s) => s.players)
  const replaceQueuedGameWithRequest = useAppStore((s) => s.replaceQueuedGameWithRequest)
  const name = (id) => players.find((p) => p.id === id)?.name ?? '(삭제된 선수)'

  const accept = () => {
    if (!replaceQueuedGameWithRequest(gameId, requestMemberIds(req))) return
    resolveGameRequest(req, '바꾸기 수락')
    useAppStore.setState({ toast: '요청 조합으로 바꿔서 맨 뒤 대기에 넣었어요' })
  }

  return (
    <div className="request-swap">
      <p className="request-swap-text">
        🙋 <strong>{name(req.fromId)}</strong> 님 요청: {requestMemberIds(req).map(name).join(', ')}
        <br />위 게임을 요청 조합으로 변경하시겠습니까?
        <span className="request-swap-hint"> 변경한 게임은 맨 뒤 대기로 들어가요.</span>
      </p>
      <div className="request-item-actions">
        <Button variant="secondary" size="sm" onClick={() => holdGameRequest(req)}>
          보류
        </Button>
        <Button size="sm" onClick={accept}>
          바꾸기 수락
        </Button>
      </div>
    </div>
  )
}
