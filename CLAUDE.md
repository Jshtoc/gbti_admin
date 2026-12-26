# gbti_admin

디스코드 봇이 수집한 서버 멤버 활동(음성 채널, 온라인 상태, 게임)을 보여주는 어드민 대시보드.

## 구조 (npm workspaces, TypeScript)

- `packages/db` — Drizzle 스키마(`src/schema.ts`), 마이그레이션(`migrations/`), 집계 쿼리(`src/queries.ts`). 봇과 웹이 함께 쓴다.
- `apps/web` — Next.js 16 대시보드. `DATA_SOURCE=mock`(기본)이면 `src/lib/repository/mock.ts`의 시드 고정 목데이터, `db`면 PostgreSQL.
- `apps/bot` — discord.js 봇. `src/tracker.ts`(디스코드와 무관한 기록 로직, DB에 구간 기록) ← `src/bot.ts`(디스코드 이벤트를 받아 그 순간의 상태를 값으로 넘김). DB 쓰기는 `queue.ts`로 직렬 실행. 봇 계정·봇 유저는 기록에서 제외.
- 봇은 1분마다 `bot_status.last_heartbeat_at` 갱신. 재시작 시 열린 구간을 마지막 하트비트 시각에 닫고(꺼져 있던 시간은 집계 안 함) 현재 상태로 다시 연다. 정상 종료(SIGINT/SIGTERM)는 지금 시각으로 닫는다.

## 데이터 규칙

