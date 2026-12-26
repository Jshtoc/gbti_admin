import 'server-only';

import type {
  CoPlayPair,
  DailyVoice,
  DateRange,
  GameTime,
  MemberActivity,
  MemberAvgJoin,
  MemberIdle,
  MemberLastVoice,
  OffControlEntry,
  OnlineOutsideVoice,
  MemberRef,
  PairTimer,
  PartnerTime,
  Team,
  VoiceSessionGroup,
} from '@gbti/db';
import { FIRST_JOIN_DAY_START_HOUR, FIRST_JOIN_DAYS } from '@gbti/db/firstJoin';
import { isExcludedFromStats } from '@gbti/db/memberFilter';
import { PAIR_TIMER_DAYS } from '@gbti/db/pairTimer';
import { RETENTION_DAYS } from '@gbti/db/retention';
import { classifyRoom, isExcludedVoiceChannel, type RoomCategoryKind } from '@gbti/db/roomCategory';

import { clippedSeconds, DAY_MS, kstDayKey, kstMidnight } from '../time';
import type { DashboardRepository } from './types';

// ─── 목데이터 정의 ──────────────────────────────────────────────
// 봇이 붙기 전까지 화면을 확인하기 위한 가짜 서버. 시드 고정이라 새로고침해도 결과가 같다.

interface MockChannel {
  id: string;
  /** 세션마다 이 중 하나로 방 제목이 바뀐다 (실제 서버처럼 제목을 자주 바꾸는 상황) */
  titles: string[];
  /** 이 방 멤버들이 하는 게임. null이면 각자 soloGame을 하거나 아무것도 안 함 */
  game: string | null;
  playChance: number;
}

interface MockMember {
  userId: string;
  displayName: string;
  username: string;
  /** 그룹이 플레이할 때 참여할 확률 */
  level: number;
  channels: string[];
  soloGame: string | null;
  /** 디스코드 "활동 상태 표시" 설정. false면 봇이 게임을 알 수 없다 */
  showsActivity: boolean;
  /** 이 일수 이전까지만 활동 (휴면 멤버). null이면 계속 활동 */
  inactiveForDays: number | null;
}

const CHANNELS: MockChannel[] = [
  { id: 'c-lol', titles: ['아브아', '롤 내전', '칼바람 ㄱ'], game: 'League of Legends', playChance: 0.7 },
  { id: 'c-val', titles: ['문어다리교', '발로 5인큐'], game: 'VALORANT', playChance: 0.5 },
  { id: 'c-pubg', titles: ['배그', '치킨 먹자'], game: 'PUBG: BATTLEGROUNDS', playChance: 0.45 },
  { id: 'c-talk', titles: ['새벽 수다', '수다방', '노래방'], game: null, playChance: 0.5 },
  { id: 'c-free', titles: ['할거 없는 사람', '각자 할 거 하는 방', '할하방'], game: null, playChance: 0.45 },
];

