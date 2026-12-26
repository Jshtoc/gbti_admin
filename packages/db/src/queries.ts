import { sql, type SQL } from 'drizzle-orm';

import { getDb } from './client';
import { FIRST_JOIN_DAY_START_HOUR, FIRST_JOIN_DAYS } from './firstJoin';
import { EXCLUDED_NAME_TAGS } from './memberFilter';
import { PAIR_TIMER_DAYS } from './pairTimer';
import { RETENTION_DAYS } from './retention';
import { EXCLUDED_VOICE_CHANNEL_KEYWORDS } from './roomCategory';
import { joinTeamMarks, parseTeamMarks, type TeamMark } from './team';
import type {
  AddPairTimerResult,
  CoPlayPair,
  DailyVoice,
  DateRange,
  DepartedMember,
  GameTime,
  MemberAccount,
  MemberAccountRow,
  MemberActivity,
  MemberAvgJoin,
  MemberIdle,
  MemberLastVoice,
  MemberListItem,
  OffControlEntry,
  OnlineOutsideVoice,
  PairTime,
  PairTimer,
  PairTimerViolation,
  PartnerTime,
  Team,
  VoiceSessionGroup,
} from './types';

const TZ = 'Asia/Seoul';

/**
 * 통계에서 빼는 멤버가 아닌 조건. alias = members 테이블 별칭
 * - 닉네임에 [게스트]·[부계정] 태그가 있는 멤버
 * - stats_excluded_members 에 지정된 계정 (scope = all, duo 면 듀오 집계에서만 제외)
 * show 를 주면 그 멤버는 제외 규칙과 관계없이 포함한다.
 */
function notExcludedMember(alias: string, { duo = false, show }: { duo?: boolean; show?: string } = {}): SQL {
  const m = sql.raw(alias);
  const byTag = EXCLUDED_NAME_TAGS.map((tag) => sql`position(${tag} in ${m}.display_name) = 0`);
  const scopes = duo ? sql`('all', 'duo')` : sql`('all')`;
  const byAccount = sql`not exists (
    select 1 from stats_excluded_members x
    where x.guild_id = ${m}.guild_id and x.user_id = ${m}.user_id and x.scope in ${scopes}
  )`;
  const counted = sql.join([...byTag, byAccount], sql` and `);
  // show = 이 계정에게만 제외를 풀어 보여줄 멤버 (제한 계정용)
  return show ? sql`(${counted} or ${m}.user_id = ${show})` : counted;
}

/** 음성 시간에서 빼는 채널(음성방생성 등)이 아닌 조건. alias = voice_sessions 테이블 별칭 */
function notExcludedChannel(alias: string): SQL {
  const v = sql.raw(alias);
  return sql.join(
    EXCLUDED_VOICE_CHANNEL_KEYWORDS.map((keyword) => sql`position(${keyword} in ${v}.channel_name) = 0`),
    sql` and `,
  );
}

/** drizzle의 raw sql 파라미터로는 postgres.js가 Date를 직렬화하지 않으므로 ISO 문자열로 넘긴다. */
const iso = (date: Date) => date.toISOString();

/** 진행 중인 구간(ended_at null)은 현재 시각까지로 본다. */
const endOf = (alias: string) => sql.raw(`coalesce(${alias}.ended_at, now())`);

/** 집계 대상 구간들. windows 가 없으면 기간 전체가 구간 하나 */
const windowsOf = (range: DateRange) => range.windows ?? [range];

/**
 * 구간 [start, end) 가 집계 구간들과 겹치는 길이(초)의 합. 겹치지 않으면 0.
 * (시간대 필터가 없으면 구간 하나라 기존과 같은 결과)
 */
function windowedSeconds(start: SQL, end: SQL, range: DateRange): SQL {
  const parts = windowsOf(range).map(
    (w) => sql`greatest(0, extract(epoch from
      least(${end}, ${iso(w.to)}::timestamptz) - greatest(${start}, ${iso(w.from)}::timestamptz)))`,
  );
  return parts.length > 0 ? sql`(${sql.join(parts, sql` + `)})` : sql`0`;
}

/** 구간 [alias.started_at, alias.ended_at) 의 집계 대상 길이(초) */
function clippedSeconds(alias: string, range: DateRange): SQL {
  return windowedSeconds(sql`${sql.raw(alias)}.started_at`, endOf(alias), range);
}

/** 두 세션 a, b 가 함께 있던 시간(교집합)의 집계 대상 길이(초) */
function sharedSeconds(a: string, b: string, range: DateRange): SQL {
  return windowedSeconds(
    sql`greatest(${sql.raw(a)}.started_at, ${sql.raw(b)}.started_at)`,
    sql`least(${endOf(a)}, ${endOf(b)})`,
    range,
  );
}

/** alias 구간이 range와 겹치는 조건 */
function overlapsRange(alias: string, range: DateRange): SQL {
  return sql`${sql.raw(alias)}.started_at < ${iso(range.to)}::timestamptz
    and ${endOf(alias)} > ${iso(range.from)}::timestamptz`;
}

