import { getMemberAccount, setMemberAccount } from '@gbti/db';

import { getRole } from '@/lib/auth/server';
import { json } from '@/lib/viewerApi';

export const dynamic = 'force-dynamic';

const MAX_LEN = 100;
const FIELDS = ['lolId', 'steamId', 'pubgId', 'robloxId'] as const;

/** 멤버 한 명의 계정 정보 조회 (개요 전용 계정의 멤버 팝업용). 로그인한 모든 계정이 쓸 수 있다 */
export async function GET(req: Request) {
  if (!(await getRole())) return json({ error: '로그인이 필요합니다.' }, 401);
  const guildId = process.env.DISCORD_GUILD_ID;
  if (process.env.DATA_SOURCE !== 'db' || !guildId) return json({ error: 'DB 모드에서만 사용할 수 있습니다.' }, 400);

  const userId = new URL(req.url).searchParams.get('userId') ?? '';
  if (!/^\d{1,32}$/.test(userId)) return json({ error: '멤버를 알 수 없습니다.' }, 400);
  return json(await getMemberAccount(guildId, userId));
}

/** 멤버 한 명의 롤·스팀·배그·로블록스 ID 수정. 로그인한 모든 계정(관리자·제한·개요 전용)이 쓸 수 있다 */
export async function PUT(req: Request) {
  if (!(await getRole())) return json({ error: '로그인이 필요합니다.' }, 401);
  const guildId = process.env.DISCORD_GUILD_ID;
  if (process.env.DATA_SOURCE !== 'db' || !guildId) return json({ error: 'DB 모드에서만 사용할 수 있습니다.' }, 400);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: '잘못된 요청입니다.' }, 400);
  }

  const userId = typeof body.userId === 'string' ? body.userId : '';
  if (!/^\d{1,32}$/.test(userId)) return json({ error: '멤버를 알 수 없습니다.' }, 400);

  const ids = { lolId: '', steamId: '', pubgId: '', robloxId: '' };
  for (const f of FIELDS) {
    const v = body[f];
    if (v !== undefined && typeof v !== 'string') return json({ error: '잘못된 요청입니다.' }, 400);
    const t = (v ?? '').trim();
    if (t.length > MAX_LEN) return json({ error: `각 항목은 ${MAX_LEN}자까지 입력할 수 있습니다.` }, 400);
    ids[f] = t;
  }

  if (!(await setMemberAccount(guildId, userId, ids))) return json({ error: '멤버를 찾을 수 없습니다.' }, 404);
  return json(ids);
}
