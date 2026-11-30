# 배드민턴 게임 스케줄러 — 진행 상황

React + Vite + Zustand 기반 배드민턴 클럽 코트/게임 스케줄러. 원래는 서버 없이 브라우저 localStorage에만 저장하는 구조였고(운영자 한 명이 한 기기에서 조작), 지금은 Firebase Realtime Database 연동으로 다른 사람들이 자기 기기에서 실시간으로 "미리보기"를 볼 수 있고, 관리자 화면도 같은 경로로 양방향 동기화되어 같은 관리자 링크를 여러 기기에서 동시에 열어 조작할 수 있다.

**배포 주소**: https://heeyechoi.github.io/-badminton-scheduler/ (GitHub Pages, `main` 브랜치 push 시 GitHub Actions로 자동 빌드·배포)

## 아키텍처 요약

- **상태 관리**: `src/store/useAppStore.js` (Zustand + `persist` 미들웨어, localStorage 키 `badminton-scheduler`), 파생 값은 `src/store/selectors.js`
- **매칭/급수 로직**: `src/lib/matching.js`(추천 후보 생성·스코어링), `src/lib/skill.js`(급수 궁합/밸런스), `src/lib/fairness.js`(공정성·타입 밸런스 등 보조 스코어), `src/lib/gameType.js`, `src/lib/courtAssignment.js`
- **드래그앤드롭**: `@dnd-kit`, `App.jsx` 최상단 단일 `DndContext` + `src/lib/dragIds.js`의 커스텀 id 스킴(`slot:gameId:teamKey:index`, `builder:index`, `roster:playerId`, 대기열은 정렬용 id)
- **선수 상태**: `'대기중' | '게임중' | '휴식중'` 세 가지뿐. "예약(대기열에 들어감)"은 별도 상태가 아니라 `reservedPlayerIds(queueOrder, gamesById)`로 매번 파생 계산됨 — 이 설계 원칙을 어기면(즉, 예약 여부를 status로 표현하려고 하면) 버그가 생기기 쉬움(아래 "최근 수정한 버그" 참고)
- **URL 쿼리로 구분되는 세 가지 진입점**: `?display=1`(참여자, 읽기 전용), `?admin=1`(관리자, 세션이 없으면 곧장 `SetupModal`), 둘 다 없는 순수 base URL(랜딩 — 세션이 없으면 `Landing.jsx`의 운동 생성/참여 선택 화면). **단, 세션이 이미 시작된 상태(`session.startedAt` 존재)라면 URL에 `admin` 파라미터가 있든 없든 무조건 바로 관리자 보드로 들어감** — 매일 쓰는 북마크(파라미터 없는 순수 주소)가 계속 그대로 동작하게 하기 위함. 즉 `admin=1`은 "세션이 아직 없을 때 랜딩을 건너뛰고 바로 새 세션을 만들겠다"는 의도만 표시하는 파라미터.
- **표시 화면(미리보기/참여자)**: `?display=1`로 분기되는 읽기 전용 화면(`src/components/display/*`). `onValue` 구독으로 Firebase Realtime Database(`liveState` 경로)를 실시간 반영만 함(쓰기 없음) — **다른 사람의 폰/PC에서도 참여자 링크로 그대로 보임**.
- **관리자/참여자 링크 분리 복사**: 헤더의 "🔗 관리자 링크 복사"는 `?admin=1`을, "🔗 참여자 링크 복사"는 `?display=1`을 붙인 URL을 클립보드에 복사함(`Header.jsx`의 `getAdminUrl`/`getDisplayUrl`) — 운영자는 관리자 링크를 공동 운영자에게, 참여자 링크를 참가자들에게 나눠서 공유하는 용도. 클립보드 API 실패 시 `window.prompt` 폴백. **처음엔 관리자 링크를 그냥 쿼리 없는 base URL로 만들었다가, 그러면 랜딩 페이지 주소와 구분이 안 된다는 지적을 받고 `?admin=1`을 붙이는 걸로 수정함** — 링크 자체의 정체성(이게 랜딩인지 관리자 입장용인지)이 URL에 드러나야 한다는 게 핵심.
- **입장 화면(랜딩)**: 세션이 없고 `admin` 파라미터도 없을 때 `App.jsx`가 `Landing.jsx`(운동 생성 / 운동 참여 두 버튼)를 보여줌. "운동 생성"은 로컬 상태가 아니라 **실제로 현재 URL에 `?admin=1`을 붙여 이동**함(`Landing.jsx`의 `handleCreate`) — 그래야 이 상태에서 새로고침해도 랜딩으로 안 돌아가고, 이 URL 자체가 "관리자 링크 복사"가 만드는 것과 동일한 모양이 됨. "운동 참여"는 텍스트 입력에 관리자/참여자 링크를 붙여넣게 한 뒤 `window.location.href`로 그 URL에 실제 이동시킴. 이미 진행 중인 세션이 Firebase에 있으면 로드 직후 `onValue`로 받아와서 `sessionStarted`가 곧 true가 되므로 랜딩은 아주 잠깐 보이고 자동으로 넘어감(=공유 관리자 링크로 들어온 공동 운영자는 랜딩에서 막히지 않음).
- **관리자 화면(다중 기기 동시 조작)**: 관리자(`?display=1` 없는 주소)도 이제 `liveState`를 양방향으로 씀 — 상태가 바뀔 때마다(디바운스 400ms) push하고, 동시에 `onValue`로 구독해서 다른 기기에서 온 변경도 반영함(`src/main.jsx`). 그래서 **같은 관리자 링크를 여러 기기에서 열어도 같은 게임판을 보며 조작**할 수 있음. 원격에서 받은 상태를 적용하는 동안(`applyingRemote` 플래그) 그 변경을 다시 Firebase로 되쏘지 않도록 막아서 무한 핑퐁을 방지함 — 이 플래그 없이 구현하면 반드시 재발하는 버그이니 이 패턴을 건드릴 땐 주의. 다만 **진짜 동시(같은 400ms 창 안) 편집에 대한 병합/락은 없음 — 마지막에 push한 쪽이 이김**(last-write-wins). Firebase에 아직 아무 데이터가 없을 때만(`hasReceivedSnapshot`이 false일 때) 이 기기의 localStorage 상태로 시딩(seed)함 — 그 외엔 기존 라이브 상태가 이 기기의 로컬 캐시를 덮어씀. 같은 브라우저 다른 탭용 `storage` 이벤트 기반 로컬 동기화는 그대로 유지(`src/main.jsx`) — 지금은 Firebase가 이미 다 커버하므로 사실상 중복이지만 제거하지는 않음.
- **반응형**: 900px 이하는 관리자 화면 전체가 1단 스택 레이아웃(코트 자동 가로 스크롤)으로, 640px 이하(모바일)는 참가자·수동매칭·대기가 하단 탭 3개로 전환(`src/hooks/useIsMobile.js`, `App.jsx`의 `isMobile` 분기). 미리보기 화면도 900px 이하에서 동일하게 스택. **관리자 모바일(≤640px)**: 코트 현황은 "코트 현황 n/m 사용중 ▲/▼" 버튼으로 접고 펼칠 수 있음(`CourtBoard.jsx`, 로컬 state라 Firebase 동기화 안 됨, 기본 펼침). 참가자 목록은 2줄 고정 + 가로 스크롤(`grid-auto-flow: column`, 위→아래 다음 열 순서)로 바꿔서, 코트를 접으면 390×844 화면 안에 수동매칭 4슬롯까지 다 보임.
- **배포**: `vite.config.js`의 `base: '/-badminton-scheduler/'` (GitHub Pages 프로젝트 사이트 경로), `.github/workflows/deploy.yml` (push → build → Pages 배포)

## 구현된 주요 기능

