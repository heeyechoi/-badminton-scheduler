import { useState } from 'react'
import { FilterBar } from './FilterBar'
import { ParticipantCard } from './ParticipantCard'
import { AddParticipantModal } from './AddParticipantModal'
import { ImportParticipantsModal } from './ImportParticipantsModal'
import { ManageParticipantsModal } from './ManageParticipantsModal'
import { Chip } from '../common/Chip'
import { Toggle } from '../common/Toggle'
import { HamburgerMenu } from '../common/HamburgerMenu'
import { useAppStore } from '../../store/useAppStore'
import { useIsMobile } from '../../hooks/useIsMobile'
import {
  filteredParticipants,
  reservedPlayerIds,
  activeGameByPlayer,
  queuedGameByPlayer,
} from '../../store/selectors'
import './ParticipantsPanel.css'

export function ParticipantsPanel() {
  const players = useAppStore((s) => s.players)
  const filters = useAppStore((s) => s.filters)
  const setFilters = useAppStore((s) => s.setFilters)
  const builderSelection = useAppStore((s) => s.builderSelection)
  const queueOrder = useAppStore((s) => s.queueOrder)
  const gamesById = useAppStore((s) => s.gamesById)
  const [showAddModal, setShowAddModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showManageModal, setShowManageModal] = useState(false)
  // Phone: the 게임중/휴식중 sections start folded to one line so the manual
  // builder stays on screen; PC/tablet always show them.
  const isMobile = useIsMobile(640)
  const [restOpen, setRestOpen] = useState(false)
  const [inGameOpen, setInGameOpen] = useState(false)

  const reservedIds = reservedPlayerIds(queueOrder, gamesById)
  const filtered = filteredParticipants(players, filters, reservedIds)
  // Players on court right now and resting players each get their own section
  // below the roster, so the main list is just who's free to be matched now.
  // (게임중 people can still be picked/dragged from their section to pre-book.)
  const visible = filtered.filter((p) => p.status !== '휴식중' && p.status !== '게임중')
  const inGame = filtered.filter((p) => p.status === '게임중')
  const resting = filtered.filter((p) => p.status === '휴식중')
  const liveGames = activeGameByPlayer(gamesById)
  const queuedGames = queuedGameByPlayer(queueOrder, gamesById)

  const selectGender = (gender) => {
    setFilters({ genders: gender === null ? [] : [gender] })
  }

  return (
    <section className="participants-panel">
      <div className="panel-header">
        <div className="panel-header-left">
          <h2 className="section-title">
            참가자{' '}
            <span
              className="info-icon"
              title="게임수는 완료한 게임 + 진행중인 게임 + 대기열에 예약된 게임을 모두 합한 횟수입니다."
            >
              ⓘ
            </span>
          </h2>
          <div className="filter-chip-group">
            <Chip active={filters.genders.length === 0} onClick={() => selectGender(null)}>
              전체
            </Chip>
            <Chip active={filters.genders.includes('남')} onClick={() => selectGender('남')}>
              남자
            </Chip>
            <Chip active={filters.genders.includes('여')} onClick={() => selectGender('여')}>
              여자
            </Chip>
          </div>
        </div>
        <div className="panel-header-sort-menu">
          <div className="filter-chip-group">
            <Chip active={filters.sortBy !== 'name'} onClick={() => setFilters({ sortBy: 'skill' })}>
              급수순
            </Chip>
            <Chip active={filters.sortBy === 'name'} onClick={() => setFilters({ sortBy: 'name' })}>
              이름순
            </Chip>
          </div>
          <HamburgerMenu
            items={[
              { label: '참가자 관리', onClick: () => setShowManageModal(true) },
              { label: '엑셀로 추가', onClick: () => setShowImportModal(true) },
              { label: '+ 참가자 추가', onClick: () => setShowAddModal(true) },
            ]}
          />
        </div>
      </div>

      <div className="panel-header-toggles">
        <Toggle
          label="매칭가능한 선수만"
          checked={filters.hideInGame}
          onChange={(v) => setFilters({ hideInGame: v })}
        />
        <Toggle
          label="게임 수 적은 순"
          checked={filters.sortByGameCount}
          onChange={(v) => setFilters({ sortByGameCount: v })}
        />
      </div>

      <FilterBar />

      <div className="participants-list">
        {visible.length === 0 && <p className="empty-hint">참가자가 없습니다.</p>}
        {visible.map((player) => (
          <ParticipantCard
            key={player.id}
            player={player}
            selected={builderSelection.includes(player.id)}
            reserved={reservedIds.has(player.id)}
            // 게임중이어도 아직 대기열에 예약 안 됐으면 새 대기열 게임에 넣을 수
            // 있으므로(즉시 시작만 안 될 뿐) 원래 색상 유지. 대기열 예약자만 흐리게.
            // 휴식중은 아래 별도 "휴식중" 칸으로 빠지므로 여기엔 없음.
            dimmed={filters.hideInGame && reservedIds.has(player.id)}
            liveGame={liveGames.get(player.id)}
            queuedGame={queuedGames.get(player.id)}
          />
        ))}
      </div>

      <div className="participants-side-sections">
        {inGame.length > 0 && (
          <SideSection
            kind="ingame"
            title={`게임중 ${inGame.length}명`}
            isMobile={isMobile}
            open={inGameOpen}
            onToggle={() => setInGameOpen((v) => !v)}
          >
            {inGame.map((player) => (
              <ParticipantCard
                key={player.id}
                player={player}
                selected={builderSelection.includes(player.id)}
                reserved={reservedIds.has(player.id)}
                dimmed={filters.hideInGame && reservedIds.has(player.id)}
                liveGame={liveGames.get(player.id)}
                queuedGame={queuedGames.get(player.id)}
              />
            ))}
          </SideSection>
        )}

        {resting.length > 0 && (
          <SideSection
            kind="rest"
            title={`휴식중 ${resting.length}명`}
            isMobile={isMobile}
            open={restOpen}
            onToggle={() => setRestOpen((v) => !v)}
          >
            {resting.map((player) => (
              <ParticipantCard
                key={player.id}
                player={player}
                selected={false}
                reserved={reservedIds.has(player.id)}
                dimmed={false}
                liveGame={liveGames.get(player.id)}
                queuedGame={queuedGames.get(player.id)}
              />
            ))}
          </SideSection>
        )}
      </div>

      {showAddModal && <AddParticipantModal onClose={() => setShowAddModal(false)} />}
      {showImportModal && <ImportParticipantsModal onClose={() => setShowImportModal(false)} />}
      {showManageModal && <ManageParticipantsModal onClose={() => setShowManageModal(false)} />}
    </section>
  )
}

// A section under the roster (게임중 / 휴식중). On a phone it starts folded to
// one line so the manual builder stays on screen; PC/tablet always show it.
function SideSection({ kind, title, isMobile, open, onToggle, children }) {
  return (
    <div className={`participants-rest-section participants-section-${kind} ${open ? 'is-open' : ''}`}>
      {isMobile ? (
        <button
          type="button"
          className="participants-rest-title participants-rest-toggle"
          aria-expanded={open}
          onClick={onToggle}
        >
          {title} <span aria-hidden="true">{open ? '▲' : '▼'}</span>
        </button>
      ) : (
        <h3 className="participants-rest-title">{title}</h3>
      )}
      {(!isMobile || open) && (
        <div className={`participants-list participants-side-list participants-${kind}-list`}>{children}</div>
      )}
    </div>
  )
}