const MEMBERS: MockMember[] = [
  { userId: 'u01', displayName: '새벽감성', username: 'dawn_mood', level: 0.92, channels: ['c-lol', 'c-talk', 'c-free'], soloGame: 'Teamfight Tactics', showsActivity: true, inactiveForDays: null },
  { userId: 'u02', displayName: '탑신병자', username: 'topdiff', level: 0.88, channels: ['c-lol'], soloGame: 'League of Legends', showsActivity: true, inactiveForDays: null },
  { userId: 'u03', displayName: '정글차이', username: 'jgl_gap', level: 0.7, channels: ['c-lol', 'c-val'], soloGame: null, showsActivity: false, inactiveForDays: null },
  { userId: 'u04', displayName: '미드or피드', username: 'mid_or_feed', level: 0.6, channels: ['c-lol'], soloGame: 'Teamfight Tactics', showsActivity: true, inactiveForDays: null },
  { userId: 'u05', displayName: '서폿장인', username: 'supp_master', level: 0.55, channels: ['c-lol', 'c-talk'], soloGame: null, showsActivity: true, inactiveForDays: null },
  { userId: 'u06', displayName: '헤드원탭', username: 'hs_onetap', level: 0.6, channels: ['c-val'], soloGame: 'VALORANT', showsActivity: true, inactiveForDays: null },
  { userId: 'u07', displayName: '스파이크', username: 'spike_plant', level: 0.8, channels: ['c-val', 'c-pubg'], soloGame: null, showsActivity: false, inactiveForDays: null },
  { userId: 'u08', displayName: '연막왕', username: 'smoke_king', level: 0.5, channels: ['c-val'], soloGame: 'Counter-Strike 2', showsActivity: false, inactiveForDays: null },
  { userId: 'u09', displayName: '치킨배달', username: 'chicken_dinner', level: 0.78, channels: ['c-pubg'], soloGame: 'PUBG: BATTLEGROUNDS', showsActivity: true, inactiveForDays: null },
  { userId: 'u10', displayName: '파밍중독', username: 'loot_addict', level: 0.66, channels: ['c-pubg', 'c-talk', 'c-free'], soloGame: 'Lost Ark', showsActivity: true, inactiveForDays: null },
  { userId: 'u11', displayName: '자기장러너', username: 'zone_runner', level: 0.45, channels: ['c-pubg'], soloGame: null, showsActivity: true, inactiveForDays: null },
  { userId: 'u12', displayName: '수다쟁이', username: 'chatterbox', level: 0.9, channels: ['c-talk', 'c-free'], soloGame: 'Minecraft', showsActivity: true, inactiveForDays: null },
  { userId: 'u13', displayName: '야근요정', username: 'overtime_fairy', level: 0.35, channels: ['c-talk', 'c-lol', 'c-free'], soloGame: null, showsActivity: false, inactiveForDays: null },
  { userId: 'u14', displayName: '주말전사', username: 'weekend_warrior', level: 0.3, channels: ['c-val', 'c-pubg'], soloGame: 'Apex Legends', showsActivity: false, inactiveForDays: null },
  { userId: 'u15', displayName: '눈팅족', username: 'lurker', level: 0.12, channels: ['c-talk'], soloGame: null, showsActivity: false, inactiveForDays: null },
  { userId: 'u16', displayName: '랭크포기', username: 'rank_quit', level: 0.4, channels: ['c-lol'], soloGame: null, showsActivity: true, inactiveForDays: 12 },
  { userId: 'u17', displayName: '군대간형', username: 'enlisted_bro', level: 0.7, channels: ['c-pubg', 'c-talk'], soloGame: null, showsActivity: true, inactiveForDays: 41 },
  { userId: 'u18', displayName: '잠수함', username: 'submarine', level: 0.08, channels: ['c-val'], soloGame: null, showsActivity: false, inactiveForDays: 26 },
  { userId: 'u19', displayName: '유령회원', username: 'ghost_member', level: 0, channels: [], soloGame: null, showsActivity: false, inactiveForDays: null },
  { userId: 'u20', displayName: '신입생', username: 'freshman', level: 0.5, channels: ['c-talk', 'c-val', 'c-free'], soloGame: 'Overwatch 2', showsActivity: true, inactiveForDays: null },
  // 통계에서 빠져야 하는 계정 (닉네임 태그)
  { userId: 'u21', displayName: '[게스트] 지나가던손님', username: 'guest_visitor', level: 0.6, channels: ['c-lol', 'c-talk'], soloGame: null, showsActivity: true, inactiveForDays: null },
  { userId: 'u22', displayName: '[부계정] 새벽감성2', username: 'dawn_alt', level: 0.4, channels: ['c-lol'], soloGame: 'League of Legends', showsActivity: true, inactiveForDays: null },
];

/** 실제 DB 보관 기간과 같게 */
const GENERATED_DAYS = RETENTION_DAYS;

// ─── 생성 ───────────────────────────────────────────────────────

interface Interval {
  userId: string;
  startedAt: Date;
  /** null = 진행 중 */
  endedAt: Date | null;
}

interface VoiceInterval extends Interval {
  id: number;
  channelId: string;
  channelName: string;
}

interface ActivityInterval extends Interval {
  activityName: string;
}

/** voice_room_states 와 같은 구조 */
interface RoomStateInterval {
  channelId: string;
  kind: RoomCategoryKind;
  label: string;
  startedAt: Date;
  endedAt: Date | null;
}

interface MockDataset {
  voice: VoiceInterval[];
  /** voice_mute_sessions 와 같은 구조: 음성 세션 안에서 마이크를 끈 구간 */
  mute: Interval[];
  rooms: RoomStateInterval[];
  presence: Interval[];
  activity: ActivityInterval[];
  lastSeen: Map<string, Date | null>;
}

/** mulberry32: 시드 고정 의사난수 */
function createRandom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

