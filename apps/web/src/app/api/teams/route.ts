import { getRepository } from '@/lib/repository';
import { badRequest, guardTeams, isTeamId, isUserId, notFound, parseTeamName, readBody } from '@/lib/teamsApi';
import { json } from '@/lib/viewerApi';

export const dynamic = 'force-dynamic';

/** 팀 생성 { name } */
export async function POST(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const name = parseTeamName((await readBody(req)).name);
  if (!name) return badRequest();
  return json({ id: await (await getRepository()).createTeam(name) }, 201);
}

/** 팀 이름 변경 { id, name } 또는 리더 지정 { id, leaderUserId } (null = 해제) */
export async function PATCH(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const body = await readBody(req);
  if (!isTeamId(body.id)) return badRequest();
  const repo = await getRepository();

  if ('leaderUserId' in body) {
    const { leaderUserId } = body;
    if (leaderUserId !== null && !isUserId(leaderUserId)) return badRequest();
    return (await repo.setTeamLeader(body.id, leaderUserId)) ? json({ ok: true }) : notFound();
  }

  const name = parseTeamName(body.name);
  if (!name) return badRequest();
  return (await repo.renameTeam(body.id, name)) ? json({ ok: true }) : notFound();
}

/** 팀 삭제 { id } */
export async function DELETE(req: Request) {
  const denied = await guardTeams();
  if (denied) return denied;

  const { id } = await readBody(req);
  if (!isTeamId(id)) return badRequest();
  return (await (await getRepository()).deleteTeam(id)) ? json({ ok: true }) : notFound();
}
