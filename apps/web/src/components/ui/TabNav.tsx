'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import type { SessionRole } from '@/lib/auth/session';
import { isMenuActive, menuFor } from '@/lib/menu';

import styles from './TabNav.module.css';

/** 상단 탭 메뉴 */
export function TabNav({ role }: { role: SessionRole }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  // 좁은 화면에서 메뉴가 넘치면 현재 탭이 가운데 오도록 가로로만 옮긴다 (페이지 스크롤은 건드리지 않음)
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !tab) return;
    const navBox = nav.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    nav.scrollLeft += tabBox.left + tabBox.width / 2 - (navBox.left + navBox.width / 2);
  }, [pathname]);

  return (
    <nav ref={navRef} className={`container ${styles.nav}`} aria-label="메뉴">
      {menuFor(role).map((tab) => (
        <Link key={tab.href} href={tab.href} className={styles.tab} aria-current={isMenuActive(tab.href, pathname) ? 'page' : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