### 참가자 관리
- 개별 추가 / 엑셀 일괄 추가(`ImportParticipantsModal`) / 명단 관리·수정·삭제
- 동명+동급수 참가자 추가 시 확인 다이얼로그(차단은 아님)
- **정렬 기준을 급수순/이름순 중에 고를 수 있음**(`filters.sortBy: 'skill' | 'name'`, 기본값 `'skill'`): "급수순"은 기존 급수→이름(가나다) 정렬, "이름순"은 급수 무시하고 순수 가나다순 — `selectors.js`의 `baseSortComparator`가 이 둘을 만들고, `filteredParticipants`는 그 위에 기존 "매칭가능한 선수 그룹이 위로" 재정렬과 "게임 수 적은 순" 재정렬을 그대로 얹음(둘 다 stable sort라서 동점일 때 급수순/이름순 선택이 타이브레이커로 자연히 살아남음). **"게임 수 적은 순"이 꺼져 있으면 게임 수는 정렬에 전혀 관여하지 않음**(총 게임 수가 제각각인 참가자들로 직접 확인함) — 다만 "매칭가능한 선수 그룹이 위로" 오는 기존 규칙(게임 수가 아니라 현재 게임중/예약 여부 기준)은 급수순/이름순 여부와 무관하게 그대로 살아있음. 급수순/이름순 칩 + 참가자 관리 햄버거 메뉴(`panel-header-sort-menu`)는 `panel-header`의 직계 자식으로 두고 `margin-left:auto`를 줘서 **"참가자" 타이틀과 항상 같은 줄, 우측 정렬**로 고정함. "매칭가능한 선수만"/"게임 수 적은 순" 토글(`panel-header-toggles`)은 아예 별도의 다음 줄로 뺐음 — 처음엔 토글까지 `panel-header` 한 줄 안에 다 넣었다가, 좁아지면 정렬/메뉴 그룹까지 통째로 타이틀 줄 밖으로 밀려나는 문제가 있어서 토글을 분리함. 성별 필터(전체/남자/여자), 급수 칩 필터, "매칭가능한 선수만"(구 "게임중인 사람 가리기"), "게임 수 적은 순"
- **"매칭가능한 선수만" 켜면 휴식중이거나 대기열에 이미 예약된(`reservedIds`) 선수를 흐리게(dim) 처리** — 게임중이어도 아직 대기열에 예약 안 됐다면 새 대기열 게임에 넣을 수 있으므로(즉시 시작은 안 되고 대기열로 감) 원래 색상 유지. 휴식중은 대기열에도 넣을 수 없는 상태라 예약자와 함께 흐리게 처리. DOM에서 제거하지 않고 dim만 하는 원칙은 유지(레이아웃 점프 방지)
- **휴식중인 선수는 어디서도 새 게임/대기열에 넣을 수 없음** (게임중은 여전히 사전예약 가능, 이 부분은 변경 없음) — 막힌 지점 5곳: `ParticipantCard.selectable`(수동매칭 카드 클릭/드래그), `UnplayedWithTargetList`의 칩 `selectable`("이 선수와 모두 게임하도록" 미매칭 목록), `QueueItemCard`의 빈 슬롯 `<select>` 옵션 필터, `matching.js`의 `eligiblePool`(추천매칭 후보군), `useAppStore.swapInRosterPlayer`(드래그/드롭다운으로 실제 슬롯에 넣는 스토어 액션 — UI 필터를 우회해도 막히도록 별도 가드). `isUnavailable()`(게임중 또는 휴식중)은 여전히 "이미 슬롯에 들어간 게임이 즉시 시작 가능한지"만 판단하는 용도로 남아있고 선택 가능 여부의 게이트가 아님
- **게임 수 표시/정렬은 항상 `effectiveGameCount()`(완료+진행중+예약 합산) 하나만 써야 함** — 예전엔 정렬이 원본 `totalGames`(완료분만)를 써서 "7게임 표시된 선수가 6게임 표시된 선수보다 먼저 뜨는" 버그가 있었음(수정 완료)
- 참가자 카드: 게임 수, 성별/급수 타입별(혼복·남복·여복) 누적 횟수, 혼복 대비 동성복식 횟수 차이가 2 이상이면 주황 강조. 모바일(≤640px)에서만 게임 수가 이름·급수 옆으로 이동, PC/태블릿은 기존 위치(하단) 유지. 이름이 길어서(외국인 이름 등) 2줄로 줄바꿈되는 카드는 `.participant-card-main`을 `align-items: flex-start`로, 급수 배지엔 `white-space: nowrap` + `flex-shrink: 0`을 줘서 배지가 이름 첫 줄에 맞춰 한 줄로만 뜨게 함(예전엔 `align-items: center`라 배지가 2줄 이름의 세로 중앙으로 밀리고, 배지 자체 텍스트까지 줄바꿈되던 문제가 있었음)
- **타입별(혼복·남복·여복) 카운트도 총 게임수와 동일하게 완료+진행중+대기열예약을 모두 합산** — `ParticipantCard`의 `byType`이 `player.gamesByType`(완료분)에서 시작해 `liveGame`(진행중, +1)과 `queuedGame`(대기열 예약, +1)을 각각 더함. 한 선수가 진행중 게임과 대기열 예약 게임을 동시에 갖고 있으면 둘 다 반영됨(예: 남복 진행중 + 혼복 대기 → 혼1·남1). `queuedGame`은 `queuedGameByPlayer(queueOrder, gamesById)`(`selectors.js`)로 조회
- 헤더 2줄 구성: 1줄 "참가자ⓘ | 전체·남자·여자 ......... 급수순·이름순 | 햄버거메뉴(☰: 참가자관리/엑셀추가/참가자추가)", 2줄 "매칭가능한선수만·게임수적은순 토글"(위 정렬 항목 참고)
- 필터 줄에 "총 n명(남자n명/여자n명)" 표시, "총 n명" 부분만 검정색 강조

### 코트 / 대기열
- 코트별 진행 시간, 자동 종료 감지 없음(수동 "게임 종료"/"게임 취소"), 게임 취소는 통계에 미반영
- 빈 코트 자동 채움: 게임 종료·취소·휴식 해제·코트 재사용 시 `_fillAllEmptyCourts()`가 모든 빈 코트를 재검사(코트 하나만 보는 게 아님)
- **부분 등록(2~3명) 지원**: 4명을 다 못 채워도 대기열에 올릴 수 있고("n/4명 모집중" 배지), 빈 슬롯은 대기열에서 드래그 또는 드롭다운으로 채울 수 있음. 4명이 다 채워지면 즉시 빈 코트 자동 배정
- 대기열 빈 슬롯 드롭다운: 게임중인 선수는 선택 가능(사전예약), 휴식중이거나 이미 다른 대기열 게임에 예약된 선수는 제외
- 수동매칭(빌더) 4슬롯: 참가자 카드를 특정 슬롯으로 드래그해서 채우거나 슬롯끼리 드래그로 위치 교환 가능(드롭다운은 없음 — 대기열 전용 기능으로 한정)
- 코트/대기열/수동매칭/추천매칭 4곳 모두 카드 그리드에 위/아래 팀 구분 실선(좌우가 한 팀) + 여백
- "대기" 타이틀 옆에 **현재 대기 n게임 (준비완료 n게임 | 예약 n게임)** 표시 — `queueReadinessCounts()`가 `_tryFillCourt`와 동일한 기준(4명 다 채워졌고 전원 게임 가능)으로 계산