- 모든 활동은 `[started_at, ended_at)` 구간으로 저장, `ended_at` null = 진행 중. 유저당 열린 음성/온라인 구간은 1개(부분 유니크 인덱스).
- "같이 플레이" = 같은 음성 채널 구간의 교집합 시간.
- 방 종류 = `packages/db/src/roomCategory.ts`의 `classifyRoom`: ① 방제목(한글·영문·숫자만 남겨 비교)에 할하방·할하·할거·각자 → "할하방" ② 방 안에 서로 다른 게임 2개 이상 → "할하방" ③ 게임 1개 → 그 게임 ④ 없으면 "정보미표시방". kind는 `hangout` / `game` / `unknown`. 봇이 판정 결과를 `voice_room_states` 구간으로 기록한다(대시보드의 방 종류별 체류 시간 화면은 2026-10-06 사용자 요청으로 제거, 기록만 유지).
- 게임 이름 별칭은 `roomCategory.ts`의 `GAME_ALIASES` (예: Modrinth → Minecraft, 리그 오브 레전드 → League of Legends). 같은 게임이 두 이름으로 남으면 ②에서 "여러 게임"으로 잘못 판정되므로 꼭 묶는다. 봇이 기록할 때 적용하므로 별칭을 추가하면 기존 DB 기록(activity_sessions.activity_name, voice_room_states.category_label)도 UPDATE로 맞춰야 한다.
- "방제목별 음성 세션" 목록은 화면에서 제거했다(방 이름이 제대로 안 가져와진다는 사용자 요청, 2026-12-21; `getVoiceSessionGroups` 쿼리·`VoiceSessionList` 컴포넌트는 남아 있으나 쓰지 않음). 이름에 `음성방생성`이 들어간 채널은 목록과 **음성 시간 집계(멤버 표·KPI·일별 그래프)에서 뺀다**(`roomCategory.ts`의 `EXCLUDED_VOICE_CHANNEL_KEYWORDS`, SQL은 `notExcludedChannel`). 기록은 그대로 두고, 듀오(같이 플레이) 집계에는 그대로 포함한다.
- 상단 탭 "마지막 접속 기록"(`/last-seen`)은 멤버별 **마지막 음성방 퇴장 시각**(`getLastVoiceExits`)을 최근 순으로 보여준다. 진행 중 세션이 있으면 "지금 음성 중", 음성방생성 채널·통계 제외 멤버는 다른 집계와 같이 뺀다. 보관 기간(10일) 밖이면 "기록 없음". 기간 필터 없음, 검색은 클라이언트에서 이름·아이디·초성.
- 상단 탭 "평균 접속 시간대"(`/avg-join`)는 멤버별 **하루 첫 음성방 입장 시각의 최근 7일 평균**(`getAverageFirstJoins`, 상수는 `firstJoin.ts`)을 이른 순으로 보여준다. 새벽 접속이 평균을 왜곡하지 않게 **하루를 KST 06:00 기준**으로 끊는다(00:30 입장 = 전날 밤). 음성방생성 채널·통계 제외 멤버는 뺀다. 기록 없으면 "기록 없음". 표시 형식·검색은 마지막 접속 기록과 같다(`AvgJoinList`).
- 상단 탭 "잠수 시간"(`/idle`)은 멤버별 **음성방에서 마이크를 끈 시간과 전체 음성 시간 대비 %**(`getMemberIdle`)를 잠수 시간 많은 순으로 보여준다. "끔" = 본인 음소거·헤드셋 소리 끔·관리자 음소거 중 하나라도(봇 `isMuted`). 봇이 `voice_mute_sessions` 구간으로 기록한다(음성방 퇴장 시 같이 닫힘, 방 이동은 구간을 끊고 바로 이어 연다). 잠수 시간 = 마이크 끈 구간 ∩ 음성 세션, 음성방생성 채널·통계 제외 멤버는 다른 음성 집계와 같이 뺀다. 기간·20~03시 필터 적용. **기존 음성 시간 집계(멤버 표·KPI·그래프)에서는 마이크 끈 시간을 빼지 않는다.** 이 기능 배포 전 기록은 마이크 상태를 모르므로 잠수 0으로 나온다.
- 상단 탭 "끼리끼리 검색기"(`/pair`)는 멤버 두 명을 고르고 검색을 누르면(`?a=&b=`) **둘이 같은 음성 채널에 함께 있던 시간**(`getPairTime`)을 보여준다. 듀오 집계와 같은 규칙(음성방생성 포함, `scope = duo` 제외 멤버는 조회 불가). 기간·20~03시 필터 적용.
- 상단 탭 "끼리끼리 타이머"(`/pair-timer`)는 멤버 두 명을 등록하면 **등록 시각 + 14일**(`packages/db/src/pairTimer.ts`의 `PAIR_TIMER_DAYS`) 뒤에 "격리 해제"되는 타이머다. `pair_timers` 테이블(`release_at`은 등록 때 계산해 저장)에 저장하고 `POST/DELETE /api/pair-timers`로 등록·삭제한다(**보기·등록은 로그인한 모든 계정**(개요 전용 계정 포함), **삭제는 관리자·제한 계정만**(둘 다 관리자로 씀) — 개요 전용 계정은 버튼이 안 보이고 API 403, 2026-12-23 사용자 요청). 같은 두 멤버(순서 무관)가 격리 중이면 중복 등록 불가(409). 화면은 격리 중(해제 임박 순, D-n·남은 시간·진행 막대, 30초마다 갱신) → 격리 해제(최근 순) 두 목록, 카드마다 등록 취소/기록 삭제(관리자·제한 계정만, 두 번 눌러 확정). 활동 기록이 아니라 **보관 기간(10일) 정리 대상이 아니다**. 목데이터 모드는 서버 메모리(`globalThis`)에만 둬서 재시작하면 사라진다. **위반 기록**: 격리 기간 `[registered_at, release_at)` 안에 두 멤버가 같은 음성 채널에 함께 있던 구간(음성 세션 교집합)을 `pair_timer_violations`에 남긴다(`syncPairTimerViolations` — 봇이 1분마다 하트비트와 함께, 웹이 화면을 열 때 실행. 세션 쌍 기준 upsert라 진행 중 구간은 끝 시각만 갱신). 음성방생성 채널은 스쳐 가는 곳이라 위반에서 뺀다. voice_sessions가 10일 보관으로 지워져도 위반 기록은 남고, 타이머를 삭제하면 같이 지워진다(FK cascade). 카드에 위반 횟수·함께 있던 시간, 지금 같은 방이면 표시, "기록 보기"로 시각·채널·시간 목록.
- **메시지 내용·개수는 수집·표시하지 않는다**(사용자 요청, 2026-10-06). `message_counts_daily`는 그 전에 쌓인 기록만 남은 테이블. 예외: "온 오프 컨트롤 유저"(아래)용으로 **오프라인인 사람이 채팅을 친 사실**만 남긴다(내용 없음, GuildMessages 인텐트는 이것 때문에 켬, 2026-10-30 사용자 요청).
- **멤버 계정 정보(롤·스팀·배그·로블록스 ID)**: `member_accounts` 테이블(`overwatch_id` 열은 오버워치 항목을 뺀 뒤로 쓰지 않지만 기존 값 보존을 위해 남겨 둠, 2026-11-03 사용자 요청). 멤버 상세 페이지에 표시하고 "계정정보 복사"/"퇴출 복사" 버튼이 있다. 메인홈 "멤버별 활동" 옆 **"멤버 정보" 팝업은 제한 계정(viewer)·DB 모드에서만** 보이고, **멤버 정보 업데이트**(`POST /api/member-accounts/sync`) 버튼 하나가 있다. 업데이트 뒤 결과에 **ID를 하나도 입력하지 않은 멤버 목록**을 보여준다(통계 제외 멤버는 뺌). 업데이트는 디스코드 **"잡담금" 스레드**(기존 멤버, `닉네임 : / 스팀 : / 배그 : / 롤 : / 로블록스 :`)와 **"뉴비-정보-기재란" 채널**(새 멤버, `이름 : / 롤 ID : / 스팀 ID : / 배그 ID : / 로블록스 ID :`)의 글을 봇 토큰으로 읽어(두 양식 모두 읽고, 같은 닉네임이면 뉴비 채널 글이 우선) 멤버와 맞춘다(`lib/threadAccounts.ts`). 이름은 정확히 같은 것 우선, 없으면 서버 닉네임 끝 숫자(출생연도)를 뺀 이름과 비교하고, 못 찾거나 겹치면 건너뛰어 결과 팝업에 보여준다. **글이 없는 멤버·비어 있는 항목은 기존 값을 그대로 둔다**(`mergeMemberAccounts`). TXT 다운로드·업로드는 없다. **직접 수정**: 멤버 상세 카드와 탈퇴 유저 카드의 "수정" 버튼(`AccountEdit`)이 `PUT /api/member-accounts`(`setMemberAccount`)로 ID 4개를 저장한다 — 로그인한 모든 계정(관리자·제한·개요 전용)이 쓸 수 있고, DB 모드 전용이며, 비워서 저장하면 지워진다(업데이트 버튼의 "빈 값은 유지"와 다름). 이 기능은 **웹(Vercel)에 `DISCORD_TOKEN` 환경 변수와 봇의 Message Content Intent가 필요**하다(봇 코드·DB는 메시지 내용을 저장하지 않고, 버튼을 누를 때 잡담금 스레드와 뉴비-정보-기재란 채널만 읽어 추출한 ID만 저장한다, 2026-11-03 사용자 요청). 봇은 두 곳(스레드는 부모 채널 포함)에 채널 보기·메시지 기록 보기 권한이 있어야 한다.
- 개요 화면 "온라인인데 음성방에 없는 멤버"(`getOnlineOutsideVoice`)는 **지금** 진행 중인 온라인 구간(online/idle/dnd)이 있고 진행 중인 음성 세션이 없는 현재 멤버를 온라인 상태 → 이름 순으로 보여준다(상태·지금 하는 게임·마지막 음성방 퇴장 경과 표시. 온라인 시작 시각은 "마지막으로 본 시각"으로 오해되어 쓰지 않는다, 2026-12-23. 퇴장 시각은 음성방생성 채널 제외). 기간·20~03시 필터와 무관, 조회 시점 기준(실시간 갱신 아님). 음성방생성 같은 대기 채널도 음성방으로 보고, 통계 제외 멤버는 다른 집계와 같이 뺀다. 목데이터는 상태 구분이 없어 모두 online.
- 상단 탭 "탈퇴 유저"(`/departed`)는 **서버를 나간 멤버**(`members.left_at`, 봇이 나갈 때 기록하고 다시 들어오면 비움)를 최근 순으로 보여준다(`getDepartedMembers`). 나간 시각과 계정 정보(`member_accounts`)를 보여주고, 멤버마다 **계정정보 복사 / 퇴출 복사**(`lib/accountCopy.ts`, 멤버 상세와 같은 문구) 버튼이 있다. 퇴출 복사는 값이 있는 항목만 적고 "나간 사람을 알아서 친삭해주세요…" 안내 문구를 붙인다. 게스트·부계정도 나간 기록이라 포함한다. 검색은 클라이언트에서 이름·아이디·초성. **멤버 정보 업데이트는 현재 멤버를 먼저, 못 찾으면 탈퇴 멤버에서 글의 닉네임을 찾아** 계정 정보를 채운다. 봇이 꺼져 있던 동안 나간 멤버는 감지하지 못한다(재시작 동기화는 사라진 멤버를 나간 것으로 표시하지 않음).
- 상단 탭 "멤버 구성 편집기"(`/teams`)는 **제한 계정(viewer)에서만** 보이고 쓸 수 있다(메뉴 `viewerOnly`, 페이지 `requireViewer()`, API 403, 2026-12-26 사용자 요청). 팀 생성·이름 변경·삭제, 멤버 추가(팝업에서 팀 없는 멤버를 체크박스로 여러 명 선택, `TeamMemberDialog`)·삭제(x), 드래그로 팀 이동, 리더 지정(왕관, 팀당 한 명, 다시 누르면 해제. 리더는 카드 맨 위에 표시하고 나머지는 들어온 순). `teams`(리더는 `leader_user_id`)·`team_members` 테이블에 저장하고 `/api/teams`, `/api/teams/members`로 바로 저장한다. **한 멤버는 한 팀에만** 들어가고, 팀을 옮기거나 빠지면 리더가 해제된다. 나간 멤버·통계 제외 멤버는 화면에서 뺀다. 보관 기간(10일) 정리 대상이 아니다. 목데이터 모드는 서버 메모리에만 둔다.
- 상단 탭 "온 오프 컨트롤 유저"(`/off-control`)는 **디스코드 온라인 상태가 아닌데(오프라인·invisible) 음성방에 있거나 채팅을 친** 기록을 **일별·시간대별**로 보여준다(`getOffControlEntries`): 날짜(KST 자정 기준, 최근 순) → 시(KST) → 멤버 칩(음성/채팅 표시). 같은 날·시·멤버·종류는 하나로 묶고 시각 분·채널·횟수는 표시 안 함(2026-10-31 사용자 요청). 봇이 `offline_activity_events`(source = voice/message)에 기록한다: 오프라인으로 음성방 입장·이동, 음성방에 있던 채로 오프라인 전환, 봇 시작 시 오프라인인데 음성방에 있음, 오프라인 채팅(같은 사람 1분에 한 번). 기간 필터 없음(보관 10일), 통계 제외 멤버는 뺀다. 접속 기기(모바일 등)는 오프라인이면 디스코드가 알려주지 않아 구별 불가. **이 기능 배포 전 기록은 없다.**
- `channels` 테이블(봇이 upsert)은 채널 이름/종류. 음성 채널 이름이 바뀌면 방 종류를 다시 판정한다.
- **보관 기간 10일** (`packages/db/src/retention.ts`의 `RETENTION_DAYS`). 봇이 하루 한 번(시작 직후 첫 하트비트 포함) 끝난 지 10일 지난 구간을 지운다(`tracker.purgeOlderThan`). 진행 중이거나 기간에 걸친 구간은 남긴다.
- **통계 제외 멤버**: 닉네임에 `[게스트]`·`[부계정]`이 들어간 멤버(`packages/db/src/memberFilter.ts`). 봇은 기록하되 대시보드의 모든 집계·목록·검색에서 뺀다(SQL은 `notExcludedMember`, 목데이터는 `isExcludedFromStats`). 방 종류 판정에는 포함된다. 특정 계정을 빼려면 `stats_excluded_members` 테이블(DB에만, 공개 저장소에 계정 ID를 남기지 않음)에 guild_id/user_id를 넣는다 — 계정 기준이라 닉네임이 바뀌어도 유지되고 같은 이름의 새 멤버는 영향 없음. `scope` 컬럼: `all`(기본, 모든 통계에서 제외) / `duo`(BEST DUO·파트너·최장/최다 듀오에서만 제외, 멤버 표 등은 유지 — `notExcludedMember(alias, { duo: true })`).
- 조회 기간은 URL `?from=YYYY-MM-DD&to=YYYY-MM-DD` (KST, 양 끝 포함, 최대 `RETENTION_DAYS`일 — 그보다 오래된 날은 보관 시작일로 당긴다). 파싱/프리셋은 `apps/web/src/lib/period.ts`. `?time=night`이면 매일 KST 20:00~다음날 03:00만 집계(`DateRange.windows`, SQL은 `windowedSeconds`, 일별 그래프는 밤 시작 날짜 기준). 기록은 24시간 그대로.
- "접속이 가장 적은 멤버"는 **음성 시간 적은 순**(같으면 온라인 시간 → 마지막 접속 오래된 순). 20~03시 필터면 그 시간대 음성 시간 기준(`leastActive`).
- 개요의 **"멤버별 활동" 표(모바일 카드 포함)는 모든 계정에서 음성 시간과 마지막 접속만** 표시한다(온라인 시간·주 게임 없음, 정렬도 두 가지, 2026-12-23 사용자 요청). 개요 전용 계정에는 표 위에 멤버 검색(이름·아이디·초성)이 있어 입력하는 대로 표가 걸러지고(순위는 전체 기준 유지), 누르면 평소처럼 계정 정보 팝업이 뜬다. 이 계정에서는 멤버별 활동이 맨 위(첫 섹션)이고, 표는 10명 높이로 고정해 안에서 스크롤한다(모바일 카드는 화면 높이 70%). 접속 적은 멤버 목록과 멤버 상세의 온라인 시간은 그대로 둔다.
- 일 단위 집계는 Asia/Seoul 자정 기준.
- 목데이터 집계(`mock.ts`)와 SQL(`queries.ts`)은 같은 규칙을 따라야 한다. 한쪽을 바꾸면 다른 쪽도 맞춘다.
- DB는 Supabase. 봇·마이그레이션은 **Session pooler(:5432)**, Vercel 대시보드는 **Transaction pooler(:6543)** 주소를 쓴다(둘 다 `?sslmode=require`). 6543이면 `client.ts`가 prepared statement를 자동으로 끈다.
- Supabase는 public 테이블을 REST API로 자동 공개하므로 **새 테이블을 만들면 RLS를 켜는 마이그레이션을 같이 추가**한다(`0004_enable_rls.sql` 참고, 정책 없음 = API 차단, 앱은 postgres 계정이라 영향 없음).
- raw `sql` 파라미터에 `Date`를 그대로 넘기지 말 것(postgres.js가 직렬화 못 함) → `iso()` 사용. 타임스탬프는 epoch ms로 받아 `new Date()`로 변환.

