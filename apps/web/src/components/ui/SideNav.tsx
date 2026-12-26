'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { isMenuActive, menuFor } from '@/lib/menu';

import { LinkPending } from './LinkPending';
import styles from './GuestSidebar.module.css';

/** 메뉴 아이콘 (18px 선 아이콘) */
const ICONS: Record<string, React.ReactNode> = {
  '/': <path d="M2.5 2.5h5v6h-5zM10.5 2.5h5v3.5h-5zM10.5 9h5v6.5h-5zM2.5 11.5h5v4h-5z" />,
  '/pair-timer': <path d="M9 16a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM9 7v3l2 1.5M7 1.5h4" />,
  '/departed': <path d="M7 2.5H3v13h4M11.5 5.5L15 9l-3.5 3.5M15 9H7" />,
  '/policy': <path d="M4 2h7l3.5 3.5V16H4zM7 8h4.5M7 11.5h4.5" />,
};

/** 왼쪽 사이드바의 메뉴 목록 (개요 전용 계정) */
export function SideNav() {
  const pathname = usePathname();

  return (
    <nav className={styles.nav} aria-label="메뉴">
      {menuFor('guest').map((item) => (
        <Link key={item.href} href={item.href} className={styles.item} aria-current={isMenuActive(item.href, pathname) ? 'page' : undefined}>
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {ICONS[item.href]}
          </svg>
          {item.label}
          <span className={styles.pending}>
            <LinkPending size={12} />
          </span>
        </Link>
      ))}
    </nav>
  );
}