/** 멤버별 활동 요약 (음성/온라인 시간, 가장 많이 한 게임) */
export async function getMemberActivity(
  guildId: string,
  range: DateRange,
  show?: string,
): Promise<MemberActivity[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    last_seen_ms: number | null;
    voice_seconds: number;
    online_seconds: number;
    top_game: string | null;
  }>(sql`
    with voice as (
      select v.user_id, sum(${clippedSeconds('v', range)}) as s
      from voice_sessions v
      where v.guild_id = ${guildId} and ${overlapsRange('v', range)} and ${notExcludedChannel('v')}
      group by v.user_id
    ),
    online as (
      select p.user_id, sum(${clippedSeconds('p', range)}) as s
      from presence_sessions p
      where p.guild_id = ${guildId} and ${overlapsRange('p', range)}
      group by p.user_id
    ),
    game_totals as (
      select a.user_id, a.activity_name, sum(${clippedSeconds('a', range)}) as s
      from activity_sessions a
      where a.guild_id = ${guildId} and ${overlapsRange('a', range)}
      group by a.user_id, a.activity_name
    ),
    top_game as (
      select distinct on (user_id) user_id, activity_name
      from game_totals
      order by user_id, s desc
    )
    select m.user_id, m.username, m.display_name, m.avatar_url,
      (extract(epoch from m.last_seen_at) * 1000)::float8 as last_seen_ms,
      coalesce(voice.s, 0)::float8 as voice_seconds,
      coalesce(online.s, 0)::float8 as online_seconds,
      top_game.activity_name as top_game
    from members m
    left join voice on voice.user_id = m.user_id
    left join online on online.user_id = m.user_id
    left join top_game on top_game.user_id = m.user_id
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    lastSeenAt: r.last_seen_ms === null ? null : new Date(r.last_seen_ms),
    voiceSeconds: r.voice_seconds,
    onlineSeconds: r.online_seconds,
    topGame: r.top_game,
  }));
}

/**
 * 멤버별 음성 시간과 그중 잠수(마이크 끈) 시간. 음성방생성 같은 대기 채널은 음성 시간과 같이 뺀다.
 * 잠수 시간 = 마이크 끈 구간과 음성 세션의 겹침 (둘 다 유저당 겹치지 않는 구간이라 중복 집계 없음).
 */
export async function getMemberIdle(guildId: string, range: DateRange, show?: string): Promise<MemberIdle[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    voice_seconds: number;
    idle_seconds: number;
  }>(sql`
    with voice as (
      select v.user_id, sum(${clippedSeconds('v', range)}) as s
      from voice_sessions v
      where v.guild_id = ${guildId} and ${overlapsRange('v', range)} and ${notExcludedChannel('v')}
      group by v.user_id
    ),
    idle as (
      select mu.user_id, sum(${sharedSeconds('mu', 'v', range)}) as s
      from voice_mute_sessions mu
      join voice_sessions v
        on v.guild_id = mu.guild_id
       and v.user_id = mu.user_id
       and v.started_at < ${endOf('mu')}
       and mu.started_at < ${endOf('v')}
      where mu.guild_id = ${guildId}
        and ${overlapsRange('mu', range)}
        and ${overlapsRange('v', range)}
        and ${notExcludedChannel('v')}
      group by mu.user_id
    )
    select m.user_id, m.username, m.display_name, m.avatar_url,
      coalesce(voice.s, 0)::float8 as voice_seconds,
      coalesce(idle.s, 0)::float8 as idle_seconds
    from members m
    left join voice on voice.user_id = m.user_id
    left join idle on idle.user_id = m.user_id
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    voiceSeconds: r.voice_seconds,
    // 반올림 오차로 음성 시간을 넘지 않게
    idleSeconds: Math.min(r.idle_seconds, r.voice_seconds),
  }));
}

/**
 * 같은 음성 채널에 함께 있던 시간 기준 듀오 랭킹.
 * 두 세션 구간의 교집합을 다시 range로 잘라 합산한다.
 */
export async function getCoPlayPairs(
  guildId: string,
  range: DateRange,
  limit = 10,
  show?: string,
): Promise<CoPlayPair[]> {
  const rows = await getDb().execute<{
    a_id: string;
    a_name: string;
    a_avatar: string | null;
    b_id: string;
    b_name: string;
    b_avatar: string | null;
    seconds: number;
  }>(sql`
    with pairs as materialized (
      select a.user_id as a_id, b.user_id as b_id,
        sum(${sharedSeconds('a', 'b', range)}) as seconds
      from voice_sessions a
      join voice_sessions b
        on b.guild_id = a.guild_id
       and b.channel_id = a.channel_id
       and a.user_id < b.user_id
       and a.started_at < ${endOf('b')}
       and b.started_at < ${endOf('a')}
      where a.guild_id = ${guildId}
        and ${overlapsRange('a', range)}
        and ${overlapsRange('b', range)}
      group by a.user_id, b.user_id
    )
    select p.a_id, ma.display_name as a_name, ma.avatar_url as a_avatar,
      p.b_id, mb.display_name as b_name, mb.avatar_url as b_avatar,
      p.seconds::float8 as seconds
    from pairs p
    join members ma on ma.guild_id = ${guildId} and ma.user_id = p.a_id and ${notExcludedMember('ma', { duo: true, show })}
    join members mb on mb.guild_id = ${guildId} and mb.user_id = p.b_id and ${notExcludedMember('mb', { duo: true, show })}
    where p.seconds > 0
    order by p.seconds desc
    limit ${limit}
  `);

  return rows.map((r) => ({
    a: { userId: r.a_id, displayName: r.a_name, avatarUrl: r.a_avatar },
    b: { userId: r.b_id, displayName: r.b_name, avatarUrl: r.b_avatar },
    seconds: r.seconds,
  }));
}