## 인증

- 관리자 1명, ID/PW는 환경 변수 `ADMIN_ID` / `ADMIN_PASSWORD` (공개 저장소라 코드·커밋에 넣지 않는다. 로컬은 `apps/web/.env.local`).
- **제한 계정**: `VIEWER_ID` / `VIEWER_PASSWORD` / `VIEWER_SHOW_USER_ID`(디스코드 유저 ID)를 설정하면 두 번째 계정이 생긴다. 이 계정에서만 그 멤버의 통계 제외(`stats_excluded_members`·닉네임 태그)를 풀어 멤버 목록·집계에 함께 보인다(`getRepository()`가 세션 역할을 보고 쿼리의 `show` 인자로 넘김, `notExcludedMember(alias, { show })`). 관리자 계정은 그대로 제외. `DATA_SOURCE=db`일 때만 동작(목데이터는 차이 없음). 세션 토큰 버전 `v1` = 관리자, `v2` = 제한 계정. 값은 코드·커밋에 넣지 않는다.
- **개요 전용 계정**: `GUEST_ID` / `GUEST_PASSWORD`를 설정하면 세 번째 계정(세션 토큰 버전 `v3`, 역할 `guest`)이 생긴다. **개요(`/`)·끼리끼리 타이머(`/pair-timer`, 보기·등록만, 2026-12-23 사용자 요청)·탈퇴 유저(`/departed`, 계정정보·퇴출 복사 버튼 포함, 2026-11-17 사용자 요청)·회의록(`/policy`) 화면만** 볼 수 있다. 상단 탭 메뉴는 이 네 개만 보이고 멤버 검색(MemberPicker)은 숨기며, 개요 안의 멤버 이름은 상세 링크 대신 **누르면 계정 정보(롤·스팀·배그·로블록스 ID) 팝업이 뜨고 그 안에서 수정**할 수 있다(`MemberLink`의 `linked=false` → `MemberAccountPopup`, `GET/PUT /api/member-accounts`, DB 모드 전용. 멤버 선택 `?member=`은 여전히 무시). 멤버 상세를 포함한 다른 주소로 가면 `proxy.ts`와 각 페이지의 `requireFullAccess()`가 개요로 돌려보낸다. 통계 제외 규칙은 관리자와 같고, 멤버 정보 업데이트 API는 제한 계정(viewer)과 개요 전용 계정만 쓸 수 있고(관리자는 403), 개요 전용 계정에는 탈퇴 유저 화면의 "멤버 정보 업데이트" 버튼으로만 노출된다(2026-11-17 사용자 요청). **개요 외 새 페이지를 만들면 `requireSession()` 대신 `requireFullAccess()`를 쓴다.** 값은 코드·커밋에 넣지 않는다.
- 로그인 성공 시 HMAC 서명 세션 쿠키(`gbti_session`, httpOnly, 1일 — `SESSION_MAX_AGE_SECONDS`). 서명 키는 ID/PW(+선택 `AUTH_SECRET`)에서 만들므로 비밀번호를 바꾸면 기존 세션이 끊긴다.
- `src/proxy.ts`(Next 16의 middleware)가 비로그인 요청을 `/login?next=...`로 보내고, 각 페이지도 `requireSession()`으로 한 번 더 확인한다. 새 페이지를 만들면 `requireSession()`을 꼭 넣는다.