### 추천 매칭 스코어링 (`src/lib/matching.js`, `src/lib/fairness.js`, `src/lib/skill.js`)
가중합 스코어: `repeat(0.3) + fairness(0.2) + skill(0.2) + typeBalance(0.15) + ratio(0.15)`, 그 위에 아래 배율(penalty/boost)이 곱해짐. **repeat(같은 사람과 반복 매칭 피하기)이 최우선순위** — 예전엔 skill이 0.35로 제일 컸는데, "운동 진행 시 가장 중요한 건 같은 사람과 여러 번 게임하지 않는 것"이라는 요청으로 repeat을 0.3으로 올려 1순위로, skill은 0.2로 내림(그래도 완전히 무시되진 않음 — 자강이 하위 급수들뿐인 조합에 낀 것 같은 명백한 실력 미스매치는 여전히 걸러짐).
- **남은 시간 반영 fairness 가중치**: `sessionRemainingRatio(startedAt, durationMinutes, now)`가 세션 종료까지 남은 비율(1=시작 전/시간 넉넉, 0=거의 끝남)을 계산해서, 그 값이 작아질수록(=시간이 얼마 안 남을수록) `scoreCandidate`의 fairness 가중치를 최대 1.6배까지 부스트함(`FAIRNESS_TIME_BOOST_MAX = 0.6`). 세션 초반엔 시간이 많아 자연스럽게 게임 수가 맞춰지지만, 막판엔 아직 적게 뛴 사람을 강하게 우선시해야 "다들 골고루" 목표를 놓치지 않음. `RecommendationPanel`이 `session.startedAt`/`durationMinutes`를 그대로 넘기고, `Date.now()` 같은 순수하지 않은 호출은 컴포넌트가 아니라 `matching.js` 안에서만 함(리액트 렌더 중 비순수 호출 린트 경고 피하려고).
- **비동호인 페어링 제약**: 비동호인끼리는 한 팀이 될 수 없음(둘이서는 게임 진행이 안 되는 손님 급수라서) — 그룹에 비동호인이 3명 이상이면 짝을 나눌 방법이 없으므로 `generateSuggestions`가 아예 후보에서 제외(`MAX_NON_MEMBERS_PER_GAME = 2`)하고, 정확히 2명이면 `balancedTeamSplit`(skill.js)이 파티션 후보 중 "두 비동호인이 각각 다른 팀"인 것만 골라서 최선의 밸런스를 찾음 — 그 결과 추천 카드엔 항상 "동호인1+비동호인1 vs 동호인1+비동호인1" 형태로만 뜸. `buildGame`(courtAssignment.js)도 같은 `balancedTeamSplit`을 쓰므로 수동매칭으로 4명(비동호인 2명 포함)을 직접 골라도 팀 배정 시 자동으로 갈라짐(단, 수동매칭 자체는 3명 이상 선택을 막지는 않음 — 이건 추천 엔진에만 건 하드 필터).
- **수동매칭도 동일하게 반영됨(확인 완료)**: 추천을 수락해서 만든 게임이든 수동매칭(빌더)에서 "등록"한 게임이든 전부 `_createGameFromPlayerIds` → `buildGame`을 거쳐 같은 모양의 게임 객체가 되고, 게임이 끝나면(`endGame`) `pairHistory`/`gamesByType`/`totalGames`/`casualGames`/`intenseGames`가 게임 출처와 무관하게 동일한 코드 경로로 갱신됨. 그래서 추천 매칭의 repeat/fairness/typeBalance/ratio 스코어링은 수동매칭 결과까지 자동으로 반영하고, "게임로그 보기"(GameLogModal)도 이 값들을 그대로 실시간으로 읽으므로 별도 동기화가 필요 없음.
- **급수 목록**: `src/data/skillLevels.js`의 `SKILL_ORDER = ['자강','A','B','C','D','E','F','비동호인']`(강한 순). `비동호인`은 F보다 더 아래의 최하위 급수로 추가됨 — `src/lib/skill.js`의 `SKILL_POSITION`에 `F:7` 다음 `비동호인:8`로 이어붙여서 초심 밴드(`BAND_SPLIT`, idx≥5) 안에서 기존 E/F와 동일한 규칙(여성 +1 보정, 즐겜 extremity 페널티 등)을 그대로 적용받게 함 — 새 급수를 추가할 땐 이 두 파일(순서 배열 + 포지션 숫자)만 건드리면 됨, 나머지 화면(참가자 추가/필터/엑셀 등)은 전부 `SKILL_ORDER`를 순회하므로 자동 반영됨
- **비동호인은 관리자 화면에만 보임**: `src/data/skillLevels.js`의 `participantFacingSkill(skill)`이 비동호인일 때 `null`을 반환 — 미리보기/참여자 화면(`DisplayCourtCard`, `DisplayQueueItem`)은 이 함수를 거쳐서 급수 라벨 자체를 안 보여줌(게임 수만 표시), 카드 색상도 그 두 파일엔 `is-nonmember` CSS 규칙을 아예 안 넣어서 일반 성별 색상 그대로 보임. 관리자 쪽 컴포넌트(참가자 카드/코트/대기열/수동매칭/추천매칭/게임로그)는 급수를 그대로 넘기므로 배지가 정상 표시됨(단, 화면에 찍히는 텍스트는 아래 "비동호인 표시 텍스트" 항목대로 "입문"으로 바뀌어 있음 — 참여자 화면에선 그마저도 안 보임).
- **비동호인 카드 색상**: 고정 팔레트(자강처럼)가 아니라 **현재 설정된 남/여 색상에서 한 톤 어둡게** — `tokens.css`의 `--color-male-nonmember`/`--color-female-nonmember`(+`-bg` 변형)가 `color-mix(in srgb, var(--color-male) 65%, #334155)` 식으로 어두운 슬레이트색과 섞어서 계산함(설정에서 남/여 색상을 커스텀해도 항상 그 색 기준으로 유지됨). **주의: `hsl(from var(--color-male) h calc(s*0.55) calc(l-15%))` 같은 relative-color 문법으로 먼저 시도했다가 실패함** — 이 브라우저 환경에서 `h`/`s` 채널에 대한 `calc()`는 되는데 `l`(lightness) 채널에 `calc()`를 쓰면 계산값이 invalid 처리되어 배경이 통째로 투명해짐(커스텀 프로퍼티가 invalid하면 해당 값을 쓰는 선언 자체가 초기값으로 폴백됨) — 그래서 `color-mix()`만으로 재구현함. 처음엔 `color-mix(..., black)`(순수 검정과 혼합)로 했다가 "너무 어둡고 탁하다"는 피드백을 받아 어두운 슬레이트(`#334155`, 채도가 낮은 색)와 섞는 방식으로 바꿈 — 명도만 낮추는 것과 채도까지 같이 낮추는 것의 체감 차이가 커서, 색 어둡게 처리가 필요할 때는 검정이 아니라 저채도 중간톤과 섞는 걸 기본으로 고려할 것. `genderColorClass()`가 비동호인이면 `is-nonmember` 클래스를 붙이고, 자강과 동일한 패턴으로 관리자 쪽 9개 컴포넌트 CSS에 다크 변형을 미러링함(미리보기 2개는 위 항목대로 의도적으로 제외).
- **비동호인 표시 텍스트 = "입문"**: 내부 skill 값/키는 여전히 `'비동호인'` 그대로임(기존에 저장된 참가자 데이터·활성 세션이 깨지지 않게 하려고 데이터 자체는 안 바꿈) — 화면에 보이는 글자만 `src/data/skillLevels.js`의 `skillCode(skill)` 헬퍼를 거쳐 "입문"으로 바뀜. `SKILL_LABELS['비동호인']`도 `'입문'`으로 바꿔서 급수 선택 칩(SetupModal/SettingsModal/AddParticipantModal/ManageParticipantsModal/FilterBar)에 자동 반영되고, 그 외에 `player.skill`을 직접 찍던 곳(참가자 카드, 코트/대기열/수동매칭 슬롯, 추천매칭 카드, 게임로그, 대상선택 드롭다운, 엑셀 미리보기/안내문구 등 10여 곳)은 전부 `skillCode(player.skill)`로 감싸도록 고침 — `SKILL_LABELS[skill]`을 직접 쓰면 E/F가 배지에서 "E (초심)"처럼 길어지므로, 그 두 급수는 그대로 짧은 코드만 보여주고 비동호인만 바뀌게 이 헬퍼로 분리함. 엑셀 가져오기(`excelImport.js`)도 "입문"이 포함된 셀 값을 `NON_MEMBER_SKILL`로 인식하도록 별칭 추가. 참가자 카드의 급수 배지 폰트를 줄였던 것("비동호인" 4글자용)은 "입문"이 2글자(자강과 동일 길이)라 더 이상 필요 없어져서 제거함.
- **급수 궁합**: 자강↔A 간격을 넓게 잡은 밴드 모델, 여성은 +1 포지션 보정(예: 남D ≈ 여C, 자강은 예외), "밸런스 상"은 skillScore ≥ 0.9일 때만
- **여자자강 예외**: 3남+1여(자강) 조합은 남복으로 인정(`deriveGameType`/`deriveManualGameType`)하고 성비 페널티도 면제 — 자강 여성은 스킬상 남자A보다 세다는 전제
- **팀 분배 불균형 페널티**: `balancedTeamSplit`이 반환하는 최선의 팀 갭(gap)이 크면 추가 페널티 — 그룹 전체 스킬점수만으론 "자강+약한 파트너 vs 애매한 페어" 같은 조합의 실제 불균형을 못 잡아서 추가함
- **성비 페널티**: 남/여 각 4명 이상 있을 때만 남1여3·남3여1 조합에 큰 페널티(모집단이 부족할 땐 페널티 없음, 자강 예외 적용)
- **초반 동일 급수 우선(novelty 페널티)**: 같은 급수끼리 아직 안 해본 조합이 남아있을 때만 급수 교차(즐겜) 조합에 페널티 부여, 한 번이라도 겹치면 그 페널티는 빠르게 사라짐. **비동호인이 낀 조합은 이 페널티를 아예 안 받음** — 비동호인은 "같은 급수 상대"라는 개념 자체가 없는(같은 비동호인끼리 붙는 게 오히려 바람직하지 않은) 급수라서, A조 등 다른 급수의 신선한 동급수 페어가 남아있다는 이유로 "비동호인+A" 매칭이 페널티를 받으면 안 됨(비동호인은 오히려 상급자와 붙는 게 기본값). `sameSkillNoveltySupply`도 비동호인을 그룹화 대상에서 아예 제외함(비동호인-비동호인 미대전 쌍이 "신선한 동급수 공급"으로 잡혀서 다른 매칭까지 억제하는 걸 막기 위함).
- **포화 트리오 페널티**: 4명이 전부 같은 급수인데 그중 3명이 서로 3번 이상 이미 같이 했으면 큰 페널티 — 그 3명 + 하위 급수 1명 조합(전부 같은 급수가 아니므로 페널티 없음)이 자연스럽게 우선 추천되게 함
- **타입 밸런스**: 혼복:동성복식 이력 비율을 50:50으로 당기는 스코어. **그룹 평균이 아니라 최소값(가장 안 좋은 케이스)으로 계산** — 평균을 쓰면 한 명이 극단적으로 치우쳐 있어도(혼복9:여복4) 나머지 3명이 중립이면 희석되어 버려서, 최소값 방식 + 가중치 0.2로 올림
- **진행중/예약된 조합의 pairHistory 반영**: `pairCount`, `repeatScore`, `sameSkillNoveltySupply`, `unplayedWithTargets` 전부 "완료된 게임"뿐 아니라 "지금 같은 코트에서 뛰고 있음" · "이미 같은 대기열 게임에 예약됨"도 "같이 게임함"으로 계산(`activeGameByPlayer`, `queuedGameByPlayer` 활용)
- **진행중인 조합 재추천 방지**: 지금 코트에서 뛰고 있는 정확한 4인 조합은 추천 목록에서 제외(`activeGameSignatures`)
- **타깃 모드**: "이 선수와 모두 게임하도록"을 여러 명 동시 선택 가능, 선택된 인원 중 한 명이라도 이미 같이 한 선수는 "아직 게임 안 한 선수" 목록에서 제외. 이 목록의 칩도 휴식중이거나 이미 대기열에 예약된 선수는 선택 불가 처리(`UnplayedWithTargetList`)
- 추천 카드도 실제 등록될 팀 분배(`balancedTeamSplit`)를 미리 계산해서 좌/우가 아니라 위/아래가 팀으로 정확히 보이도록 함
- 필터 칩(전체보기/혼복/남복/여복)이 "추천 매칭" 타이틀 옆 한 줄에 위치, 새로고침 버튼은 우측 유지

