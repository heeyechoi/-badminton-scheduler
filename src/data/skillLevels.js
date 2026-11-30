export const SKILL_ORDER = ['선수', '자강', 'A', 'B', 'C', 'D', 'E', 'F', '비동호인']

export const SKILL_LABELS = {
  선수: '선수',
  // Shown as "S" everywhere; the stored value stays '자강' so existing player
  // data (and a live session) keeps working without a migration.
  자강: 'S',
  A: 'A',
  B: 'B',
  C: 'C',
  D: 'D',
  E: 'E (초심)',
  F: 'F (왕초심)',
  // Shown as "입문" everywhere — the internal skill value stays '비동호인'
  // (see NON_MEMBER_SKILL below) so existing stored player data, including a
  // live session's current participants, keeps working without a migration.
  비동호인: '입문',
}

// '즐겜' is a flexible fallback type the recommendation engine can produce for
// an uneven gender split (e.g. 1 man + 3 women); it is never manually selectable.
export const GAME_TYPES = ['혼복', '남복', '여복']

export function skillIndex(skill) {
  return SKILL_ORDER.indexOf(skill)
}

export const NON_MEMBER_SKILL = '비동호인'

// 비동호인 is only meaningful to the admin (who needs it to pair them with a
// member) — participant-facing screens (미리보기/참여자 화면) show nothing in
// its place rather than the label, so guests aren't singled out on the public board.
export function participantFacingSkill(skill, { short = false } = {}) {
  if (skill === NON_MEMBER_SKILL) return null
  // Phone seats are narrow — a 2-letter "선수" badge was cutting names off.
  if (short && skill === PRO_SKILL) return '선'
  return skillCode(skill)
}

// For the many admin-side spots that print a player's raw skill code directly
// (participant/queue/court/game-log cards) rather than through SKILL_LABELS —
// those intentionally keep every other skill's short code as-is (SKILL_LABELS
// would balloon E/F into "E (초심)" in a badge), so only 비동호인 gets swapped.
export function skillCode(skill) {
  return skill === NON_MEMBER_SKILL || skill === '자강' ? SKILL_LABELS[skill] : skill
}

// 선수: an invited (ex-)pro who joins to rally with members for fun — rated the
// same as 자강, but never more than one per game (a 선수 pair vs members is a
// waste for everyone). 자강 stays for strong members playing among themselves.
export const PRO_SKILL = '선수'
export const MAX_PROS_PER_GAME = 1

/** 선수 or 자강 — the exceptional tier (same color, same skill rating). */
export function isEliteSkill(skill) {
  return skill === '자강' || skill === PRO_SKILL
}

/** How many 선수 are in this player list. */
export function proCount(players) {
  return players.filter((p) => p?.skill === PRO_SKILL).length
}