/** 특정 멤버와 가장 오래 같이 있던 상대 */
export async function getPartners(
  guildId: string,
  userId: string,
  range: DateRange,
  limit = 5,
  show?: string,
): Promise<PartnerTime[]> {
  const rows = await getDb().execute<{
    partner_id: string;
    display_name: string;
    avatar_url: string | null;
    seconds: number;
  }>(sql`
    with partners as materialized (
      select b.user_id as partner_id,
        sum(${sharedSeconds('a', 'b', range)}) as seconds
      from voice_sessions a
      join voice_sessions b
        on b.guild_id = a.guild_id
       and b.channel_id = a.channel_id
       and b.user_id <> a.user_id
       and a.started_at < ${endOf('b')}
       and b.started_at < ${endOf('a')}
      where a.guild_id = ${guildId}
        and a.user_id = ${userId}
        and ${overlapsRange('a', range)}
        and ${overlapsRange('b', range)}
      group by b.user_id
    )
    select p.partner_id, m.display_name, m.avatar_url, p.seconds::float8 as seconds
    from partners p
    join members m on m.guild_id = ${guildId} and m.user_id = p.partner_id and ${notExcludedMember('m', { duo: true, show })}
    join members me on me.guild_id = ${guildId} and me.user_id = ${userId} and ${notExcludedMember('me', { duo: true, show })}
    where p.seconds > 0
    order by p.seconds desc
    limit ${limit}
  `);

  return rows.map((r) => ({
    partner: { userId: r.partner_id, displayName: r.display_name, avatarUrl: r.avatar_url },
    seconds: r.seconds,
  }));
}

/** 두 멤버가 같은 음성 채널에 함께 있던 시간. 둘 중 하나라도 없거나 듀오 집계 제외 대상이면 null */
export async function getPairTime(
  guildId: string,
  aId: string,
  bId: string,
  range: DateRange,
  show?: string,
): Promise<PairTime | null> {
  const members = await getDb().execute<{ user_id: string; display_name: string; avatar_url: string | null }>(sql`
    select m.user_id, m.display_name, m.avatar_url
    from members m
    where m.guild_id = ${guildId} and m.user_id in (${aId}, ${bId}) and ${notExcludedMember('m', { duo: true, show })}
  `);
  const a = members.find((m) => m.user_id === aId);
  const b = members.find((m) => m.user_id === bId);
  if (!a || !b) return null;

  const [row] = await getDb().execute<{ seconds: number }>(sql`
    select coalesce(sum(${sharedSeconds('a', 'b', range)}), 0)::float8 as seconds
    from voice_sessions a
    join voice_sessions b
      on b.guild_id = a.guild_id
     and b.channel_id = a.channel_id
     and a.started_at < ${endOf('b')}
     and b.started_at < ${endOf('a')}
    where a.guild_id = ${guildId}
      and a.user_id = ${aId}
      and b.user_id = ${bId}
      and ${overlapsRange('a', range)}
      and ${overlapsRange('b', range)}
  `);

  const ref = (m: typeof a) => ({ userId: m.user_id, displayName: m.display_name, avatarUrl: m.avatar_url });
  const voice = await getDb().execute<{ user_id: string; seconds: number }>(sql`
    select v.user_id, coalesce(sum(${clippedSeconds('v', range)}), 0)::float8 as seconds
    from voice_sessions v
    where v.guild_id = ${guildId} and v.user_id in (${aId}, ${bId})
      and ${overlapsRange('v', range)} and ${notExcludedChannel('v')}
    group by v.user_id
  `);
  const voiceOf = (id: string) => voice.find((v) => v.user_id === id)?.seconds ?? 0;

  return {
    a: ref(a),
    b: ref(b),
    seconds: row?.seconds ?? 0,
    aVoiceSeconds: voiceOf(aId),
    bVoiceSeconds: voiceOf(bId),
  };
}

/**
 * 일별 음성 체류 시간 합계. 기본은 Asia/Seoul 자정 기준 하루,
 * 시간대 필터(range.windows)가 있으면 구간 하나를 하루로 본다. userId를 주면 해당 멤버만.
 */
