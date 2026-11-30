import { genderColorClass } from '../../lib/genderColor'
import { participantFacingSkill } from '../../data/skillLevels'
import { useIsMobile } from '../../hooks/useIsMobile'
import './DisplayQueueItem.css'

export function DisplayQueueItem({ order, game, playersById }) {
  const playerIds = [...game.teamA, ...game.teamB]
  const isMobile = useIsMobile(640)

  return (
    <div className="display-queue-item">
      <span className="display-queue-order">{order}</span>
      <div className="display-queue-body">
        <div className="display-queue-grid">
          {playerIds.map((id, i) => {
            const player = id ? playersById.get(id) : null
            if (!player) return null
            return (
              <span key={id ?? i} className={`display-queue-player ${genderColorClass(player)}`}>
                {player.name}{' '}
                {participantFacingSkill(player.skill) && (
                  <span className="display-queue-player-skill">{participantFacingSkill(player.skill, { short: isMobile })}</span>
                )}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}
