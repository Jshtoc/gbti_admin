'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { isMenuActive, menuFor } from '@/lib/menu';

import styles from './TabNav.module.css';

/** 상단 탭 메뉴 */
export function TabNav({ guest = false }: { guest?: boolean }) {
  const pathname = usePathname();

  return (
    <nav className={`container ${styles.nav}`} aria-label="메뉴">
      {menuFor(guest).map((tab) => (
        <Link key={tab.href} href={tab.href} className={styles.tab} aria-current={isMenuActive(tab.href, pathname) ? 'page' : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