export async function getDailyVoice(
  guildId: string,
  range: DateRange,
  userId?: string,
): Promise<DailyVoice[]> {
  const userFilter = userId ? sql`and v.user_id = ${userId}` : sql``;
  const days = range.windows
    ? range.windows.length > 0
      ? sql`select * from (values ${sql.join(
          range.windows.map(
            (w) => sql`((${iso(w.from)}::timestamptz at time zone ${TZ})::date, ${iso(w.from)}::timestamptz, ${iso(w.to)}::timestamptz)`,
          ),
          sql`, `,
        )}) as w(day, ds, de)`
      : sql`select null::date as day, null::timestamptz as ds, null::timestamptz as de where false`
    : sql`select gs::date as day,
        (gs::date::timestamp at time zone ${TZ}) as ds,
        ((gs::date + 1)::timestamp at time zone ${TZ}) as de
      from generate_series(
        (${iso(range.from)}::timestamptz at time zone ${TZ})::date,
        ((${iso(range.to)}::timestamptz - interval '1 microsecond') at time zone ${TZ})::date,
        interval '1 day'
      ) gs`;
  const rows = await getDb().execute<{ day: string; seconds: number }>(sql`
    with days as (
      ${days}
    )
    select to_char(d.day, 'YYYY-MM-DD') as day,
      coalesce(sum(greatest(0, extract(epoch from
        least(${endOf('v')}, d.de) - greatest(v.started_at, d.ds))))
        -- greatest/least는 NULL을 무시하므로 매칭 안 된 LEFT JOIN 행은 제외해야 한다
        filter (where v.id is not null), 0)::float8 as seconds
    from days d
    left join voice_sessions v
      on v.guild_id = ${guildId}
     and v.started_at < d.de
     and ${endOf('v')} > d.ds
     and ${notExcludedChannel('v')}
     ${userFilter}
    group by d.day
    order by d.day
  `);

  return rows.map((r) => ({ day: r.day, seconds: r.seconds }));
}

/** 멤버의 게임별 플레이 시간 */
export async function getGameTimes(
  guildId: string,
  userId: string,
  range: DateRange,
): Promise<GameTime[]> {
  const rows = await getDb().execute<{ activity_name: string; seconds: number }>(sql`
    select a.activity_name, sum(${clippedSeconds('a', range)})::float8 as seconds
    from activity_sessions a
    where a.guild_id = ${guildId} and a.user_id = ${userId} and ${overlapsRange('a', range)}
    group by a.activity_name
    order by seconds desc
  `);

  return rows.map((r) => ({ activityName: r.activity_name, seconds: r.seconds }));
}

/** 멤버의 음성 세션을 채널 이름(방제목)별로 묶은 것. 최근에 들어간 순 */
export async function getVoiceSessionGroups(
  guildId: string,
  userId: string,
  range: DateRange,
  limit = 8,
): Promise<VoiceSessionGroup[]> {
  const rows = await getDb().execute<{
    channel_name: string;
    count: number;
    seconds: number;
    last_ms: number;
    live: boolean;
  }>(sql`
    select v.channel_name, count(*)::int as count,
      sum(${clippedSeconds('v', range)})::float8 as seconds,
      (extract(epoch from max(v.started_at)) * 1000)::float8 as last_ms,
      bool_or(v.ended_at is null) as live
    from voice_sessions v
    where v.guild_id = ${guildId} and v.user_id = ${userId}
      and ${overlapsRange('v', range)}
      and ${clippedSeconds('v', range)} > 0
      and ${notExcludedChannel('v')}
    group by v.channel_name
    order by max(v.started_at) desc
    limit ${limit}
  `);

  return rows.map((r) => ({
    channelName: r.channel_name,
    count: r.count,
    seconds: r.seconds,
    lastStartedAt: new Date(r.last_ms),
    live: r.live,
  }));
}

/**
 * 멤버별 마지막 음성방 퇴장 시각 (보관 기간 안 기록 기준). 음성방생성 같은 대기 채널은 제외.
 * 진행 중인 세션이 있으면 inVoice = true.
 */
export async function getLastVoiceExits(guildId: string, show?: string): Promise<MemberLastVoice[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    left_ms: number | null;
    in_voice: boolean | null;
    channel_name: string | null;
  }>(sql`
    select m.user_id, m.username, m.display_name, m.avatar_url,
      (extract(epoch from last.ended_at) * 1000)::float8 as left_ms,
      (last.id is not null and last.ended_at is null) as in_voice,
      last.channel_name
    from members m
    left join lateral (
      select v.id, v.ended_at, v.channel_name
      from voice_sessions v
      where v.guild_id = m.guild_id and v.user_id = m.user_id and ${notExcludedChannel('v')}
      order by v.ended_at desc nulls first, v.started_at desc
      limit 1
    ) last on true
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    lastLeftAt: r.left_ms === null ? null : new Date(r.left_ms),
    inVoice: r.in_voice === true,
    lastChannelName: r.channel_name,
  }));
}

/**
 * 지금 디스코드 온라인(online/idle/dnd)인데 음성방에 없는 멤버. 진행 중인 온라인 구간이 있고
 * 진행 중인 음성 세션이 없는 현재 멤버 (음성방생성 같은 대기 채널도 음성방으로 본다).
 * 온라인 상태 → 이름 순.
 */
export async function getOnlineOutsideVoice(guildId: string, show?: string): Promise<OnlineOutsideVoice[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    status: 'online' | 'idle' | 'dnd';
    left_ms: number | null;
    game: string | null;
  }>(sql`
    select m.user_id, m.username, m.display_name, m.avatar_url, p.status,
      (select (extract(epoch from max(lv.ended_at)) * 1000)::float8 from voice_sessions lv
        where lv.guild_id = m.guild_id and lv.user_id = m.user_id and ${notExcludedChannel('lv')}) as left_ms,
      (select string_agg(distinct a.activity_name, ', ') from activity_sessions a
        where a.guild_id = m.guild_id and a.user_id = m.user_id and a.ended_at is null) as game
    from presence_sessions p
    join members m on m.guild_id = p.guild_id and m.user_id = p.user_id
    where p.guild_id = ${guildId} and p.ended_at is null
      and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
      and not exists (
        select 1 from voice_sessions v
        where v.guild_id = p.guild_id and v.user_id = p.user_id and v.ended_at is null
      )
    order by case p.status when 'online' then 0 when 'idle' then 1 else 2 end, m.display_name
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    status: r.status,
    lastVoiceLeftAt: r.left_ms === null ? null : new Date(r.left_ms),
    game: r.game,
  }));
}

