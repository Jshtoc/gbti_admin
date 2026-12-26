import Link from 'next/link';

import { logout } from '@/app/login/actions';
import type { SessionRole } from '@/lib/auth/session';

import styles from './SiteHeader.module.css';
import { TabNav } from './TabNav';

interface SiteHeaderProps {
  dataSource: 'db' | 'mock';
  /** null = 비로그인. 계정마다 보이는 탭이 다르고, 개요 전용 계정은 PC에서 이 헤더 대신 GuestSidebar를 쓴다 */
  role: SessionRole | null;
}

export function SiteHeader({ dataSource, role }: SiteHeaderProps) {
  return (
    <header className={styles.header}>
      <div className={`container ${styles.inner}`}>
        <Link href="/" className={styles.brand}>
          GBTI<span className={styles.brandSub}>Admin</span>
        </Link>
        <div className={styles.right}>
          <div className={styles.status} data-source={dataSource}>
            <span className={styles.dot} aria-hidden="true" />
            {dataSource === 'db' ? 'Live · PostgreSQL' : 'Mock data'}
          </div>
          {role && (
            <form action={logout}>
              <button type="submit" className={styles.logout}>
                로그아웃
              </button>
            </form>
          )}
        </div>
      </div>
      {role && <TabNav role={role} />}
    </header>
  );
}
