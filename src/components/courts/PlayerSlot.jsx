import { genderColorClass } from '../../lib/genderColor'
import { skillCode } from '../../data/skillLevels'
import { SkillGameCount } from '../common/SkillGameCount'
import './PlayerSlot.css'

// Court seats are fixed: a player on court can't be dragged out (or swapped in)
// one at a time — the whole court card is what moves (see CourtCard), so a
// stray drag mid-game can't split up a foursome that's already playing.
export function PlayerSlot({ player }) {
  if (!player) return <div className="player-slot player-slot-empty">빈 슬롯</div>

  return (
    <div className="player-slot">
      <div className={`player-slot-card ${genderColorClass(player)}`}>
        <span className="player-slot-name">{player.name}</span>
        <span className="player-slot-skill">
          <SkillGameCount skill={skillCode(player.skill)} totalGames={player.totalGames} />
        </span>
      </div>
    </div>
  )
}