## 명령

- `npm run dev` — 대시보드 (apps/web). 포트 지정은 `cd apps/web && npx next dev --port 3100`
- `npm run bot` — 디스코드 봇 실행 (`apps/bot/.env`에 DISCORD_TOKEN / DISCORD_GUILD_ID / DATABASE_URL)
- 봇 서버(Google Cloud e2-micro, Ubuntu): 설치 `bash <(curl -fsSL https://raw.githubusercontent.com/Jshtoc/gbti_admin/main/deploy/bot/install.sh)`, 업데이트 `bash /opt/gbti_admin/deploy/bot/update.sh`, 로그 `sudo journalctl -u gbti-bot -f`. systemd 서비스 `gbti-bot`(자동 재시작). **봇은 반드시 한 곳에서만 실행**(두 개가 돌면 기록이 중복된다).
- `npm run typecheck`
- `npm run db:generate` — 스키마 변경 후 마이그레이션 생성 / `npm run db:migrate` — 적용 (앱 시작 시 자동 실행하지 않는다)

## 디자인 규칙

- UI/페이지/컴포넌트를 새로 만들거나 리디자인할 때는 반드시 `.claude/skills/dark-editorial-design` 스킬을 먼저 로드하고 그 토큰·타이포·컴포넌트 패턴을 따른다.
- 원본 레퍼런스 구현: `C:\Users\admin\gbti_manual\index.html`
- 어드민처럼 데이터 밀도가 높은 화면은 스킬의 톤(컬러 토큰, 폰트, 옅은 보더, 절제된 모션)은 유지하되, 좁은 680px 단일 컬럼·마퀴·스크롤 리빌 같은 랜딩용 장치는 화면 성격에 맞게 조정한다. (현재 컨테이너 1180px)
- **숫자는 배민 주아체(Google Fonts `Jua`, `--font-num`)** 로 표시한다. KPI 값, 그래프 축/툴팁, 표 숫자 칸, 순위 등. Syne은 숫자 폭이 들쑥날쑥해서 숫자에 쓰지 않는다. Jua는 400 단일 굵기.
- **개요 전용 계정(guest)만 PC 화면이 다르다**(2026-12-23 사용자 요청): 1024px 이상에서 상단 헤더 대신 왼쪽 고정 메뉴(`GuestSidebar`)와 넓은 본문. 개요는 1400px 이상에서 한 화면 높이 보드(멤버 표 + 온라인인데 음성방에 없는 멤버 + 접속 적은 멤버, 칸 안에서 스크롤, 요약 지표 칸은 모바일 포함 이 계정에는 없음), 1720px 이상이면 세 칸을 나란히 둔다. `body[data-shell='guest']`로 구분하므로 이 계정용 스타일은 반드시 그 아래(또는 `.board` 안)로 한정하고, 관리자·제한 계정과 모바일은 기존 레이아웃을 유지한다. 메뉴 항목은 `lib/menu.ts`.
- **PC 레이아웃은 고정**, 모바일은 `@media (max-width: 640px)` 안에서만 따로 잡는다. 모바일에선 고정 폭(표 min-width 등)을 풀고 카드형으로 바꿔도 된다 (예: 멤버 표 → 카드 목록, 일별 그래프 → 막대 최소 8px 가로 스크롤).