function generate(now: Date): MockDataset {
  const rand = createRandom(20261003);
  const between = (min: number, max: number) => min + rand() * (max - min);

  const voice: VoiceInterval[] = [];
  const rooms: RoomStateInterval[] = [];
  const presence: Interval[] = [];
  const activity: ActivityInterval[] = [];
  let voiceId = 1;

  const today = kstMidnight(now);

  /** 미래 구간은 버리고, 현재를 걸치는 구간은 진행 중(null)으로 만든다 */
  const settle = (start: number, end: number): [Date, Date | null] | null => {
    if (start >= now.getTime()) return null;
    return [new Date(start), end > now.getTime() ? null : new Date(end)];
  };

  for (let daysAgo = GENERATED_DAYS - 1; daysAgo >= 0; daysAgo--) {
    const dayStart = today.getTime() - daysAgo * DAY_MS;
    const dayKey = kstDayKey(new Date(dayStart));
    const isWeekend = [0, 6].includes(new Date(dayStart + 9 * HOUR).getUTCDay());
    const isActive = (m: MockMember) => m.inactiveForDays === null || daysAgo > m.inactiveForDays;

    /** userId → 그날 음성 [첫 입장, 마지막 퇴장] */
    const dayVoice = new Map<string, [number, number]>();

    for (const channel of CHANNELS) {
      const chance = Math.min(0.95, channel.playChance + (isWeekend ? 0.15 : 0));
      if (rand() > chance) continue;

      const start = dayStart + between(19, 23) * HOUR;
      const end = start + between(1.5, isWeekend ? 6 : 4) * HOUR;
      const title = channel.titles[Math.floor(rand() * channel.titles.length)]!;

      /** 이 세션에 들어온 멤버와 그들이 보이는 게임 */
      let roomStart = Infinity;
      let roomEnd = -Infinity;
      const visibleGames: string[] = [];

      for (const member of MEMBERS) {
        if (!member.channels.includes(channel.id) || !isActive(member)) continue;
        if (rand() > member.level) continue;

        const joinAt = start + between(0, 45) * MIN;
        const leaveAt = Math.max(joinAt + 20 * MIN, end - between(0, 70) * MIN);
        const settled = settle(joinAt, leaveAt);
        if (!settled) continue;

        // 같은 날 다른 채널과 겹치면 건너뛴다 (한 번에 한 채널)
        const prev = dayVoice.get(member.userId);
        if (prev && joinAt < prev[1] && leaveAt > prev[0]) continue;

        const [startedAt, endedAt] = settled;
        voice.push({ id: voiceId++, userId: member.userId, channelId: channel.id, channelName: title, startedAt, endedAt });
        dayVoice.set(member.userId, prev ? [Math.min(prev[0], joinAt), Math.max(prev[1], leaveAt)] : [joinAt, leaveAt]);
        roomStart = Math.min(roomStart, joinAt);
        roomEnd = Math.max(roomEnd, leaveAt);

        // 그룹 게임방이면 그 게임, 아니면 가끔 각자 게임. 활동 표시를 끈 멤버는 봇이 모른다
        const game = channel.game ?? (member.soloGame && rand() < 0.5 ? member.soloGame : null);
        if (game && member.showsActivity) {
          activity.push({ userId: member.userId, activityName: game, startedAt, endedAt });
          visibleGames.push(game);
        }
      }

      // 방 종류는 봇과 같은 규칙으로 판정 (세션 동안 한 번)
      const settledRoom = roomStart < roomEnd ? settle(roomStart, roomEnd) : null;
      if (settledRoom) {
        const category = classifyRoom(title, visibleGames);
        rooms.push({ channelId: channel.id, ...category, startedAt: settledRoom[0], endedAt: settledRoom[1] });
      }
    }

    for (const member of MEMBERS) {
      if (!isActive(member) || member.level === 0) continue;

      const v = dayVoice.get(member.userId);
      let onlineStart: number;
      let onlineEnd: number;
      if (v) {
        onlineStart = v[0] - between(20, 120) * MIN;
        onlineEnd = v[1] + between(5, 60) * MIN;
      } else if (rand() < member.level * 0.6) {
        onlineStart = dayStart + between(11, 22) * HOUR;
        onlineEnd = onlineStart + between(0.3, 3) * HOUR;
        if (member.soloGame && rand() < 0.5) {
          const gameStart = onlineStart + between(5, 20) * MIN;
          const settledGame = settle(gameStart, onlineEnd - 5 * MIN);
          if (settledGame) {
            activity.push({ userId: member.userId, activityName: member.soloGame, startedAt: settledGame[0], endedAt: settledGame[1] });
          }
        }
      } else {
        continue;
      }
      const settled = settle(onlineStart, onlineEnd);
      if (settled) presence.push({ userId: member.userId, startedAt: settled[0], endedAt: settled[1] });

    }
  }

  const lastSeen = new Map<string, Date | null>();
  for (const p of presence) {
    const end = p.endedAt ?? now;
    const current = lastSeen.get(p.userId);
    if (!current || end > current) lastSeen.set(p.userId, end);
  }

  return { voice, mute: generateMute(voice, now), rooms, presence, activity, lastSeen };
}