### 게임 로그
- 헤더에 "게임로그 보기" 버튼 → 이름 검색 + 참가자 리스트 + 선택한 사람의 게임 이력(팀 전체를 이름 카드 그리드로, 최신순, 진행중 배지, "총 n게임(혼x·남/여y)")
- **이름 미선택 시 전체 게임 로그 표시**: 예전엔 참가자를 선택 안 하면 빈 화면(안내 문구만)이었는데, `selectors.js`의 `gameLog(gamesById, byId, playerId=null)`이 `playerId`가 없으면 전체(진행중+완료, 대기열 제외) 게임을 최신순으로 반환하도록 이미 되어 있던 걸 `GameLogModal`이 안 쓰고 있었음 — `gameLogForPlayer`(playerId 필수 래퍼, 이제 삭제됨) 대신 `gameLog`를 직접 호출하도록 바꿔서 "이름 선택 안 하면 전체보기"가 되게 함. 이름 다시 클릭하거나 검색어 지우면 전체보기로 돌아감.

### 표시/기타
- 코트 배정 시 띵동 소리 + 이름 2회 TTS 안내(직접 배정/대기열 자동 채움 모두). 헤더의 🔊/🔇 버튼(설정 버튼 왼쪽)으로 켜고 끌 수 있음 — `soundEnabled`(persist 대상)를 두 호출 지점(`_createGameFromPlayerIds`, `_tryFillCourt`)에서 각각 체크. 미리보기(`?display=1`) 화면은 Firebase 구독만으로 상태를 받아오고 이 액션들을 직접 실행하지 않으므로 애초에 소리가 나지 않음 — 뮤트 컨트롤은 관리자 화면에만 있으면 충분. **다른 관리자 기기에서 배정된 경우에도 소리가 남**(2026-11-29): `main.jsx`가 원격 스냅샷을 적용하기 전에 처음 보는 `currentGameId`가 생긴 코트를 찾아 `playCourtAssignedAnnouncement`를 호출함(예: 폰에서 게임 종료 → 자동 배정 → 스피커에 연결된 노트북에서 안내). 코트에 올라온 게임 id를 모두 `seenCourtGameIds`에 기억해서 (1) 페이지 첫 로드 때 이미 진행 중인 게임, (2) 버튼을 누른 기기로 돌아온 자기 쓰기, (3) last-write-wins로 상태가 왔다 갔다 하는 경우에는 다시 울리지 않음. `soundEnabled`는 Firebase로 동기화하지 않는 기기별 설정이라 기기마다 🔊/🔇를 따로 켜고 끔. 브라우저 자동재생 제한 때문에 받는 쪽 기기도 페이지를 연 뒤 한 번은 클릭/터치해야 함(`unlockAudioOnFirstInteraction`)
- 자강 성별별 강조색, 성별 필터 카드 색상 체계
- **남녀 기본 카드 색상**: `tokens.css`의 `--color-male`/`--color-female` 기본값은 사용자가 설정(`SettingsModal`)에서 직접 골라 쓰던 색(`#7597cc`/`#ff9999`)을 그대로 기본값으로 옮긴 것 — `-bg`/`-bg-dim` 파생값도 `App.jsx`가 커스텀 테마에 쓰는 것과 동일한 `lightenHex(0.85)`/`lightenHex(0.92)` 공식으로 재계산해서, "기본값"과 "커스텀 설정"이 항상 같은 방식으로 파생되게 맞춤. 설정 화면의 색상 피커 fallback(`theme.male ?? '...'`)도 같이 맞춰둠.
- 미리보기(듀얼모니터) 화면에도 관리자 화면과 동일한 팀 구분선 반영, 반응형 적용
- 미리보기 모바일뷰(≤640px)는 코트 카드가 2열 그리드로 배치되고, 카드 내부 폰트/여백도 그 폭에 맞춰 축소됨(`DisplayView.css`/`DisplayCourtCard.css`). 화면을 100dvh로 고정해서 위쪽 50dvh는 코트, 아래는 대기가 각각 따로 스크롤됨. 코트 카드 높이는 `grid-auto-rows: calc((50dvh - 1px - 패딩 - gap) / 2)`로 계산해서 **코트 4개면 위쪽 절반을 스크롤 없이 정확히 채움**(처음엔 aspect-ratio 4:5 → 4:3을 시도했다가 이 방식으로 바꿈), 5개 이상이면 같은 높이로 줄이 늘고 스크롤됨. 빈 코트 점선 1px, 헤더 세로 패딩 24px(≤900px).
- 관리자 헤더·미리보기 헤더 모두 "경과" 표시는 완전히 제거(종료 시각·남은 시간만 표시), 모바일·태블릿(≤900px)에서는 "현재" 시각도 숨김 — 실제로 조작에 쓰이는 종료/남은 시간만 좁은 화면에 남김
- **운동 시작/종료를 날짜까지 포함해 예약 가능**: 운동 시작(`SetupModal`)과 설정(`SettingsModal`) 모두 "시작 일시"·"종료 일시"를 `src/components/common/DateTimeStepInput.jsx`로 입력받음(`src/lib/time.js`의 `toDatetimeLocalValue`/`fromDatetimeLocalValue`로 타임스탬프↔"YYYY-MM-DDTHH:mm" 문자열 변환은 그대로 재사용). **`<input type="datetime-local">` + `step={300}`으로 먼저 구현했다가 두 가지 문제로 갈아엎음**: (1) `step`은 네이티브 피커의 스피너 증분에만 힌트를 줄 뿐이라 타이핑/스크롤로 31, 32분 같은 값이 그대로 들어감(→ onChange에서 반올림하는 방식으로 임시 패치했었음), (2) 그것과 별개로 **피커 자체의 분 스크롤 목록이 여전히 60개(1분 단위)를 다 보여줘서 5분 단위를 고르려면 스크롤을 한참 해야 하는 문제**는 반올림 패치로는 해결이 안 됨 — 결국 네이티브 피커를 통째로 버리고, 날짜(`<input type="date">`) + 시(`<select>` 00~23) + 분(`<select>`, 00/05/10.../55 12개만) 세 개짜리 커스텀 컴포넌트로 교체함. `session.startedAt`은 이제 "지금"이 아니라 **이 입력값 그대로**(미래 시각 예약 가능) — `initSession({..., startAt})`이 `Date.now()` 대신 이 값을 씀. 필드 순서는 두 모달 다 "시작 일시 → 종료 일시 → 참여 급수"(`SettingsModal`은 원래 "시작→참여급수→종료" 순이었는데 시작/종료가 한 쌍으로 붙어 있는 게 자연스럽다는 요청으로 바꿈). **시작 일시를 바꾸면 종료 일시는 항상 그 +3시간으로 리셋됨**(`SetupModal`/`SettingsModal` 둘 다 동일) — 예전엔 `SettingsModal`만 "종료 시각 고정, duration 역산" 방식이었는데, "시작을 다시 잡는다"는 건 대개 새로 계획하는 것이지 몇 분 미세조정이 아니라는 이유로 +3시간 기본값 리셋으로 바꿈(종료 일시 필드는 그 직후에 자유롭게 다시 조정 가능). 종료 일시만 바꿀 땐 시작은 그대로 두고 duration만 재계산(변경 없음). 기존 "운동 진행 시간" +/- 스테퍼는 종료 일시 입력과 기능이 겹쳐서 제거함.
- **운동 이름(선택)**: `session.name` — `SetupModal`(운동 생성 시)과 `SettingsModal` 둘 다 최상단에 텍스트 입력 필드로 노출, 비워두면 기본값. 설정돼 있으면 관리자 헤더(`Header.jsx`)와 참여자 화면(`DisplayView.jsx`)의 "🏸 배드민턴 게임 스케줄러" 타이틀 텍스트 부분이 그 이름으로 바뀜(이모지는 고정, `session.name || '배드민턴 게임 스케줄러'`) — Firebase로도 세션의 일부라 자동 동기화됨. `resetSession`(세션 초기화, 명단 유지)은 이름을 그대로 유지하고, `fullReset`/새 `initSession`은 초기화됨.
- **시작 시각 전에는 "남은" 카운트다운이 멈춰있음**: `formatCountdownKorean(startedAt, durationMinutes, now)`(`src/lib/time.js`)이 `now < startedAt`이면 "end - now"를 계산하지 않고 전체 `durationMinutes`를 그대로 고정해서 보여줌(시작 전엔 아무것도 안 흘렀으니까) — 이 가드가 없으면 시작 전엔 "종료까지 남은 총 시간"이 duration보다 크게 나와서 시작 순간 숫자가 훅 줄어드는 것처럼 보임. 관리자 헤더·미리보기 헤더 둘 다 이 상태일 때 "(시작 전)" 라벨을 같이 보여줌(`Header.jsx`/`DisplayView.jsx`).
- 참여 급수는 설정(`SettingsModal`)에서도 운동 시작 후 언제든 칩으로 토글 수정 가능(최소 1개는 항상 남아있어야 함)
- **공지사항**: 헤더의 💬 버튼(`AnnouncementModal.jsx`, 설정 모달과 같은 `Modal` 패턴) → 텍스트 입력 후 "저장"하면 `announcement`(store) 갱신, "지우기"는 즉시 비움(모달은 안 닫힘, 계속 다시 쓸 수 있게). `main.jsx`의 Firebase push/pull 목록(session/players/courts/gamesById/queueOrder)에 `announcement`도 추가해서 관리자↔참여자 실시간 동기화됨. 참여자 화면(`DisplayView.jsx`)은 값이 있으면 **헤더(타이틀바)와 코트 그리드 사이**에 테두리만 있는 네모 박스로("📢" + 텍스트) 띄우고, 없으면(빈 문자열) 아예 안 보임 — 세션 시작 전 빈 화면에도 박스는 뜸(그땐 중앙에 표시). **처음엔 화면 맨 위(헤더보다도 위)에 주황 배경 배너로 만들었다가, "헤더랑 코트 사이에, 배경색 없이 네모칸만"으로 다시 요청받아 위치와 스타일을 바꿈** — 눈에 띄는 배너보다 튀지 않는 정보 박스를 원한 것. 관리자 헤더의 💬 버튼은 공지가 설정돼 있으면 파란 테두리로 표시되어, 모달을 안 열어도 지금 공지가 떠 있는지 알 수 있음. `fullReset`(전체 초기화)에서도 같이 비워짐.

