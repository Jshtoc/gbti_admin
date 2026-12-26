import type { SessionRole } from './auth/session';

export interface MenuItem {
  href: string;
  label: string;
  /** 제한 계정(viewer)에만 보이는 메뉴 */
  viewerOnly?: boolean;
}

const MENU: MenuItem[] = [
  { href: '/', label: '개요' },
  { href: '/last-seen', label: '마지막 접속 기록' },
  { href: '/avg-join', label: '평균 접속 시간대' },
  { href: '/idle', label: '잠수 시간' },
  { href: '/pair', label: '끼리끼리 검색기' },
  { href: '/pair-timer', label: '끼리끼리 타이머' },
  // 임시 비활성화: { href: '/off-control', label: '온 오프 컨트롤 유저' },
  { href: '/departed', label: '탈퇴 유저' },
  { href: '/teams', label: '멤버 구성 편집기', viewerOnly: true },
  { href: '/policy', label: '회의록' },
];
/** 개요 전용 계정에 보이는 메뉴 */
const GUEST_PATHS = ['/', '/pair-timer', '/departed', '/policy'];
const OTHER_PAGES = ['/last-seen', '/avg-join', '/idle', '/pair', '/pair-timer', '/off-control', '/departed', '/teams', '/policy'];

export function menuFor(role: SessionRole): MenuItem[] {
  if (role === 'guest') return MENU.filter((m) => GUEST_PATHS.includes(m.href));
  return MENU.filter((m) => !m.viewerOnly || role === 'viewer');
}

const isUnder = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** 현재 메뉴인지. 멤버 상세처럼 메뉴에 없는 화면은 개요에 속하는 것으로 본다 */
export function isMenuActive(href: string, pathname: string): boolean {
  return href === '/' ? !OTHER_PAGES.some((p) => isUnder(pathname, p)) : isUnder(pathname, href);
}
