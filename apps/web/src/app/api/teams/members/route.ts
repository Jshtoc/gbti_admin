import { getRepository } from '@/lib/repository';
import { badRequest, guardTeams, isTeamId, isUserId, notFound, readBody } from '@/lib/teamsApi';
import { json } from '@/lib/viewerApi';

export const dynamic = 'force-dynamic';

/** 팀에 멤버 추가. 다른 팀에 있으면 옮긴다 { teamId, userId } */
export async function PUT(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { teamId, userId } = await readBody(req);
  if (!isTeamId(teamId) || !isUserId(userId)) return badRequest();

  const repo = await getRepository();
  // 화면의 멤버 목록에 있는 멤버만 넣을 수 있다
  if (!(await repo.getMembers()).some((m) => m.userId === userId)) return notFound();
  return (await repo.assignTeamMember(teamId, userId)) ? json({ ok: true }) : notFound();
}

/** 팀에서 멤버 빼기 { teamId, userId } */
export async function DELETE(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { teamId, userId } = await readBody(req);
  if (!isTeamId(teamId) || !isUserId(userId)) return badRequest();
  return (await (await getRepository()).removeTeamMember(teamId, userId)) ? json({ ok: true }) : notFound();
}
