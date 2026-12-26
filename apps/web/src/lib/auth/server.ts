import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { getSessionRole, SESSION_COOKIE, type SessionRole } from './session';

export async function getRole(): Promise<SessionRole | null> {
  const store = await cookies();
  return getSessionRole(store.get(SESSION_COOKIE)?.value);
}

export async function isLoggedIn(): Promise<boolean> {
  return (await getRole()) !== null;
}

/** 개요 전용 계정은 개요(/)로 돌려보낸다. 개요 외 모든 페이지에서 requireSession 대신 쓴다 */
export async function requireFullAccess(nextPath = '/'): Promise<void> {
  const role = await getRole();
  if (!role) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (role === 'guest') redirect('/');
}

/** 제한 계정(viewer) 전용 페이지(멤버 구성 편집기). 다른 계정은 개요로 돌려보낸다 */
export async function requireViewer(nextPath = '/'): Promise<void> {
  const role = await getRole();
  if (!role) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (role !== 'viewer') redirect('/');
}

/** 페이지에서 한 번 더 확인 (proxy를 우회하는 경로가 생겨도 데이터가 새지 않게) */
export async function requireSession(nextPath = '/'): Promise<void> {
  if (!(await isLoggedIn())) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
}