/**
 * 멤버별 최근 FIRST_JOIN_DAYS일 평균 첫 음성방 입장 시각. 하루는 KST 06:00 기준(firstJoin.ts),
 * 그날 가장 먼저 시작한 세션의 시작 시각을 평균낸다. 음성방생성 같은 대기 채널은 제외.
 */
export async function getAverageFirstJoins(guildId: string, show?: string): Promise<MemberAvgJoin[]> {
  const shift = `${FIRST_JOIN_DAY_START_HOUR} hours`;
  const span = `${FIRST_JOIN_DAYS - 1} days`;
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    avg_offset: number | null;
    days: number;
  }>(sql`
    select m.user_id, m.username, m.display_name, m.avatar_url,
      f.avg_offset::float8 as avg_offset, coalesce(f.days, 0)::int as days
    from members m
    left join lateral (
      select avg(d.first_offset) as avg_offset, count(*) as days
      from (
        select min(extract(epoch from s.shifted - date_trunc('day', s.shifted))) as first_offset
        from (
          select (v.started_at at time zone ${TZ}) - ${shift}::interval as shifted
          from voice_sessions v
          where v.guild_id = m.guild_id and v.user_id = m.user_id and ${notExcludedChannel('v')}
        ) s
        where s.shifted >= date_trunc('day', (now() at time zone ${TZ}) - ${shift}::interval) - ${span}::interval
        group by date_trunc('day', s.shifted)
      ) d
    ) f on true
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    // 06:00 기준 오프셋 → KST 하루 중 시각
    avgSecondOfDay: r.avg_offset === null ? null : Math.round(r.avg_offset + FIRST_JOIN_DAY_START_HOUR * 3600) % 86400,
    days: r.days,
  }));
}

/** 현재 서버에 있는 (봇 아닌) 멤버 목록. 멤버 검색/선택용 가벼운 조회 */
export async function getMembers(guildId: string, show?: string): Promise<MemberListItem[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
  }>(sql`
    select m.user_id, m.username, m.display_name, m.avatar_url
    from members m
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
    order by m.display_name
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
  }));
}

/**
 * 온라인 상태가 아닌데 음성방에 있거나 채팅을 친 기록 (보관 기간 안, offline_activity_events).
 * 날짜·시(KST)·멤버·종류별로 묶고, 최근 날짜·시간부터 정렬한다.
 */
export async function getOffControlEntries(guildId: string, show?: string): Promise<OffControlEntry[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    day: string;
    hour: number;
    source: 'voice' | 'message';
  }>(sql`
    select distinct m.user_id, m.username, m.display_name, m.avatar_url,
      to_char(e.occurred_at at time zone ${TZ}, 'YYYY-MM-DD') as day,
      extract(hour from e.occurred_at at time zone ${TZ})::int as hour,
      e.source
    from offline_activity_events e
    join members m on m.guild_id = e.guild_id and m.user_id = e.user_id
    where e.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
    order by day desc, hour desc, m.display_name
  `);

  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    day: r.day,
    hour: r.hour,
    source: r.source,
  }));
}

/** 멤버의 게임 계정 정보 (member_accounts). 기록이 없으면 전부 빈 문자열 */
export async function getMemberAccount(guildId: string, userId: string): Promise<MemberAccount> {
  const rows = await getDb().execute<{
    lol_id: string;
    steam_id: string;
    pubg_id: string;
    roblox_id: string;
  }>(sql`
    select lol_id, steam_id, pubg_id, roblox_id
    from member_accounts
    where guild_id = ${guildId} and user_id = ${userId}
  `);
  const r = rows[0];
  return {
    lolId: r?.lol_id ?? '',
    steamId: r?.steam_id ?? '',
    pubgId: r?.pubg_id ?? '',
    robloxId: r?.roblox_id ?? '',
  };
}

/** 현재 서버의 사람 멤버와 계정 정보 (통계 제외 멤버는 뺌, show 멤버는 포함). TXT 내보내기·가져오기용 */
export async function getAllMemberAccounts(guildId: string, show?: string): Promise<MemberAccountRow[]> {
  const rows = await getDb().execute<{
    user_id: string;
    display_name: string;
    lol_id: string | null;
    steam_id: string | null;
    pubg_id: string | null;
    roblox_id: string | null;
  }>(sql`
    select m.user_id, m.display_name, a.lol_id, a.steam_id, a.pubg_id, a.roblox_id
    from members m
    left join member_accounts a on a.guild_id = m.guild_id and a.user_id = m.user_id
    where m.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
    order by m.display_name
  `);
  return rows.map((r) => ({
    userId: r.user_id,
    displayName: r.display_name,
    lolId: r.lol_id ?? '',
    steamId: r.steam_id ?? '',
    pubgId: r.pubg_id ?? '',
    robloxId: r.roblox_id ?? '',
  }));
}