## 최근 수정한 버그 (중요)

**동일 인물이 두 코트에 동시에 배정되던 버그**: `swapPlayers`(슬롯끼리 드래그 교체)의 `resolveStatus`가 "플레이어의 현재 status가 게임중이면 원래 자리를 나가는 거니 대기중으로 풀어준다"는 식으로 추론했는데, 그 게임중 상태가 **완전히 다른, 실제로 뛰고 있는 코트 게임**에서 온 것일 수 있다는 점을 놓쳤음(대기열에 예약되어 있으면서 동시에 다른 코트에서 게임중인 정상적인 "사전예약" 상태). 대기열↔대기열 슬롯 이동만 했을 뿐인데 실제 코트에서 뛰고 있는 사람의 status가 잘못 "대기중"으로 리셋되어, 그 순간 다른 빈 코트에 또 배정되는 이중 배정이 발생했음.
**수정**: `resolveStatus`가 플레이어의 status 값이 아니라, **실제로 나가는 게임/들어가는 게임이 진짜 `active`인지**를 직접 인자로 받아 판단하도록 변경. 대기열↔대기열 이동은 이제 상태를 절대 건드리지 않음.

**게임 수 적은 순 정렬 불일치**: 위 "참가자 관리" 항목 참고 — `effectiveGameCount()`로 통일해서 수정.

