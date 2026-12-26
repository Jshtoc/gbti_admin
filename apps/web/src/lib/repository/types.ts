import type {
  AddPairTimerResult,
  CoPlayPair,
  DailyVoice,
  DateRange,
  DepartedMember,
  GameTime,
  MemberAccount,
  MemberActivity,
  MemberAvgJoin,
  MemberIdle,
  MemberLastVoice,
  MemberListItem,
  OffControlEntry,
  OnlineOutsideVoice,
  PairTime,
  PairTimer,
  PartnerTime,
  Team,
  TeamMark,
  VoiceSessionGroup,
} from '@gbti/db';

/** 대시보드 데이터 소스. 목데이터와 PostgreSQL 구현이 같은 계약을 따른다. */
export interface DashboardRepository {
  /** 멤버 검색/선택용 가벼운 목록 (집계 없음) */
  getMembers(): Promise<MemberListItem[]>;
  getMemberActivity(range: DateRange): Promise<MemberActivity[]>;
  /** 멤버별 마지막 음성방 퇴장 시각 (보관 기간 안 기록 기준) */
  getLastVoiceExits(): Promise<MemberLastVoice[]>;
  /** 온라인 상태가 아닌데 음성방에 있거나 채팅을 친 기록 (날짜·시·멤버별, 최근 순) */
  getOffControlEntries(): Promise<OffControlEntry[]>;
  /** 지금 온라인인데 음성방에 없는 멤버 (온라인 상태 → 이름 순) */
  getOnlineOutsideVoice(): Promise<OnlineOutsideVoice[]>;
  /** 멤버별 최근 FIRST_JOIN_DAYS일 평균 첫 음성방 입장 시각 */
  getAverageFirstJoins(): Promise<MemberAvgJoin[]>;
  /** 멤버별 음성 시간과 그중 잠수(마이크 끈) 시간 */
  getMemberIdle(range: DateRange): Promise<MemberIdle[]>;
  getCoPlayPairs(range: DateRange, limit?: number): Promise<CoPlayPair[]>;
  /** 두 멤버가 같은 음성 채널에 함께 있던 시간. 멤버가 없거나 듀오 집계 제외면 null */
  getPairTime(aId: string, bId: string, range: DateRange): Promise<PairTime | null>;
  getPartners(userId: string, range: DateRange, limit?: number): Promise<PartnerTime[]>;
  getDailyVoice(range: DateRange, userId?: string): Promise<DailyVoice[]>;
  getGameTimes(userId: string, range: DateRange): Promise<GameTime[]>;
  /** 음성 세션을 방제목별로 묶은 것 (조회 기간 안, 최근 순) */
  getVoiceSessionGroups(userId: string, range: DateRange, limit?: number): Promise<VoiceSessionGroup[]>;
  /** 서버를 나간 멤버와 계정 정보 (최근에 나간 순) */
  getDepartedMembers(): Promise<DepartedMember[]>;
  /** 멤버의 게임 계정 정보 (롤·스팀·배그·로블록스 ID) */
  getMemberAccount(userId: string): Promise<MemberAccount>;
  /** 끼리끼리 타이머 전체 (격리 중 → 해제 임박 순, 해제됨 → 최근 해제 순) */
  getPairTimers(): Promise<PairTimer[]>;
  /** 끼리끼리 타이머 등록 (지금부터 PAIR_TIMER_DAYS일) */
  addPairTimer(aId: string, bId: string): Promise<AddPairTimerResult>;
  /** 끼리끼리 타이머 삭제. 없으면 false */
  deletePairTimer(id: number): Promise<boolean>;
  /** 멤버 구성 편집기의 팀 목록 (만든 순) */
  getTeams(): Promise<Team[]>;
  /** 팀 생성. 새 팀의 id를 돌려준다 */
  createTeam(name: string): Promise<number>;
  /** 아래 팀 수정은 대상(팀·팀 멤버)이 없으면 false */
  renameTeam(id: number, name: string): Promise<boolean>;
  deleteTeam(id: number): Promise<boolean>;
  /** 리더 지정. 팀당 한 명이라 기존 리더는 자동으로 바뀐다. null = 해제 */
  setTeamLeader(id: number, userId: string | null): Promise<boolean>;
  /** 팀에 멤버 추가. 다른 팀에 있었으면 옮긴다 */
  assignTeamMembers(teamId: number, userIds: string[]): Promise<boolean>;
  /** 고인물/뉴비 표시를 받은 값으로 바꾼다. 빈 배열 = 모두 해제 */
  setTeamMemberMarks(teamId: number, userId: string, marks: TeamMark[]): Promise<boolean>;
  removeTeamMember(teamId: number, userId: string): Promise<boolean>;
}
