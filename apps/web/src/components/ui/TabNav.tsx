'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import styles from './TabNav.module.css';

const TABS = [
  { href: '/', label: '개요' },
  { href: '/last-seen', label: '마지막 접속 기록' },
  { href: '/avg-join', label: '평균 접속 시간대' },
  { href: '/idle', label: '잠수 시간' },
  { href: '/pair', label: '끼리끼리 검색기' },
  { href: '/pair-timer', label: '끼리끼리 타이머' },
  // 임시 비활성화: { href: '/off-control', label: '온 오프 컨트롤 유저' },
  { href: '/departed', label: '탈퇴 유저' },
  { href: '/policy', label: '회의록' },
];
/** 개요 전용 계정에 보이는 탭 */
const GUEST_TABS = ['/', '/pair-timer', '/departed', '/policy'];
const OTHER_PAGES = ['/last-seen', '/avg-join', '/idle', '/pair', '/pair-timer', '/off-control', '/departed', '/policy'];

/** 상단 탭 메뉴. 멤버 상세는 개요에 속하는 화면으로 본다 */
export function TabNav({ guest = false }: { guest?: boolean }) {
  const pathname = usePathname();
  const tabs = guest ? TABS.filter((t) => GUEST_TABS.includes(t.href)) : TABS;
  const isActive = (href: string) => (href === '/' ? !OTHER_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav className={`container ${styles.nav}`} aria-label="메뉴">
      {tabs.map((tab) => (
        <Link key={tab.href} href={tab.href} className={styles.tab} aria-current={isActive(tab.href) ? 'page' : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