- **대기 게임 슬롯에서 선수를 빼면 경기 중인 선수가 '대기중'으로 풀리던 버그** (2026-11-29, 시뮬레이션으로 발견): `swapInRosterPlayer`가 빠지는 선수(outgoing)의 status를 게임 상태와 무관하게 `게임중 → 대기중`으로 되돌렸음. 다른 코트에서 경기 중인데 다음 게임에 사전예약돼 있던 선수를 대기열 슬롯에서 교체하면, 코트 위에 있는데 '대기중'이 되어 두 번째 코트에 배정될 수 있었음. 이제 **active 게임에서 빠질 때만** status를 되돌림.
- **수동매칭에 미리 담아둔 선수가 그사이 대기열에 들어가면 이중 예약되던 버그** (2026-11-29): 빌더 선택은 클릭 시점에만 검사되고, `registerBuilderGame`은 다시 확인하지 않았음. 그사이 추천매칭으로 같은 선수가 대기열에 들어가거나 휴식으로 바뀌면 같은 선수가 대기 게임 두 개에 들어갔음. 이제 등록 시 그런 선수를 빌더에서 빼고 토스트로 알림. `_createGameFromPlayerIds`에도 최종 가드(예약됨/휴식중/중복/없는 선수면 생성 거부)를 추가함.
- **시뮬레이션 검증 방법**: 스토어를 esbuild로 번들(sound.js 스텁, `Date.now`·`Math.random` 고정)해서 Node로 180분 세션을 돌리고, 매 액션 후 불변식(한 선수가 두 코트에 없음, 코트 위 선수는 전원 게임중, 게임중인 선수는 반드시 코트 위, 대기열 이중 예약 없음, 시작 가능한 대기 게임이 있는데 빈 코트로 남지 않음)을 검사. 수정 후 다양한 인원 구성으로 10회 돌려 오류 0건. 27명(남14/여13)·4코트 3시간 기준으로 1인당 4~7게임, 혼복 약 60%·남복 약 22%·여복 약 15%가 나옴.

- **게임로그에서 잘못 종료한 게임 기록 삭제** (2026-11-29): 로그의 완료된 게임마다 "삭제" 버튼(확인창 후 실행) → `deleteCompletedGame(gameId)`가 게임을 지우고 `endGame`이 더했던 값(totalGames, gamesByType, casual/intenseGames, pairHistory)을 4명에게서 한 판씩 빼고, `lastGameEndedAt`은 남은 완료 게임으로 다시 계산함. 진행중 게임은 대상이 아님(코트의 "게임 취소" 사용). Node 테스트로 삭제 후 값이 남은 로그로 처음부터 다시 계산한 값과 일치함을 확인함.
- **코트별 🔊 읽어주기 버튼** (2026-11-29): 관리자 코트 카드 제목 옆, 게임 진행 중일 때만 보임. `replayCourtAnnouncement`는 읽던 안내를 끊고 다시 읽으며, 🔊/🔇 자동 안내 설정과 무관하게 동작함(직접 누른 거니까).
- **테스트 주의**: Playwright로 Firebase를 차단한 채 관리자 화면을 조작하면 Firebase SDK의 오프라인 로컬 이벤트 때문에 조작이 ~250ms 뒤 되돌아감(기존 휴식 토글도 동일) — 앱 버그가 아니라 테스트 환경 문제. 조작 직후 상태로 판정할 것.
- **운영 데이터 수동 정리** (2026-11-29 19:43): 사용자 요청으로 18:30 이전(14:32~14:35)에 만들어진 테스트 게임 9개를 Firebase REST로 삭제하고 선수 통계를 남은 완료 게임 기준으로 다시 계산함(ETag 조건부 PUT으로 동시 쓰기 충돌 방지).

- **5분 미만 게임은 집계 안 함** (2026-11-30): `endGame`에서 `now - startedAt < MIN_COUNTED_GAME_MS`(5분)이면 `cancelGame`으로 넘겨서 게임 수, 종류별 횟수, pairHistory, 게임로그 어디에도 남기지 않고 코트만 비우고 다음 대기 게임을 채움(토스트로 알림). 코트 카드의 "게임 종료"는 5분 미만이면 확인창을 먼저 띄움. Node 테스트로 4분 59초 종료는 미집계·다음 게임 자동 배정, 5분 00초 종료는 집계됨을 확인.

- **휴식중인 선수는 참가자 목록에서 분리** (2026-11-30): `ParticipantsPanel`이 `filteredParticipants` 결과를 휴식중/아닌 선수로 나눠서, 휴식중은 목록 아래 "휴식중 n명" 칸에 따로 보여줌(카드 반투명, "휴식 해제" 버튼은 항상 보임, 중복되는 "휴식중" 배지는 숨김). 그래서 "매칭가능한 선수만" 토글은 이제 **대기열 예약자만** 흐리게 함(위쪽 설명에서 휴식중을 흐리게 한다는 부분은 이걸로 대체됨). 모바일(≤640px)은 이 칸이 기본으로 접혀 있고 "휴식중 n명 ▼"를 눌러 펼침 — 펼쳐도 1줄 가로 스크롤. 접힌 상태에서는 코트를 접었을 때 수동매칭이 여전히 화면 안에 들어옴(390×844 기준 하단 809px).

- **사용방법 팝업** (2026-11-30): 관리자 헤더 타이틀 옆 ⓘ(`help-btn`) → `HelpModal.jsx`(정적 안내, 5개 섹션). **기능 동작을 바꾸면 이 안내 문구도 같이 고칠 것.**

- **게임 요청** (2026-11-30): 참여자 화면 헤더 "🙋 게임 요청" → `GameRequestModal`(내 이름 고르기, 이 기기 localStorage `badminton-my-player-id`에 기억 → 같이 하고 싶은 사람 최대 3명 → 보내기). 요청은 `liveState/gameRequests/{요청자id}`에 `{fromId, withIds, sessionStartedAt, createdAt}`로 저장(같은 사람이 다시 보내면 덮어씀). DB 규칙상 `liveState` 아래만 쓸 수 있어서 이 위치를 씀. **그래서 관리자 push를 `set()` → `update()`로 바꿈** — 관리자는 자기 키(session/players/courts/gamesById/queueOrder/announcement)만 갱신하고 gameRequests는 건드리지 않음. 다시 `set()`으로 되돌리면 요청이 매 push마다 지워지니 주의. `applyLiveState`는 `gameRequests: data.gameRequests ?? {}`로 빈 값을 명시적으로 복원(마지막 요청이 지워지면 키 자체가 사라지므로). 관리자 헤더 📥(대기 건수 빨간 배지, 새 요청 오면 토스트) → `RequestInboxModal`에서 수락(`loadBuilderFromRequest` → 수동매칭 4칸을 요청 선수로 교체, 휴식중·대기열 예약자는 빼고 토스트로 알림, 요청 삭제) / 거절(요청 삭제). `sessionStartedAt`이 현재 세션과 다른 요청은 무시. 테스트는 Playwright에서 `.vite/deps/firebase_*.js`를 localStorage+BroadcastChannel 기반 가짜 Firebase로 바꿔서 관리자/참여자 두 페이지로 검증함.

## Firebase 연동 관련 주의사항