/** 눈팅족은 대부분 마이크를 끄고 있고, 나머지는 세션마다 가끔 잠깐씩 끈다. 위 생성과 난수열을 따로 써서 기존 목데이터는 그대로 */
function generateMute(voice: VoiceInterval[], now: Date): Interval[] {
  const rand = createRandom(20261024);
  const mute: Interval[] = [];
  for (const v of voice) {
    const start = v.startedAt.getTime();
    const end = (v.endedAt ?? now).getTime();
    const span = end - start;
    const share = v.userId === 'u15' ? 0.8 : rand() < 0.6 ? rand() * 0.35 : 0;
    if (share === 0 || span < 10 * MIN) continue;

    const segments = v.userId === 'u15' ? 1 : 1 + Math.floor(rand() * 2);
    const segLen = (span * share) / segments;
    for (let i = 0; i < segments; i++) {
      const from = start + ((span - segLen) * (i + rand())) / segments;
      const to = Math.min(end, from + segLen);
      // 세션이 진행 중이고 끝까지 끈 상태면 구간도 진행 중
      mute.push({ userId: v.userId, startedAt: new Date(from), endedAt: v.endedAt === null && to >= end ? null : new Date(to) });
    }
  }
  return mute;
}

// ─── 집계 (packages/db/src/queries.ts 의 SQL과 같은 규칙) ─────────

type Span = Pick<Interval, 'startedAt' | 'endedAt'>;

const endOf = (i: Span, now: Date) => i.endedAt ?? now;

const overlaps = (i: Span, range: DateRange, now: Date) =>
  i.startedAt < range.to && endOf(i, now) > range.from;

function sumByUser(intervals: Interval[], range: DateRange, now: Date): Map<string, number> {
  const totals = new Map<string, number>();
  for (const i of intervals) {
    if (!overlaps(i, range, now)) continue;
    totals.set(i.userId, (totals.get(i.userId) ?? 0) + clippedSeconds(i.startedAt, endOf(i, now), range));
  }
  return totals;
}

/** 같은 채널 두 세션의 교집합을 range로 자른 길이 */
function sharedSeconds(a: VoiceInterval, b: VoiceInterval, range: DateRange, now: Date): number {
  if (a.channelId !== b.channelId) return 0;
  const start = new Date(Math.max(a.startedAt.getTime(), b.startedAt.getTime()));
  const end = new Date(Math.min(endOf(a, now).getTime(), endOf(b, now).getTime()));
  return end > start ? clippedSeconds(start, end, range) : 0;
}

const toRef = (m: MockMember): MemberRef => ({
  userId: m.userId,
  displayName: m.displayName,
  avatarUrl: null,
});

// 페이지와 API 라우트는 번들이 달라 모듈 변수를 같이 못 쓰므로 globalThis에 둔다 (서버 재시작하면 사라짐)
const mockPairTimers = ((globalThis as { __gbtiMockPairTimers?: { list: PairTimer[]; seq: number } }).__gbtiMockPairTimers ??= {
  list: [],
  seq: 0,
});

const mockTeams = ((globalThis as { __gbtiMockTeams?: { list: Team[]; seq: number } }).__gbtiMockTeams ??= {
  list: [],
  seq: 0,
});

/** 팀에서 멤버를 빼고, 리더였으면 해제한다. 없으면 false */
function dropFromMockTeam(team: Team, userId: string): boolean {
  const i = team.members.findIndex((m) => m.userId === userId);
  if (i < 0) return false;
  team.members.splice(i, 1);
  if (team.leaderUserId === userId) team.leaderUserId = null;
  return true;
}

