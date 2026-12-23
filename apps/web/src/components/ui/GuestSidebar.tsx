import Link from 'next/link';

import { logout } from '@/app/login/actions';

import styles from './GuestSidebar.module.css';
import { SideNav } from './SideNav';

/** 개요 전용 계정의 PC(1024px 이상) 왼쪽 고정 메뉴. 그보다 좁으면 숨기고 SiteHeader를 쓴다 */
export function GuestSidebar({ dataSource }: { dataSource: 'db' | 'mock' }) {
  return (
    <aside className={styles.sidebar}>
      <Link href="/" className={styles.brand}>
        GBTI<span className={styles.brandSub}>Admin</span>
      </Link>
      <SideNav />
      <div className={styles.foot}>
        <p className={styles.status} data-source={dataSource}>
          <span className={styles.dot} aria-hidden="true" />
          {dataSource === 'db' ? 'Live · PostgreSQL' : 'Mock data'}
        </p>
        <form action={logout}>
          <button type="submit" className={styles.logout}>
            로그아웃
          </button>
        </form>
      </div>
    </aside>
  );
}
