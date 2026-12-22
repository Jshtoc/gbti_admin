import { getRole } from '@/lib/auth/server';
import { getRepository } from '@/lib/repository';
import { json } from '@/lib/viewerApi';

export const dynamic = 'force-dynamic';

const isUserId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,32}$/.test(v);

/** 등록은 로그인한 모든 계정, 삭제는 관리자·제한 계정만 (개요 전용 계정 403) */
async function guard(adminOnly = false): Promise<Response | null> {
  const role = await getRole();
  if (!role) return json({ error: '로그인이 필요합니다.' }, 401);
  if (adminOnly && role === 'guest') return json({ error: '삭제는 관리자만 할 수 있습니다.' }, 403);
  return null;
}

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? body : null;
  } catch {
    return null;
  }
}

/** 멤버 두 명 등록 → 지금부터 2주 뒤 격리 해제 */
export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;

  const body = await readBody(req);
  if (!body || !isUserId(body.a) || !isUserId(body.b)) return json({ error: '잘못된 요청입니다.' }, 400);
  if (body.a === body.b) return json({ error: '서로 다른 두 멤버를 골라주세요.' }, 400);

  const repo = await getRepository();
  // 화면의 멤버 목록(통계 제외 규칙 적용)에 있는 멤버만 등록할 수 있다
  const members = await repo.getMembers();
  if (!members.some((m) => m.userId === body.a) || !members.some((m) => m.userId === body.b)) {
    return json({ error: '멤버를 찾을 수 없습니다.' }, 404);
  }

  const result = await repo.addPairTimer(body.a, body.b);
  if (result.status === 'duplicate') return json({ error: '이 두 멤버는 이미 격리 중입니다.' }, 409);
  if (result.status === 'unknown_member') return json({ error: '멤버를 찾을 수 없습니다.' }, 404);
  return json({ id: result.id }, 201);
}

/** 타이머 삭제 (격리 중이면 등록 취소, 해제된 것은 기록 정리) */
export async function DELETE(req: Request) {
  const denied = await guard(true);
  if (denied) return denied;

  const body = await readBody(req);
  const id = body?.id;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return json({ error: '잘못된 요청입니다.' }, 400);

  if (!(await (await getRepository()).deletePairTimer(id))) return json({ error: '타이머를 찾을 수 없습니다.' }, 404);
  return json({ ok: true });
}
