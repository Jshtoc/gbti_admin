// 대시보드가 읽는 집계 결과(read model). 목데이터/DB 구현이 같은 타입을 반환한다.
import type { TeamMark } from './team';

/** 반열린 구간 [from, to) */
export interface DateRange {
  from: Date;
  to: Date;
  /**
   * 있으면 이 구간들에 겹치는 시간만 집계한다 (예: 매일 20~03시). from/to 는 이 구간들을 모두 감싸는 범위.
   * 일별 집계는 구간 하나를 하루로 보고, 구간 시작 시각의 KST 날짜로 묶는다.
   */
  windows?: { from: Date; to: Date }[];
}

export interface MemberRef {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
}

/** 멤버 검색/선택용 */
export interface MemberListItem extends MemberRef {
  username: string;
}

export interface MemberActivity extends MemberRef {
  username: string;
  voiceSeconds: number;
  onlineSeconds: number;
  topGame: string | null;
  lastSeenAt: Date | null;
}

/** 멤버별 음성 시간과 그중 잠수(마이크 끈) 시간 */
export interface MemberIdle extends MemberRef {
  username: string;
  voiceSeconds: number;
  /** 음성 시간 중 마이크를 끈 시간 (본인 음소거·소리 끔·관리자 음소거). voiceSeconds 이하 */
  idleSeconds: number;
}

/** 멤버별 마지막 음성방 퇴장 */
export interface MemberLastVoice extends MemberRef {
  username: string;
  /** 마지막으로 음성방을 나간 시각. 지금 음성방에 있으면 null이 아니라 inVoice=true. 보관 기간 안 기록이 없으면 null */
  lastLeftAt: Date | null;
  /** 지금 음성방에 있는 중 */
  inVoice: boolean;
  /** 마지막으로 있던 방제목 */
  lastChannelName: string | null;
}

/** 지금 디스코드 온라인(online/idle/dnd)인데 음성방에 없는 멤버 */
export interface OnlineOutsideVoice extends MemberRef {
  username: string;
  status: 'online' | 'idle' | 'dnd';
  /** 마지막으로 음성방에서 나간 시각 (음성방생성 채널 제외, 보관 기간 안에 없으면 null) */
  lastVoiceLeftAt: Date | null;
  /** 지금 하는 게임 (여러 개면 쉼표로 이은 문자열). 없으면 null */
  game: string | null;
}

/**
 * 온라인 상태가 아닌데 음성방에 있거나 채팅을 친 기록 ("온 오프 컨트롤").
 * 같은 날·같은 시(KST)에 같은 멤버·같은 종류는 하나로 묶는다.
 */
export interface OffControlEntry extends MemberRef {
  username: string;
  /** KST 날짜 YYYY-MM-DD */
  day: string;
  /** KST 시 (0~23) */
  hour: number;
  source: 'voice' | 'message';
}

/** 멤버별 최근 N일 평균 첫 음성방 입장 시각 */
export interface MemberAvgJoin extends MemberRef {
  username: string;
  /** 평균 입장 시각 (KST 하루 중 초, 0~86399). 기간 안 음성 기록이 없으면 null */
  avgSecondOfDay: number | null;
  /** 평균에 쓰인 일수 (음성방에 들어온 날) */
  days: number;
}

export interface CoPlayPair {
  a: MemberRef;
  b: MemberRef;
  seconds: number;
}

/** 두 멤버가 함께한 시간 + 각자의 전체 음성 시간(음성방생성 제외, 음성 집계와 같은 규칙) */
export interface PairTime extends CoPlayPair {
  aVoiceSeconds: number;
  bVoiceSeconds: number;
}

export interface PartnerTime {
  partner: MemberRef;
  seconds: number;
}

export interface DailyVoice {
  /** Asia/Seoul 기준 YYYY-MM-DD */
  day: string;
  seconds: number;
}

export interface GameTime {
  activityName: string;
  seconds: number;
}

/** 같은 채널 이름(방제목)으로 묶은 음성 세션 */
export interface VoiceSessionGroup {
  channelName: string;
  /** 묶인 세션 수 */
  count: number;
  /** 조회 기간 안 체류 시간 합 */
  seconds: number;
  /** 가장 최근 세션 시작 시각 */
  lastStartedAt: Date;
  /** 진행 중인 세션이 있으면 true */
  live: boolean;
}

/** 멤버의 게임 계정 정보 (없으면 빈 문자열) */
export interface MemberAccount {
  lolId: string;
  steamId: string;
  pubgId: string;
  robloxId: string;
}

/** TXT 내보내기·가져오기용: 현재 서버 멤버 + 계정 정보 */
export interface MemberAccountRow extends MemberAccount {
  userId: string;
  displayName: string;
}

/** 서버를 나간 멤버 + 계정 정보 (탈퇴 유저 목록) */
export interface DepartedMember extends MemberAccount {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  /** 서버를 나간 시각 (봇이 기록한 members.left_at) */
  leftAt: Date;
}

/** 격리 중인 두 멤버가 같은 음성 채널에 함께 있던 구간 */
export interface PairTimerViolation {
  channelName: string;
  startedAt: Date;
  /** null = 지금도 함께 있음 */
  endedAt: Date | null;
}

/** 끼리끼리 타이머 한 건. releaseAt = registeredAt + PAIR_TIMER_DAYS */
export interface PairTimer {
  id: number;
  a: MemberRef;
  b: MemberRef;
  registeredAt: Date;
  releaseAt: Date;
  /** 위반 기록 (최근 순) */
  violations: PairTimerViolation[];
}

/** 타이머 등록 결과: ok / 같은 두 멤버가 이미 격리 중 / 멤버를 찾을 수 없음 */
export type AddPairTimerResult = { status: 'ok'; id: number } | { status: 'duplicate' } | { status: 'unknown_member' };

/** 팀에 속한 멤버 */
export interface TeamMember extends MemberRef {
  /** 고인물/뉴비 표시 (둘 다 가능, 없으면 빈 배열) */
  marks: TeamMark[];
}

/** 멤버 구성 편집기의 팀 */
export interface Team {
  id: number;
  name: string;
  /** null = 리더 없음 */
  leaderUserId: string | null;
  /** 팀에 들어온 순 */
  members: TeamMember[];
}
