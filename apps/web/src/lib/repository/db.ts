import 'server-only';

import * as queries from '@gbti/db';

import type { DashboardRepository } from './types';

/** showUserId: 통계 제외 규칙과 관계없이 보여줄 멤버 (제한 계정용) */
export function createDbRepository(guildId: string, showUserId?: string): DashboardRepository {
  return {
    getMembers: () => queries.getMembers(guildId, showUserId),
    getMemberActivity: (range) => queries.getMemberActivity(guildId, range, showUserId),
    getLastVoiceExits: () => queries.getLastVoiceExits(guildId, showUserId),
    getOffControlEntries: () => queries.getOffControlEntries(guildId, showUserId),
    getOnlineOutsideVoice: () => queries.getOnlineOutsideVoice(guildId, showUserId),
    getAverageFirstJoins: () => queries.getAverageFirstJoins(guildId, showUserId),
    getMemberIdle: (range) => queries.getMemberIdle(guildId, range, showUserId),
    getCoPlayPairs: (range, limit) => queries.getCoPlayPairs(guildId, range, limit, showUserId),
    getPairTime: (aId, bId, range) => queries.getPairTime(guildId, aId, bId, range, showUserId),
    getPartners: (userId, range, limit) => queries.getPartners(guildId, userId, range, limit, showUserId),
    getDailyVoice: (range, userId) => queries.getDailyVoice(guildId, range, userId),
    getGameTimes: (userId, range) => queries.getGameTimes(guildId, userId, range),
    getDepartedMembers: () => queries.getDepartedMembers(guildId),
    getMemberAccount: (userId) => queries.getMemberAccount(guildId, userId),
    getPairTimers: async () => {
      // 봇이 1분마다 맞추지만, 화면을 열 때도 한 번 맞춰 최신 위반 기록을 보여준다 (실패해도 목록은 보여준다)
      await queries.syncPairTimerViolations(guildId).catch((error: unknown) => {
        console.error('[pair-timer] 위반 기록 갱신 실패', error);
      });
      return queries.getPairTimers(guildId);
    },
    addPairTimer: (aId, bId) => queries.addPairTimer(guildId, aId, bId),
    deletePairTimer: (id) => queries.deletePairTimer(guildId, id),
    getTeams: () => queries.getTeams(guildId, showUserId),
    createTeam: (name) => queries.createTeam(guildId, name),
    renameTeam: (id, name) => queries.renameTeam(guildId, id, name),
    deleteTeam: (id) => queries.deleteTeam(guildId, id),
    setTeamLeader: (id, userId) => queries.setTeamLeader(guildId, id, userId),
    assignTeamMembers: (teamId, userIds) => queries.assignTeamMembers(guildId, teamId, userIds),
    setTeamMemberMarks: (teamId, userId, marks) => queries.setTeamMemberMarks(guildId, teamId, userId, marks),
    removeTeamMember: (teamId, userId) => queries.removeTeamMember(guildId, teamId, userId),
    getVoiceSessionGroups: (userId, range, limit) =>
      queries.getVoiceSessionGroups(guildId, userId, range, limit),
  };
}