/**
 * 계정 정보를 멤버별로 반영한다 (없으면 만든다). 비어 있는 값은 기존 값을 그대로 둔다.
 * 한 트랜잭션이라 중간에 실패하면 전부 취소
 */
export async function mergeMemberAccounts(
  guildId: string,
  items: { userId: string; lolId: string; steamId: string; pubgId: string; robloxId: string }[],
): Promise<void> {
  if (items.length === 0) return;
  await getDb().transaction(async (tx) => {
    for (const it of items) {
      await tx.execute(sql`
        insert into member_accounts (guild_id, user_id, lol_id, steam_id, pubg_id, roblox_id, updated_at)
        values (${guildId}, ${it.userId}, ${it.lolId}, ${it.steamId}, ${it.pubgId}, ${it.robloxId}, now())
        on conflict (guild_id, user_id) do update
          set lol_id = coalesce(nullif(excluded.lol_id, ''), member_accounts.lol_id),
              steam_id = coalesce(nullif(excluded.steam_id, ''), member_accounts.steam_id),
              pubg_id = coalesce(nullif(excluded.pubg_id, ''), member_accounts.pubg_id),
              roblox_id = coalesce(nullif(excluded.roblox_id, ''), member_accounts.roblox_id),
              updated_at = now()
      `);
    }
  });
}

/**
 * 한 멤버의 계정 정보를 직접 수정한다 (빈 값도 그대로 저장해 지울 수 있다 — mergeMemberAccounts와 다름).
 * 서버에 기록된 멤버(현재·탈퇴 모두)만 가능하며, 없으면 false.
 */
export async function setMemberAccount(
  guildId: string,
  userId: string,
  ids: { lolId: string; steamId: string; pubgId: string; robloxId: string },
): Promise<boolean> {
  const rows = await getDb().execute<{ user_id: string }>(sql`
    insert into member_accounts (guild_id, user_id, lol_id, steam_id, pubg_id, roblox_id, updated_at)
    select m.guild_id, m.user_id, ${ids.lolId}, ${ids.steamId}, ${ids.pubgId}, ${ids.robloxId}, now()
    from members m
    where m.guild_id = ${guildId} and m.user_id = ${userId} and not m.is_bot
    on conflict (guild_id, user_id) do update
      set lol_id = excluded.lol_id,
          steam_id = excluded.steam_id,
          pubg_id = excluded.pubg_id,
          roblox_id = excluded.roblox_id,
          updated_at = now()
    returning user_id
  `);
  return rows.length > 0;
}

/**
 * 서버를 나간 사람 멤버(members.left_at 기록)와 계정 정보, 최근에 나간 순.
 * 다시 들어오면 봇이 left_at을 비우므로 목록에서 빠진다. 게스트·부계정도 나간 기록이라 포함한다.
 */
export async function getDepartedMembers(guildId: string): Promise<DepartedMember[]> {
  const rows = await getDb().execute<{
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    left_at: Date | string;
    lol_id: string | null;
    steam_id: string | null;
    pubg_id: string | null;
    roblox_id: string | null;
  }>(sql`
    select m.user_id, m.username, m.display_name, m.avatar_url, m.left_at,
           a.lol_id, a.steam_id, a.pubg_id, a.roblox_id
    from members m
    left join member_accounts a on a.guild_id = m.guild_id and a.user_id = m.user_id
    where m.guild_id = ${guildId} and m.left_at is not null and not m.is_bot
    order by m.left_at desc, m.display_name
  `);
  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    leftAt: new Date(r.left_at),
    lolId: r.lol_id ?? '',
    steamId: r.steam_id ?? '',
    pubgId: r.pubg_id ?? '',
    robloxId: r.roblox_id ?? '',
  }));
}

/** 끼리끼리 타이머 전체: 격리 중(해제 임박 순) → 해제됨(최근 해제 순). 멤버 기록이 없는 건은 뺀다 */
export async function getPairTimers(guildId: string): Promise<PairTimer[]> {
  const rows = await getDb().execute<{
    id: number | string;
    registered_at: Date | string;
    release_at: Date | string;
    a_id: string;
    a_name: string;
    a_avatar: string | null;
    b_id: string;
    b_name: string;
    b_avatar: string | null;
  }>(sql`
    select t.id, t.registered_at, t.release_at,
      a.user_id as a_id, a.display_name as a_name, a.avatar_url as a_avatar,
      b.user_id as b_id, b.display_name as b_name, b.avatar_url as b_avatar
    from pair_timers t
    join members a on a.guild_id = t.guild_id and a.user_id = t.user_a
    join members b on b.guild_id = t.guild_id and b.user_id = t.user_b
    where t.guild_id = ${guildId}
    order by t.release_at <= now(),
      case when t.release_at > now() then extract(epoch from t.release_at) else -extract(epoch from t.release_at) end,
      t.id desc
  `);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => Number(r.id));
  const vrows = await getDb().execute<{
    timer_id: number | string;
    channel_name: string;
    started_at: Date | string;
    ended_at: Date | string | null;
  }>(sql`
    select v.timer_id, v.channel_name, v.started_at, v.ended_at
    from pair_timer_violations v
    where v.guild_id = ${guildId} and v.timer_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
    order by v.started_at desc
  `);
  const byTimer = new Map<number, PairTimerViolation[]>();
  for (const v of vrows) {
    const list = byTimer.get(Number(v.timer_id)) ?? [];
    list.push({
      channelName: v.channel_name,
      startedAt: new Date(v.started_at),
      endedAt: v.ended_at === null ? null : new Date(v.ended_at),
    });
    byTimer.set(Number(v.timer_id), list);
  }

  return rows.map((r) => ({
    id: Number(r.id),
    a: { userId: r.a_id, displayName: r.a_name, avatarUrl: r.a_avatar },
    b: { userId: r.b_id, displayName: r.b_name, avatarUrl: r.b_avatar },
    registeredAt: new Date(r.registered_at),
    releaseAt: new Date(r.release_at),
    violations: byTimer.get(Number(r.id)) ?? [],
  }));
}