- `src/lib/firebase.js`에 `firebaseConfig`(apiKey 포함)가 커밋되어 있음 — Firebase apiKey는 비밀값이 아니고, 실제 접근 제어는 Realtime Database 규칙(Console → 데이터베이스 및 스토리지 → 규칙)으로 함. 현재 규칙은 `liveState` 경로만 read/write 모두 공개, 나머지는 차단.
- **초기 로드 시 반드시 즉시 push 필요**: Zustand `persist`가 모듈 임포트 시점에 동기적으로 localStorage를 복원하는데, 이는 `main.jsx`의 `useAppStore.subscribe(...)` 등록보다 먼저 끝나버림. 그래서 구독만 걸어두면 "이미 복원된 초기 상태"는 한 번도 Firebase에 안 올라가고, 이후 진짜 변경이 생겨야만 올라감 — 뷰어가 관리자의 첫 조작 전에 접속하면 빈 화면을 보게 되는 버그였음. `subscribe()` 등록 직후 `pushState(useAppStore.getState())`를 한 번 더 호출해서 해결(`src/main.jsx`).
- npm에 `firebase` 패키지를 새로 설치한 뒤에는 이미 떠 있던 dev 서버를 **재시작**해야 함(HMR만으로는 안 됨) — 안 하면 콘솔 에러 없이 Firebase 쓰기가 조용히 실패함.
- **RTDB는 빈 배열/객체를 스냅샷에서 통째로 생략함** — 예를 들어 마지막 대기 게임이 코트에 배정돼 `queueOrder`가 `[]`가 되면, Firebase에 실제로 저장은 되지만 `snapshot.val()`엔 그 키 자체가 안 나타남. `useAppStore.setState(data)`는 얕은 병합이라 이 경우 로컬(뷰어 화면 등)에 남아있던 **이전 `queueOrder`가 그대로 유지**되는 버그가 있었음(→ "코트 배정된 게임이 대기 목록에 계속 남아있다가 다음 대기 게임이 생기면 그제서야 사라짐"으로 체감됨). `main.jsx`의 `applyLiveState(data)`가 `queueOrder: data.queueOrder ?? []`로 명시적으로 빈 배열을 복원해서 해결 — **RTDB에서 온 데이터를 `setState`에 그대로 넘기지 말고, 비어있을 수 있는 배열/객체 필드는 항상 `?? []`/`?? {}`로 기본값을 채워줘야 함**(courts/players/gamesById 등 다른 배열·객체 필드도 이론상 같은 함정이 있음 — 지금은 queueOrder만 고쳐져 있고 나머지는 아직 미해결일 수 있으니 비슷한 증상 나오면 이 패턴부터 의심할 것).

## 설계 원칙 / 주의사항

- **"예약"은 파생 개념이지 status가 아니다.** 새 로직을 짤 때 플레이어의 `status` 필드만 보고 "지금 뭘 하고 있는지" 판단하면, 게임중이면서 동시에 다른 대기열에 예약되어 있는 정상 상태를 놓칠 수 있다. 반드시 `reservedPlayerIds`와 `isUnavailable`을 구분해서 써야 함.
- **부분 게임(빈 슬롯 있는 대기열 항목)은 `isGameComplete()`로 완전히 채워졌는지 항상 확인 후에만** 코트에 배정해야 함(`_tryFillCourt`, `_createGameFromPlayerIds` 참고).
- 활성(코트) 게임의 슬롯은 스왑으로도 빈 자리가 될 수 없도록 가드 존재(`swapPlayers`).
- **게임 수를 표시/정렬/비교할 땐 항상 `effectiveGameCount()`를 통해서** — 원본 `totalGames` 필드를 직접 쓰면 위 버그가 재발함.
- **새로운 선수 선택/매칭 진입점을 추가할 때마다 휴식중 제외를 빠뜨리지 말 것.** 선택 가능 여부의 게이트는 지금 5곳에 흩어져 있음(위 "휴식중인 선수는 어디서도..." 항목 참고) — 공용 `isSelectableForMatch(player, reservedIds)` 같은 헬퍼로 합칠 만한 후보지만 아직 안 함.
- 새 반응형 분기(모바일 탭 등)는 `useIsMobile` 훅으로 판단하고, 태블릿(900px 이하 ~ 641px)과 데스크톱 레이아웃은 건드리지 않는 것이 사용자의 명확한 요청 사항.
- lint(`npm run lint`, oxlint)/build(`npx vite build`) 항상 클린 상태 유지, 기능 변경 후 Playwright로 실제 시나리오 검증하는 것이 이 프로젝트의 검증 관례. 순수 로직(`src/lib/*.js`)은 스크래치패드에 상대경로를 절대경로로 바꾼 복사본을 만들어 Node로 직접 실행해 검증.
- git 커밋 시 `.github/workflows/*` 파일은 로컬 GitHub 토큰에 `workflow` 스코프가 없어서 push가 거부될 수 있음 — 이미 원격에 있는 워크플로 파일과 내용이 같으면 그냥 로컬 파일을 지우고 `git pull`로 받아오면 됨(수정해서 새로 push해야 할 땐 토큰에 `workflow` 스코프 추가 필요, 또는 GitHub 웹 UI에서 직접 수정).

## 로컬 테스트 모드 (2026-12-01)
- dev 서버에서 `?local=1`을 붙이면 Firebase에 전혀 연결하지 않음 (`src/lib/localMode.js`, prod 빌드에선 항상 꺼짐). 상태는 별도 localStorage 키 `badminton-scheduler-local`에 저장.
- 처음 열거나 `&reset=1`이면 `dev-fixtures/sunday-2026-11-29.json`(11/29 19:43 백업, 18:30 이전 테스트 게임 제거) 로드. 시간은 "지금" 기준으로 이동시켜 진행 중 게임·세션 타이머가 이어짐.
- `dev-fixtures/`는 실제 회원 이름이라 gitignore. 게임 요청도 local 모드에선 localStorage(`badminton-scheduler-local-requests`)+storage 이벤트로 탭 간 전달.
- 참여자 화면: 관리자 화면의 참여자 링크(현재 URL 유지라 local=1이 따라감).
- 요청함 수락 조건 (2026-12-01): 요청 인원 중 대기열 예약/휴식중인 사람이 있으면 수락 버튼 비활성 + 사유 표시, 요청은 유지. `requestBlockers`(selectors.js), `loadBuilderFromRequest`는 all-or-nothing. 게임중은 막지 않음.
- 보류 요청 탭 (2026-12-01): 수락 불가 요청은 📥 요청함 대신 대기 목록 아래 별도 "보류 요청" 구역(있을 때만 표시, 탭 아님)에 표시, 거절만 가능. 가능해지면 요청함으로 이동 + 토스트. 배지는 수락 가능 건수만. 공용 코드 `src/components/requests/`(useGameRequests, RequestItem, RequestInboxModal).
- 요청 조합으로 변경 (2026-12-01): 막힌 이유가 "대기열"뿐인 요청은 해당 대기 게임(대기 순서상 첫 게임) 카드 아래 `RequestSwapPrompt`로 표시. 바꾸기 수락 → `replaceQueuedGameWithRequest`: 그 대기 게임 삭제, 요청 인원이 다른 대기 게임에도 있으면 그 자리만 비움(2명 미만 남으면 삭제), 요청 조합 새 게임을 대기 맨 뒤에 추가(정렬 안 함, 4명 미만이면 모집중). 휴식중 포함 요청만 보류 요청 구역.
- 요청 구조 개편 (2026-12-01, 위 "보류 요청"/"📥 요청함" 항목 대체): 상단 📥 요청함 삭제 → 📥 아이콘 요청 로그(`RequestLogModal`, 기록용·필터). 대기 목록 아래 "요청" 구역(요청 없어도 항상 표시)에 수락 가능/불가 구분 없이 모든 요청 표시(휴식중 포함이면 수락 비활성+사유). 대기열 인원 포함 요청만 해당 대기 게임 바로 아래 `RequestSwapPrompt`.
- 요청 로그 데이터: `liveState/requestLog/{fromId_createdAt}` (gameRequests처럼 admin push에 포함 안 되는 별도 child). 보낼 때 outcome null로 기록, `resolveGameRequest(req, outcome)`가 요청 삭제+outcome(수락/바꾸기 수락/거절/취소) 기록, 재요청 시 이전 건 '대체'. 세션은 sessionStartedAt으로 필터. local 모드는 `badminton-scheduler-local-request-log`.
- 선수 등급 + 자강→S (2026-12-01): 저장값은 그대로 '자강'(표시만 S, `skillCode`/`SKILL_LABELS`/`participantFacingSkill`), 새 값 '선수'는 SKILL_ORDER 맨 앞. `isEliteSkill`(자강·선수 같은 색·같은 실력 위치 0), `PRO_SKILL`/`MAX_PROS_PER_GAME=1`/`proCount` in data/skillLevels.js. BAND_SPLIT은 이제 skillIndex('E')로 계산(선수 추가로 인덱스 밀림 주의).
  - 선수 2명 이상 금지: 추천(matching.js 후보 제외) + 스토어 가드(`_createGameFromPlayerIds`는 이제 true/false 반환, swapPlayers, swapInRosterPlayer, replaceQueuedGameWithRequest) → 토스트 '선수는 한 게임에 1명만…'.
  - 선수는 동호인과 섞이는 게 목적이라 skill 분류/점수는 선수 제외 멤버로 계산, 교차밴드 novelty 페널티 면제. 시뮬(선수 2~5명, 6회) 위반 0, 선수 게임수 4~6.
  - FilterBar: 세션 급수 + 실제 누군가 가진 급수 표시(기존 세션에 선수 없어도 뜸). 엑셀 'S'→자강, '선수'→선수.
  - 여자 S·선수 색 #471c19 / bg #ece2e1 (tokens.css jagang-female).
