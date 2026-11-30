import { useMemo, useState } from 'react'
import { Modal } from '../common/Modal'
import { Badge } from '../common/Badge'
import { useAppStore } from '../../store/useAppStore'
import { skillIndex, skillCode, PRO_SKILL } from '../../data/skillLevels'
import { genderColorClass } from '../../lib/genderColor'
import { formatClockTime } from '../../lib/time'
import { playersById, gameLog, reservedPlayerIds } from '../../store/selectors'
import { sessionStats, fewestGames, typeImbalance } from '../../lib/sessionInsights'
import { SkillGameCount } from '../common/SkillGameCount'
import './GameLogModal.css'
import { matchesName } from '../../lib/nameSearch'

export function GameLogModal({ onClose }) {
  const players = useAppStore((s) => s.players)
  const gamesById = useAppStore((s) => s.gamesById)
  const queueOrder = useAppStore((s) => s.queueOrder)
  const deleteCompletedGame = useAppStore((s) => s.deleteCompletedGame)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)

  const byId = useMemo(() => playersById(players), [players])

  const sorted = useMemo(
    () =>
      [...players].sort((a, b) => {
        const skillDiff = skillIndex(a.skill) - skillIndex(b.skill)
        return skillDiff !== 0 ? skillDiff : a.name.localeCompare(b.name, 'ko')
      }),
    [players],
  )

  const filtered = sorted.filter((p) => matchesName(p.name, query))
  const selected = selectedId ? byId.get(selectedId) : null

  const log = useMemo(
    () => gameLog(gamesById, byId, selected?.id),
    [selected, gamesById, byId],
  )

  const handleDelete = (game, gamePlayers) => {
    const names = gamePlayers.map((p) => p.name).join(', ')
    if (window.confirm(`이 게임 기록을 삭제할까요?\n${names}\n\n4명의 게임 수와 기록에서도 빠집니다.`)) {
      deleteCompletedGame(game.id)
    }
  }

  const sameGenderType = selected?.gender === '남' ? '남복' : '여복'
  const sameGenderLabel = selected?.gender === '남' ? '남' : '여'
  const typeCounts = useMemo(
    () =>
      log.reduce((acc, { game }) => {
        acc[game.type] = (acc[game.type] ?? 0) + 1
        return acc
      }, {}),
    [log],
  )

  return (
    <Modal title="게임 로그" onClose={onClose} width={720}>
      <div className="gamelog-layout">
        <div className="gamelog-side">
          <input
            className="text-input"
            placeholder="이름 검색"
            value={query}
            onChange={(e) => {
              const nextQuery = e.target.value
              setQuery(nextQuery)
              if (!nextQuery.trim()) setSelectedId(null)
            }}
            autoFocus
          />
          <div className="gamelog-player-list">
            <button
              type="button"
              className={`gamelog-player-row gamelog-all-row ${selectedId === null ? 'is-selected' : ''}`}
              onClick={() => setSelectedId(null)}
            >
              <span className="gamelog-player-name">전체보기</span>
            </button>
            {filtered.length === 0 && <p className="empty-hint">검색 결과가 없습니다.</p>}
            {filtered.map((p) => (
              <button
                type="button"
                key={p.id}
                className={`gamelog-player-row ${genderColorClass(p)} ${
                  selectedId === p.id ? 'is-selected' : ''
                }`}
                onClick={() => setSelectedId((current) => (current === p.id ? null : p.id))}
              >
                <span className="gamelog-player-name">{p.name}</span>
                <span className="gamelog-player-skill">{skillCode(p.skill)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="gamelog-main">
          <div className="gamelog-main-header">
            {selected ? (
              <>
                <span className="gamelog-main-name">{selected.name}</span>
                <span className="gamelog-main-skill">{skillCode(selected.skill)}</span>
                <span className="gamelog-main-count">
                  총 {log.length}게임 (혼{typeCounts.혼복 ?? 0}·{sameGenderLabel}
                  {typeCounts[sameGenderType] ?? 0})
                </span>
              </>
            ) : (
              <>
                <span className="gamelog-main-name">전체</span>
                <span className="gamelog-main-count">총 {log.length}게임</span>
              </>
            )}
          </div>
          <div className="gamelog-entries">
            {!selected && (
              <SessionDashboard
                players={players}
                gamesById={gamesById}
                reservedIds={reservedPlayerIds(queueOrder, gamesById)}
                onPick={setSelectedId}
              />
            )}
            {log.length === 0 && <p className="empty-hint">아직 게임 기록이 없습니다.</p>}
            {log.map(({ game, players: gamePlayers, timestamp }) => (
              <div key={game.id} className="gamelog-entry">
                <div className="gamelog-entry-top">
                  <Badge tone="neutral">{game.type}</Badge>
                  <Badge tone="neutral">{game.classification}</Badge>
                  {game.status === 'active' && <Badge tone="warning">진행중</Badge>}
                  <span className="gamelog-entry-time">
                    {formatClockTime(timestamp, { withSeconds: false })}
                  </span>
                  {game.status === 'completed' && (
                    <button
                      type="button"
                      className="gamelog-delete-btn"
                      onClick={() => handleDelete(game, gamePlayers)}
                    >
                      삭제
                    </button>
                  )}
                </div>
                <div className="gamelog-entry-grid">
                  {gamePlayers.map((p) => (
                    <span
                      key={p.id}
                      className={`gamelog-entry-player ${genderColorClass(p)} ${
                        p.id === selected?.id ? 'is-self' : ''
                      }`}
                    >
                      {p.name} <SkillGameCount skill={skillCode(p.skill)} totalGames={p.totalGames} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

// 전체보기: session totals + who's behind on games / off-balance on 혼복 vs
// 남복·여복 (top 3 each). Tapping a name opens that player's log.
function SessionDashboard({ players, gamesById, reservedIds, onPick }) {
  const stats = sessionStats(gamesById)
  // Resting people sit out by choice, and 선수 are invited guests who play as
  // they like — rank only regular members who are playing.
  const fewest = fewestGames(
    players.filter((p) => p.status !== '휴식중' && p.skill !== PRO_SKILL),
    reservedIds,
    3,
  )
  const imbalance = typeImbalance(players, 3)
  const tiles = [
    ['완료 게임', stats.total],
    ['혼복', stats.byType.혼복],
    ['남복', stats.byType.남복],
    ['여복', stats.byType.여복],
    ['빡겜', stats.byClass.빡겜],
    ['즐겜', stats.byClass.즐겜],
  ]
  return (
    <div className="gamelog-dash">
      <div className="gamelog-dash-tiles">
        {tiles.map(([label, value]) => (
          <div key={label} className="gamelog-dash-tile">
            <span className="gamelog-dash-value">{value}</span>
            <span className="gamelog-dash-label">{label}</span>
          </div>
        ))}
      </div>
      {stats.byType.즐겜 > 0 && <p className="gamelog-dash-note">기타(성별 혼합) {stats.byType.즐겜}게임 별도</p>}
      <div className="gamelog-dash-ranks">
        <div className="gamelog-dash-rank">
          <h4>게임 수 적은 사람</h4>
          <ol>
            {fewest.map(({ player, count }) => (
              <li key={player.id}>
                <button type="button" onClick={() => onPick(player.id)}>
                  {player.name}
                </button>
                <span className="gamelog-dash-skill">{skillCode(player.skill)}</span>
                <span>{count}게임</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="gamelog-dash-rank">
          <h4>혼복 / 남·여복 밸런스</h4>
          {imbalance.length === 0 ? (
            <p className="gamelog-dash-empty">2게임 이상 차이 나는 사람이 없어요</p>
          ) : (
            <ol>
              {imbalance.map(({ player, mix, own, ownLabel, need }) => (
                <li key={player.id}>
                  <button type="button" onClick={() => onPick(player.id)}>
                    {player.name}
                  </button>
                  <span className="gamelog-dash-skill">{skillCode(player.skill)}</span>
                  <span>
                    혼{mix}·{ownLabel}
                    {own} → {need} 필요
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
      <h4 className="gamelog-dash-loghead">전체 게임 기록</h4>
    </div>
  )
}