/**
 * 끼리끼리 타이머 위반 기록을 음성 기록에 맞춘다: 격리 기간 [registered_at, release_at) 안에
 * 두 멤버가 같은 음성 채널에 있던 구간(세션 교집합)을 pair_timer_violations에 넣고, 진행 중이던 구간은 끝 시각을 갱신한다.
 * 봇이 1분마다, 웹이 화면을 열 때 부른다. voice_sessions가 남아 있는 기간(보관 기간) 안의 타이머만 본다.
 * 음성방생성 같은 대기 채널은 위반으로 보지 않는다.
 * @returns 새로 생기거나 바뀐 행 수
 */
export async function syncPairTimerViolations(guildId: string): Promise<number> {
  const rows = await getDb().execute<{ id: number | string }>(sql`
    insert into pair_timer_violations (guild_id, timer_id, a_session_id, b_session_id, channel_name, started_at, ended_at)
    select t.guild_id, t.id, a.id, b.id, a.channel_name,
      greatest(a.started_at, b.started_at, t.registered_at),
      case
        when a.ended_at is null and b.ended_at is null and t.release_at > now() then null
        else least(coalesce(a.ended_at, 'infinity'), coalesce(b.ended_at, 'infinity'), t.release_at)
      end
    from pair_timers t
    join voice_sessions a on a.guild_id = t.guild_id and a.user_id = t.user_a
    join voice_sessions b on b.guild_id = t.guild_id and b.user_id = t.user_b and b.channel_id = a.channel_id
    where t.guild_id = ${guildId}
      and t.release_at > now() - make_interval(days => ${RETENTION_DAYS})
      and greatest(a.started_at, b.started_at, t.registered_at)
        < least(coalesce(a.ended_at, now()), coalesce(b.ended_at, now()), t.release_at)
      and ${notExcludedChannel('a')}
    on conflict (timer_id, a_session_id, b_session_id) do update
      set ended_at = excluded.ended_at, channel_name = excluded.channel_name
      where pair_timer_violations.ended_at is distinct from excluded.ended_at
    returning id
  `);
  return rows.length;
}

/**
 * 끼리끼리 타이머 등록: 지금부터 PAIR_TIMER_DAYS일 뒤 해제. 두 멤버 모두 서버에 있는 사람 멤버여야 하고,
 * 같은 두 멤버(순서 무관)가 이미 격리 중이면 등록하지 않는다.
 */
export async function addPairTimer(guildId: string, aId: string, bId: string): Promise<AddPairTimerResult> {
  if (aId === bId) return { status: 'unknown_member' };
  const known = await getDb().execute<{ n: number }>(sql`
    select count(*)::int as n from members m
    where m.guild_id = ${guildId} and m.user_id in (${aId}, ${bId}) and m.left_at is null and not m.is_bot
  `);
  if ((known[0]?.n ?? 0) < 2) return { status: 'unknown_member' };

  const rows = await getDb().execute<{ id: number | string }>(sql`
    insert into pair_timers (guild_id, user_a, user_b, registered_at, release_at)
    select ${guildId}, ${aId}, ${bId}, now(), now() + make_interval(days => ${PAIR_TIMER_DAYS})
    where not exists (
      select 1 from pair_timers t
      where t.guild_id = ${guildId} and t.release_at > now()
        and ((t.user_a = ${aId} and t.user_b = ${bId}) or (t.user_a = ${bId} and t.user_b = ${aId}))
    )
    returning id
  `);
  return rows[0] ? { status: 'ok', id: Number(rows[0].id) } : { status: 'duplicate' };
}

/** 끼리끼리 타이머 삭제 (격리 중이면 취소, 해제됐으면 기록 정리). 없으면 false */
export async function deletePairTimer(guildId: string, id: number): Promise<boolean> {
  const rows = await getDb().execute<{ id: number | string }>(sql`
    delete from pair_timers where guild_id = ${guildId} and id = ${id} returning id
  `);
  return rows.length > 0;
}

