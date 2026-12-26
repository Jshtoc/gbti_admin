import 'server-only';

import { TEAM_MARKS, TEAM_NAME_MAX, type TeamMark } from '@gbti/db/team';

import { getRole } from '@/lib/auth/server';
import { json } from '@/lib/viewerApi';

/** 멤버 구성 편집기 API는 제한 계정(viewer)만 쓸 수 있다 */
export async function guardTeams(): Promise<Response | null> {
  const role = await getRole();
  if (!role) return json({ error: '로그인이 필요합니다.' }, 401);
  if (role !== 'viewer') return json({ error: '권한이 없습니다.' }, 403);
  return null;
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const body: unknown = await req.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export const isTeamId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;
export const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,32}$/.test(v);
export const isTeamMarks = (v: unknown): v is TeamMark[] =>
  Array.isArray(v) && v.length <= TEAM_MARKS.length && v.every((x) => TEAM_MARKS.some((mark) => mark === x));

/** 앞뒤 공백을 뺀 팀 이름. 비었거나 너무 길면 null */
export function parseTeamName(v: unknown): string | null {
  const name = typeof v === 'string' ? v.trim() : '';
  return name && name.length <= TEAM_NAME_MAX ? name : null;
}

export const badRequest = () => json({ error: '잘못된 요청입니다.' }, 400);
export const notFound = () => json({ error: '팀이나 멤버를 찾을 수 없습니다.' }, 404);