- 참가자 관리 팝업 이름 검색창 (2026-12-01): 편집 중인 행은 검색어와 무관하게 유지.
- 추천 다양성 (2026-12-01): `generateSuggestions`가 같은 급수 구성(예 선수1·C1·A2) 최대 2개(`MAX_SAME_COMPOSITION`), 부족하면 나머지로 채움. 팀 격차 페널티는 `proAwareTeamGap` — 선수를 그 게임 최강 멤버 위치로 간주(선수+A vs A+A = 격차 0). 처음엔 선수 게임 팀격차/교차밴드 페널티를 통째로 면제했다가 "선수+S+E+E" 같은 강2약2가 1등으로 올라와서 되돌림 — 면제 금지.
- 코트 통째 이동 (2026-12-01): 코트 안 선수 개별 드래그/드롭 제거(PlayerSlot은 이제 순수 표시용). 코트 카드(헤더+선수 영역)가 `court:{id}` 드래그 단위 → 다른 코트 카드에 놓으면 `moveCourtGame`(빈 코트=이동 후 원래 코트는 대기 게임 자동 배정 시도, 사용 중=맞바꿈, 중지 코트 불가). App.jsx: 코트 드래그는 pointerWithin으로 코트 카드 위에서만 성립(밖에 놓으면 취소), 코트 줄이 가로 스크롤이라 DragOverlay로 표시. 터치는 선수 영역에서만 드래그 시작(헤더 스와이프는 스크롤).
  - 부수 효과: 명단 카드/대기열 선수를 코트 슬롯에 끌어 넣는 교체도 이제 불가.
- 수락/보류 + 자동 성사 (2026-12-01): 거절 없앰. 요청 카드·바꾸기 안내 모두 [보류][수락]. 보류 = `holdGameRequest`가 요청에 `heldAt` 기록(관리자가 gameRequests child를 update) → 요청 목록 아래쪽에 "보류" 표시로 계속 남음, 보류된 건 바꾸기 안내 대신 목록에. `useAutoSettleRequests`(App.jsx): 요청 이후 만들어진 게임(대기/코트/완료 무관)에 요청 인원이 모두 들어가면 자동 해결 outcome '성사' + 토스트. `isSettling`으로 수락/바꾸기 수락 직후 성사로 덮어쓰기 방지. 요청 로그 상태에 보류·성사 추가.
- 참여자 모바일 화면 (2026-12-01): 코트 영역 50dvh→38dvh(대기 넓힘), 좌석은 "이름 급수 횟수" 한 줄(줄바꿈 없음, 긴 이름은 …), 좌석 row-gap 8px(667px 높이 폰에서도 4코트 스크롤 없음). 대기 제목 모바일 15px(코트 제목과 동일, 기본 규칙보다 뒤에 둬야 적용됨). 대기열 급수 표기 버그(자강 그대로 노출) → participantFacingSkill로 S.
- 참여자 화면 코트 좌석에서 게임 횟수 숨김 (2026-12-01): 급수 배지만 표시(입문은 아무것도 없음). 관리자 화면은 그대로.
- 참가자 목록 게임중 분리 (2026-12-01): 휴식중처럼 "게임중 n명" 구역(`SideSection`, 게임중 배지 숨김·예약 배지 유지, 선택/드래그 그대로 가능). 모바일은 두 구역 모두 접힘 기본 + 접힌 헤더 한 줄 배치(`.participants-side-sections` flex) → 코트현황 접으면 수동매칭 하단 835px(844 화면 안). 휴식 해제 버튼은 PC에서도 카드 우하단(배지 가림 방지). 이 파일 prettier 쓸 땐 `--no-semi --single-quote --print-width 110`.
- 참여자 모바일 화면 (2026-12-01, 추가): 선수 배지는 모바일 코트 좌석에서만 '선'(`participantFacingSkill(skill, { short })`), 대기열은 '선수' 그대로, 코트 좌석 이름+급수 가운데 정렬, 대기 카드 축소(번호 15px, 이름 13px, 패딩/간격 축소, 카드 높이 ~72px).
- 게임 요청 팝업 (2026-12-01): 요청 보내기 성공 시 팝업 닫힘(다시 열면 보낸 요청 표시). 모바일 이름 목록 max-height min(200px, 26dvh)·칩 축소 → 667/844px 폰에서 닫기·요청 보내기가 스크롤 없이 보임.
- 게임로그 전체보기 대시보드 + 게임 알림 (2026-12-01): `src/lib/sessionInsights.js`(sessionStats, typeBalance, fewestGames, typeImbalance, neededGames, currentInsightSlot). 게임로그 이름 목록 맨 위 "전체보기"(=selectedId null) → 완료/혼복/남복/여복/빡겜/즐겜 타일 + 게임 수 적은 사람(휴식중·선수 제외, 알림도 선수 제외, 카드와 같은 effectiveGameCount) / 혼복 vs 남·여복 2게임 이상 차이 top3, 이름 클릭 시 그 선수 로그.
  - `InsightBanner`(App, 우하단 고정): 세션 시작 +60분부터 30분 슬롯마다, 지금 새 게임 가능한 사람(대기중·예약 아님) 중 평균보다 1게임 이상 적은 사람 top3 + 밸런스 필요 사람. 내용은 실시간 계산, 할 말 없으면 안 뜸. "확인" → `session.insightAck = {startedAt, slot}`(세션에 있어 관리자 기기 간 동기화, startedAt 바뀌면 리셋). 세션 예정 종료 후엔 안 뜸.
- 초성 이름 검색 (2026-12-01): `src/lib/nameSearch.js` matchesName — 초성 포함 검색은 이름 앞부터(ㅇ→이·임·윤씨, ㄱㅁㅈ→김민지, 김ㅁ), 일반 글자는 어디든(민→김민지). 게임로그·참가자 관리·게임 요청(참여자) 검색창 3곳 적용. 대시보드/알림 이름 옆 급수 표시도 추가.