/** 멤버 구성 편집기의 팀 목록 (만든 순). 서버를 나간 멤버와 통계 제외 멤버는 빼고 보여준다 */
export async function getTeams(guildId: string, show?: string): Promise<Team[]> {
  const rows = await getDb().execute<{
    id: number | string;
    name: string;
    leader_user_id: string | null;
    user_id: string | null;
    display_name: string | null;
    avatar_url: string | null;
    mark: string | null;
  }>(sql`
    select t.id, t.name, t.leader_user_id, p.user_id, p.display_name, p.avatar_url, p.mark
    from teams t
    left join (
      select tm.team_id, tm.added_at, tm.mark, m.user_id, m.display_name, m.avatar_url
      from team_members tm
      join members m on m.guild_id = tm.guild_id and m.user_id = tm.user_id
      where tm.guild_id = ${guildId} and m.left_at is null and not m.is_bot and ${notExcludedMember('m', { show })}
    ) p on p.team_id = t.id
    where t.guild_id = ${guildId}
    order by t.id, p.added_at, p.user_id
  `);

  const byId = new Map<number, Team>();
  for (const r of rows) {
    const id = Number(r.id);
    const team = byId.get(id) ?? { id, name: r.name, leaderUserId: r.leader_user_id, members: [] };
    byId.set(id, team);
    if (r.user_id) {
      team.members.push({ userId: r.user_id, displayName: r.display_name ?? '', avatarUrl: r.avatar_url, marks: parseTeamMarks(r.mark) });
    }
  }
  return [...byId.values()];
}

export async function createTeam(guildId: string, name: string): Promise<number> {
  const rows = await getDb().execute<{ id: number | string }>(sql`
    insert into teams (guild_id, name) values (${guildId}, ${name}) returning id
  `);
  return Number(rows[0]!.id);
}

/** 팀 이름 변경. 팀이 없으면 false */
export async function renameTeam(guildId: string, id: number, name: string): Promise<boolean> {
  const rows = await getDb().execute(sql`
    update teams set name = ${name} where guild_id = ${guildId} and id = ${id} returning id
  `);
  return rows.length > 0;
}

/** 팀 삭제 (속한 멤버 배정도 같이 지워진다). 팀이 없으면 false */
export async function deleteTeam(guildId: string, id: number): Promise<boolean> {
  const rows = await getDb().execute(sql`
    delete from teams where guild_id = ${guildId} and id = ${id} returning id
  `);
  return rows.length > 0;
}

/** 팀 리더 지정 (기존 리더는 자동으로 바뀐다). null = 리더 해제. 그 팀 멤버가 아니거나 팀이 없으면 false */
export async function setTeamLeader(guildId: string, id: number, userId: string | null): Promise<boolean> {
  const isMember =
    userId === null
      ? sql`true`
      : sql`exists (
          select 1 from team_members tm
          where tm.guild_id = ${guildId} and tm.team_id = ${id} and tm.user_id = ${userId}
        )`;
  const rows = await getDb().execute(sql`
    update teams set leader_user_id = ${userId}
    where guild_id = ${guildId} and id = ${id} and ${isMember}
    returning id
  `);
  return rows.length > 0;
}

/** 멤버들을 팀에 넣는다 (받은 순서대로 끝에 붙는다). 다른 팀에 있었으면 옮기고 그 팀의 리더였으면 해제한다. 팀이 없으면 false */
export async function assignTeamMembers(guildId: string, teamId: number, userIds: string[]): Promise<boolean> {
  if (userIds.length === 0) return true;
  // now()는 트랜잭션 안에서 같은 값이라 순서대로 1µs씩 더해 팀 안 정렬을 유지한다
  const rows = userIds.map((userId, i) => sql`(${guildId}, ${userId}, ${teamId}, now() + ${i}::int * interval '1 microsecond')`);
  return getDb().transaction(async (tx) => {
    const team = await tx.execute(sql`
      select id from teams where guild_id = ${guildId} and id = ${teamId} for share
    `);
    if (team.length === 0) return false;
    await tx.execute(sql`
      insert into team_members (guild_id, user_id, team_id, added_at) values ${sql.join(rows, sql`, `)}
      on conflict (guild_id, user_id) do update set team_id = excluded.team_id, added_at = excluded.added_at
      where team_members.team_id <> excluded.team_id
    `);
    await tx.execute(sql`
      update teams set leader_user_id = null
      where guild_id = ${guildId} and id <> ${teamId}
        and leader_user_id in (${sql.join(userIds.map((userId) => sql`${userId}`), sql`, `)})
    `);
    return true;
  });
}

/** 팀 멤버의 고인물/뉴비 표시를 받은 값으로 바꾼다 (빈 배열 = 모두 해제). 그 팀에 없으면 false */
export async function setTeamMemberMarks(guildId: string, teamId: number, userId: string, marks: TeamMark[]): Promise<boolean> {
  const rows = await getDb().execute(sql`
    update team_members set mark = ${joinTeamMarks(marks)}
    where guild_id = ${guildId} and team_id = ${teamId} and user_id = ${userId}
    returning user_id
  `);
  return rows.length > 0;
}

/** 팀에서 멤버를 뺀다 (리더였으면 해제). 그 팀에 없으면 false */
export async function removeTeamMember(guildId: string, teamId: number, userId: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const rows = await tx.execute(sql`
      delete from team_members
      where guild_id = ${guildId} and team_id = ${teamId} and user_id = ${userId}
      returning user_id
    `);
    if (rows.length === 0) return false;
    await tx.execute(sql`
      update teams set leader_user_id = null
      where guild_id = ${guildId} and id = ${teamId} and leader_user_id = ${userId}
    `);
    return true;
  });
}