export function createMockRepository(): DashboardRepository {
  const data = generate(new Date());
  const memberById = new Map(MEMBERS.map((m) => [m.userId, m]));
  // SQL과 같은 규칙: [게스트]·[부계정] 닉네임은 통계에서 뺀다
  const COUNTED = MEMBERS.filter((m) => !isExcludedFromStats(m.displayName));
  const isCounted = (userId: string) => !isExcludedFromStats(memberById.get(userId)?.displayName ?? '');

  // SQL과 같은 규칙: 음성방생성 같은 대기 채널은 음성 시간에서 뺀다
  const countedVoice = data.voice.filter((v) => !isExcludedVoiceChannel(v.channelName));
  const voiceInRange = (range: DateRange, now: Date) =>
    countedVoice.filter((v) => overlaps(v, range, now));

  return {
    async getDepartedMembers() {
      // 목데이터에는 서버를 나간 멤버 기록이 없다
      return [];
    },

    async getMemberAccount() {
      return { lolId: '', steamId: '', pubgId: '', robloxId: '' };
    },

    // 끼리끼리 타이머: 목데이터는 서버 메모리에만 둔다 (재시작하면 사라짐). 정렬은 SQL과 같다
    async getPairTimers() {
      const now = Date.now();
      const active = mockPairTimers.list.filter((t) => t.releaseAt.getTime() > now);
      const released = mockPairTimers.list.filter((t) => t.releaseAt.getTime() <= now);
      active.sort((x, y) => x.releaseAt.getTime() - y.releaseAt.getTime() || y.id - x.id);
      released.sort((x, y) => y.releaseAt.getTime() - x.releaseAt.getTime() || y.id - x.id);
      // SQL과 같은 규칙: 격리 기간 안에 같은 채널(음성방생성 제외)에 함께 있던 세션 교집합
      const withViolations = (t: PairTimer): PairTimer => {
        const aVoice = countedVoice.filter((v) => v.userId === t.a.userId);
        const bVoice = countedVoice.filter((v) => v.userId === t.b.userId);
        const violations = aVoice.flatMap((a) =>
          bVoice
            .filter((b) => b.channelId === a.channelId)
            .map((b) => {
              const start = Math.max(a.startedAt.getTime(), b.startedAt.getTime(), t.registeredAt.getTime());
              const end = Math.min(endOf(a, new Date(now)).getTime(), endOf(b, new Date(now)).getTime(), t.releaseAt.getTime());
              const open = a.endedAt === null && b.endedAt === null && t.releaseAt.getTime() > now;
              return { channelName: a.channelName, startedAt: new Date(start), endedAt: open ? null : new Date(end), ok: start < end };
            })
            .filter((v) => v.ok)
            .map(({ ok: _ok, ...v }) => v),
        );
        violations.sort((x, y) => y.startedAt.getTime() - x.startedAt.getTime());
        return { ...t, violations };
      };
      return [...active, ...released].map(withViolations);
    },

    async addPairTimer(aId, bId) {
      const a = memberById.get(aId);
      const b = memberById.get(bId);
      if (!a || !b || aId === bId) return { status: 'unknown_member' };
      const now = new Date();
      const samePair = (t: PairTimer) =>
        (t.a.userId === aId && t.b.userId === bId) || (t.a.userId === bId && t.b.userId === aId);
      if (mockPairTimers.list.some((t) => samePair(t) && t.releaseAt > now)) return { status: 'duplicate' };
      const id = ++mockPairTimers.seq;
      mockPairTimers.list.push({
        id,
        a: toRef(a),
        b: toRef(b),
        registeredAt: now,
        releaseAt: new Date(now.getTime() + PAIR_TIMER_DAYS * DAY_MS),
        violations: [],
      });
      return { status: 'ok', id };
    },

    async deletePairTimer(id) {
      const i = mockPairTimers.list.findIndex((t) => t.id === id);
      if (i < 0) return false;
      mockPairTimers.list.splice(i, 1);
      return true;
    },

    // 멤버 구성 편집기: 끼리끼리 타이머처럼 서버 메모리에만 둔다
    async getTeams() {
      return mockTeams.list.map((t) => ({ ...t, members: t.members.filter((m) => isCounted(m.userId)) }));
    },

    async createTeam(name) {
      const id = ++mockTeams.seq;
      mockTeams.list.push({ id, name, leaderUserId: null, members: [] });
      return id;
    },

    async renameTeam(id, name) {
      const team = mockTeams.list.find((t) => t.id === id);
      if (!team) return false;
      team.name = name;
      return true;
    },

    async deleteTeam(id) {
      const i = mockTeams.list.findIndex((t) => t.id === id);
      if (i < 0) return false;
      mockTeams.list.splice(i, 1);
      return true;
    },

    async setTeamLeader(id, userId) {
      const team = mockTeams.list.find((t) => t.id === id);
      if (!team || (userId !== null && !team.members.some((m) => m.userId === userId))) return false;
      team.leaderUserId = userId;
      return true;
    },

    async assignTeamMembers(teamId, userIds) {
      const team = mockTeams.list.find((t) => t.id === teamId);
      if (!team) return false;
      for (const userId of userIds) {
        const member = memberById.get(userId);
        if (!member || team.members.some((m) => m.userId === userId)) continue;
        // 팀을 옮겨도 고인물/뉴비 표시는 유지한다
        const marks = mockTeams.list.flatMap((t) => t.members).find((m) => m.userId === userId)?.marks ?? [];
        for (const t of mockTeams.list) dropFromMockTeam(t, userId);
        team.members.push({ ...toRef(member), marks });
      }
      return true;
    },

    async setTeamMemberMarks(teamId, userId, marks) {
      const member = mockTeams.list.find((t) => t.id === teamId)?.members.find((m) => m.userId === userId);
      if (!member) return false;
      member.marks = marks;
      return true;
    },

    async removeTeamMember(teamId, userId) {
      const team = mockTeams.list.find((t) => t.id === teamId);
      return team ? dropFromMockTeam(team, userId) : false;
    },

    async getMembers() {
      return COUNTED.map((member) => ({ ...toRef(member), username: member.username })).sort((a, b) =>
        a.displayName.localeCompare(b.displayName, 'ko'),
      );
    },

    async getMemberActivity(range) {
      const now = new Date();
      const voice = sumByUser(countedVoice, range, now);
      const online = sumByUser(data.presence, range, now);

      const games = new Map<string, Map<string, number>>();
      for (const a of data.activity) {
        if (!overlaps(a, range, now)) continue;
        const perGame = games.get(a.userId) ?? new Map<string, number>();
        perGame.set(a.activityName, (perGame.get(a.activityName) ?? 0) + clippedSeconds(a.startedAt, endOf(a, now), range));
        games.set(a.userId, perGame);
      }

      return COUNTED.map((m): MemberActivity => {
        const topGame = [...(games.get(m.userId) ?? [])].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;

        return {
          ...toRef(m),
          username: m.username,
          voiceSeconds: voice.get(m.userId) ?? 0,
          onlineSeconds: online.get(m.userId) ?? 0,
          topGame,
          lastSeenAt: data.lastSeen.get(m.userId) ?? null,
        };
      });
    },

    async getLastVoiceExits() {
      const now = new Date();
      // SQL과 같은 규칙: 진행 중인 세션이 있으면 그것, 아니면 가장 늦게 끝난 세션
      const latest = new Map<string, VoiceInterval>();
      for (const v of countedVoice) {
        const cur = latest.get(v.userId);
        const better = !cur || (cur.endedAt !== null && (v.endedAt === null || v.endedAt > cur.endedAt));
        if (better) latest.set(v.userId, v);
      }
      return COUNTED.map((m): MemberLastVoice => {
        const v = latest.get(m.userId);
        return {
          ...toRef(m),
          username: m.username,
          lastLeftAt: v ? (v.endedAt ?? null) : null,
          inVoice: !!v && v.endedAt === null && v.startedAt <= now,
          lastChannelName: v?.channelName ?? null,
        };
      });
    },

    async getOnlineOutsideVoice() {
      // SQL과 같은 규칙: 진행 중인 온라인 구간이 있고 진행 중인 음성 세션(모든 채널)이 없는 멤버. 목데이터엔 상태 구분이 없어 모두 online
      const inVoice = new Set(data.voice.filter((v) => v.endedAt === null).map((v) => v.userId));
      const found: OnlineOutsideVoice[] = [];
      for (const p of data.presence) {
        if (p.endedAt !== null || inVoice.has(p.userId) || !isCounted(p.userId)) continue;
        const m = memberById.get(p.userId)!;
        const games = [...new Set(data.activity.filter((a) => a.userId === p.userId && a.endedAt === null).map((a) => a.activityName))];
        const exits = countedVoice.flatMap((v) => (v.userId === p.userId && v.endedAt ? [v.endedAt.getTime()] : []));
        const lastVoiceLeftAt = exits.length > 0 ? new Date(Math.max(...exits)) : null;
        found.push({ ...toRef(m), username: m.username, status: 'online', lastVoiceLeftAt, game: games.join(', ') || null });
      }
      return found.sort((a, b) => a.displayName.localeCompare(b.displayName, 'ko'));
    },

    async getOffControlEntries() {
      const now = new Date();
      // 음성: 세션이 시작될 때 온라인 구간이 없었으면 "오프라인으로 입장". 메시지는 목데이터에 없어 몇 명만 가짜로 넣는다
      const found: { m: MockMember; source: 'voice' | 'message'; at: Date }[] = [];
      const counted = new Map(COUNTED.map((m) => [m.userId, m]));
      for (const v of countedVoice) {
        const m = counted.get(v.userId);
        if (!m || v.startedAt > now) continue;
        const online = data.presence.some((p) => p.userId === v.userId && p.startedAt <= v.startedAt && (p.endedAt ?? now) > v.startedAt);
        if (!online) found.push({ m, source: 'voice', at: v.startedAt });
      }
      COUNTED.filter((_, i) => i % 9 === 4).forEach((m, i) => {
        found.push({ m, source: 'message', at: new Date(now.getTime() - (i + 1) * 3 * HOUR) });
      });

      // SQL과 같은 규칙: 날짜·시(KST)·멤버·종류별로 하나
      const KST = 9 * HOUR;
      const unique = new Map<string, OffControlEntry>();
      for (const f of found) {
        const hour = new Date(f.at.getTime() + KST).getUTCHours();
        const day = kstDayKey(f.at);
        unique.set(`${day}|${hour}|${f.m.userId}|${f.source}`, {
          ...toRef(f.m),
          username: f.m.username,
          day,
          hour,
          source: f.source,
        });
      }
      return [...unique.values()].sort(
        (a, b) => b.day.localeCompare(a.day) || b.hour - a.hour || a.displayName.localeCompare(b.displayName, 'ko'),
      );
    },

    async getAverageFirstJoins() {
      const now = new Date();
      const KST = 9 * HOUR;
      const shiftMs = FIRST_JOIN_DAY_START_HOUR * HOUR;
      // SQL과 같은 규칙: 하루는 KST 06:00 기준, 그날 첫 세션 시작 시각의 평균 (최근 FIRST_JOIN_DAYS일)
      const dayOf = (d: Date) => Math.floor((d.getTime() + KST - shiftMs) / DAY_MS);
      const oldestDay = dayOf(now) - (FIRST_JOIN_DAYS - 1);
      const firstByDay = new Map<string, Map<number, number>>();
      for (const v of countedVoice) {
        const day = dayOf(v.startedAt);
        if (day < oldestDay || v.startedAt > now) continue;
        const offset = v.startedAt.getTime() + KST - shiftMs - day * DAY_MS;
        const days = firstByDay.get(v.userId) ?? new Map<number, number>();
        days.set(day, Math.min(days.get(day) ?? Infinity, offset));
        firstByDay.set(v.userId, days);
      }
      return COUNTED.map((m): MemberAvgJoin => {
        const offsets = [...(firstByDay.get(m.userId)?.values() ?? [])];
        const avg = offsets.length ? offsets.reduce((a, b) => a + b, 0) / offsets.length / 1000 : null;
        return {
          ...toRef(m),
          username: m.username,
          avgSecondOfDay: avg === null ? null : Math.round(avg + FIRST_JOIN_DAY_START_HOUR * 3600) % 86400,
          days: offsets.length,
        };
      });
    },

    async getMemberIdle(range) {
      const now = new Date();
      const voice = sumByUser(countedVoice, range, now);
      // SQL과 같은 규칙: 마이크 끈 구간 × 음성 세션(대기 채널 제외)의 겹침
      const idle = new Map<string, number>();
      for (const m of data.mute) {
        if (!overlaps(m, range, now)) continue;
        for (const v of countedVoice) {
          if (v.userId !== m.userId || !overlaps(v, range, now)) continue;
          const start = new Date(Math.max(m.startedAt.getTime(), v.startedAt.getTime()));
          const end = new Date(Math.min(endOf(m, now).getTime(), endOf(v, now).getTime()));
          if (end > start) idle.set(m.userId, (idle.get(m.userId) ?? 0) + clippedSeconds(start, end, range));
        }
      }
      return COUNTED.map((m): MemberIdle => {
        const voiceSeconds = voice.get(m.userId) ?? 0;
        return { ...toRef(m), username: m.username, voiceSeconds, idleSeconds: Math.min(idle.get(m.userId) ?? 0, voiceSeconds) };
      });
    },

    async getCoPlayPairs(range, limit = 10) {
      const now = new Date();
      const sessions = data.voice.filter((v) => overlaps(v, range, now)) // 듀오는 모든 채널 (SQL과 같음);
      const totals = new Map<string, number>();

      for (let i = 0; i < sessions.length; i++) {
        for (let j = i + 1; j < sessions.length; j++) {
          const a = sessions[i]!;
          const b = sessions[j]!;
          if (a.userId === b.userId || !isCounted(a.userId) || !isCounted(b.userId)) continue;
          const seconds = sharedSeconds(a, b, range, now);
          if (seconds === 0) continue;
          const key = a.userId < b.userId ? `${a.userId}|${b.userId}` : `${b.userId}|${a.userId}`;
          totals.set(key, (totals.get(key) ?? 0) + seconds);
        }
      }

      return [...totals]
        .sort((x, y) => y[1] - x[1])
        .slice(0, limit)
        .map(([key, seconds]): CoPlayPair => {
          const [aId, bId] = key.split('|') as [string, string];
          return { a: toRef(memberById.get(aId)!), b: toRef(memberById.get(bId)!), seconds };
        });
    },

    async getPairTime(aId, bId, range) {
      const a = memberById.get(aId);
      const b = memberById.get(bId);
      if (!a || !b || !isCounted(aId) || !isCounted(bId)) return null;

      const now = new Date();
      const sessions = data.voice.filter((v) => overlaps(v, range, now)); // 듀오는 모든 채널 (SQL과 같음)
      const mineA = sessions.filter((s) => s.userId === aId);
      const mineB = sessions.filter((s) => s.userId === bId);
      let seconds = 0;
      for (const x of mineA) for (const y of mineB) seconds += sharedSeconds(x, y, range, now);
      const voice = sumByUser(countedVoice, range, now);
      return {
        a: toRef(a),
        b: toRef(b),
        seconds,
        aVoiceSeconds: voice.get(aId) ?? 0,
        bVoiceSeconds: voice.get(bId) ?? 0,
      };
    },

    async getPartners(userId, range, limit = 5) {
      const now = new Date();
      const sessions = data.voice.filter((v) => overlaps(v, range, now)) // 듀오는 모든 채널 (SQL과 같음);
      const mine = sessions.filter((s) => s.userId === userId);
      const totals = new Map<string, number>();

      for (const a of mine) {
        for (const b of sessions) {
          if (b.userId === userId || !isCounted(b.userId)) continue;
          const seconds = sharedSeconds(a, b, range, now);
          if (seconds > 0) totals.set(b.userId, (totals.get(b.userId) ?? 0) + seconds);
        }
      }

      return [...totals]
        .sort((x, y) => y[1] - x[1])
        .slice(0, limit)
        .map(([id, seconds]): PartnerTime => ({ partner: toRef(memberById.get(id)!), seconds }));
    },

    async getDailyVoice(range, userId) {
      const now = new Date();
      const sessions = voiceInRange(range, now).filter((v) => !userId || v.userId === userId);
      const days: DailyVoice[] = [];

      // 시간대 필터가 있으면 구간 하나 = 하루 (시작 시각의 KST 날짜) — SQL과 같은 규칙
      if (range.windows) {
        return range.windows.map((w): DailyVoice => ({
          day: kstDayKey(w.from),
          seconds: sessions.reduce((sum, v) => sum + clippedSeconds(v.startedAt, endOf(v, now), w), 0),
        }));
      }

      for (let dayStart = kstMidnight(range.from).getTime(); dayStart < range.to.getTime(); dayStart += DAY_MS) {
        const day: DateRange = { from: new Date(dayStart), to: new Date(dayStart + DAY_MS) };
        const seconds = sessions.reduce((sum, v) => sum + clippedSeconds(v.startedAt, endOf(v, now), day), 0);
        days.push({ day: kstDayKey(day.from), seconds });
      }
      return days;
    },

    async getGameTimes(userId, range) {
      const now = new Date();
      const totals = new Map<string, number>();
      for (const a of data.activity) {
        if (a.userId !== userId || !overlaps(a, range, now)) continue;
        totals.set(a.activityName, (totals.get(a.activityName) ?? 0) + clippedSeconds(a.startedAt, endOf(a, now), range));
      }
      return [...totals]
        .map(([activityName, seconds]): GameTime => ({ activityName, seconds }))
        .sort((x, y) => y.seconds - x.seconds);
    },

    async getVoiceSessionGroups(userId, range, limit = 8) {
      const now = new Date();
      const groups = new Map<string, VoiceSessionGroup>();
      for (const v of voiceInRange(range, now)) {
        if (v.userId !== userId) continue;
        const seconds = clippedSeconds(v.startedAt, endOf(v, now), range);
        if (seconds === 0) continue;
        const g = groups.get(v.channelName);
        if (!g) {
          groups.set(v.channelName, { channelName: v.channelName, count: 1, seconds, lastStartedAt: v.startedAt, live: !v.endedAt });
          continue;
        }
        g.count += 1;
        g.seconds += seconds;
        if (v.startedAt > g.lastStartedAt) g.lastStartedAt = v.startedAt;
        g.live ||= !v.endedAt;
      }
      return [...groups.values()].sort((x, y) => y.lastStartedAt.getTime() - x.lastStartedAt.getTime()).slice(0, limit);
    },

  };
}
