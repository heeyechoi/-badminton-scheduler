// Name search with Korean 초성 support: "ㅇ" finds 이·임·윤… (by surname),
// "ㄱㅁㅈ" finds 김민지, and mixed input like "김ㅁ" works too. A typed 초성
// matches any syllable starting with that consonant; anything else must match
// exactly. A query containing a 초성 matches from the start of the name (so "ㅇ"
// means 이씨/임씨, not every name with an ㅇ somewhere); a plain query like "민"
// still matches anywhere in the name, as before.

const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const HANGUL_START = 0xac00
const HANGUL_END = 0xd7a3

function initialOf(ch) {
  const code = ch.charCodeAt(0)
  if (code < HANGUL_START || code > HANGUL_END) return null
  return CHOSEONG[Math.floor((code - HANGUL_START) / 588)]
}

const charMatches = (nameCh, queryCh) =>
  nameCh === queryCh || (CHOSEONG.includes(queryCh) && initialOf(nameCh) === queryCh)

/** True if `query` (trimmed, case-insensitive; empty = everything) matches `name`. */
export function matchesName(name, query) {
  const q = String(query ?? '').trim().toLowerCase().replace(/\s+/g, '')
  if (!q) return true
  const n = String(name ?? '').toLowerCase().replace(/\s+/g, '')
  if (q.length > n.length) return false
  const prefixOnly = [...q].some((ch) => CHOSEONG.includes(ch))
  const lastStart = prefixOnly ? 0 : n.length - q.length
  for (let start = 0; start <= lastStart; start++) {
    let ok = true
    for (let i = 0; i < q.length; i++) {
      if (!charMatches(n[start + i], q[i])) {
        ok = false
        break
      }
    }
    if (ok) return true
  }
  return false
}
