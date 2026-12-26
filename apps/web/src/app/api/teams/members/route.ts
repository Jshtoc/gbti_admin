import { getRepository } from '@/lib/repository';
import { badRequest, guardTeams, isTeamId, isTeamMark, isUserId, notFound, readBody } from '@/lib/teamsApi';
import { json } from '@/lib/viewerApi';

export const dynamic = 'force-dynamic';

const MAX_USERS = 500;

/** 팀에 멤버 추가 (여러 명 한 번에). 다른 팀에 있으면 옮긴다 { teamId, userIds } */
export async function PUT(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { teamId, userIds } = await readBody(req);
  if (!isTeamId(teamId) || !Array.isArray(userIds) || userIds.length === 0 || userIds.length > MAX_USERS || !userIds.every(isUserId)) {
    return badRequest();
  }

  const repo = await getRepository();
  // 화면의 멤버 목록에 있는 멤버만 넣을 수 있다
  const known = new Set((await repo.getMembers()).map((m) => m.userId));
  const unique = [...new Set(userIds)];
  if (!unique.every((id) => known.has(id))) return notFound();
  return (await repo.assignTeamMembers(teamId, unique)) ? json({ ok: true }) : notFound();
}

/** 고인물/뉴비 표시 { teamId, userId, mark } (null = 해제) */
export async function PATCH(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { teamId, userId, mark } = await readBody(req);
  if (!isTeamId(teamId) || !isUserId(userId) || (mark !== null && !isTeamMark(mark))) return badRequest();
  return (await (await getRepository()).setTeamMemberMark(teamId, userId, mark)) ? json({ ok: true }) : notFound();
}

/** 팀에서 멤버 빼기 { teamId, userId } */
export async function DELETE(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { teamId, userId } = await readBody(req);
  if (!isTeamId(teamId) || !isUserId(userId)) return badRequest();
  return (await (await getRepository()).removeTeamMember(teamId, userId)) ? json({ ok: true }) : notFound();
}
