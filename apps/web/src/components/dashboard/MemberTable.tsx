'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

import type { MemberActivity } from '@gbti/db';

import { Avatar } from '@/components/ui/Avatar';
import { LinkPending } from '@/components/ui/LinkPending';
import { MemberLink } from '@/components/ui/MemberLink';
import { formatDuration, formatLastSeen } from '@/lib/format';
import { matchesMember } from '@/lib/memberSearch';
import type { MemberSortKey } from '@/lib/memberSort';
import { overviewHref, periodHref, type OverviewQuery } from '@/lib/overviewQuery';

import searchStyles from './LastSeenList.module.css';
import styles from './MemberTable.module.css';

interface MemberTableProps {
  members: MemberActivity[];
  query: OverviewQuery;
  /** false면 멤버 이름을 링크로 만들지 않는다 (개요 전용 계정) */
  linked?: boolean;
  /** 표 위에 멤버 검색(이름·아이디·초성)을 둔다. 입력하는 대로 표가 걸러진다 */
  searchable?: boolean;
  /** 서버 렌더 시각 (hydration 시 "N분 전" 표기가 어긋나지 않게 고정) */
  nowMs: number;
}

const COLUMNS: { key: MemberSortKey; label: string }[] = [
  { key: 'voice', label: '음성' },
  { key: 'lastSeen', label: '마지막 접속' },
];

/** PC는 표, 모바일(640px 이하)은 카드 목록으로 보여준다 */
export function MemberTable({ members, query, linked = true, searchable = false, nowMs }: MemberTableProps) {
  const [text, setText] = useState('');
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  // 걸러도 순위는 전체 기준 그대로 보여준다
  const rows = useMemo(
    () => members.map((member, index) => ({ m: member, rank: index + 1 })).filter(({ m }) => matchesMember(m, text)),
    [members, text],
  );
  const sort = query.sort ?? 'voice';
  const sortHref = (key: MemberSortKey) => overviewHref({ ...query, sort: key }, 'members');
  const detailHref = (userId: string) => periodHref(`/members/${userId}`, query.period);

  return (
    <>
      {searchable && (
        <div className={searchStyles.search}>
          <svg className={searchStyles.searchIcon} width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M9.5 9.5L12.5 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            className={searchStyles.input}
            aria-label="멤버 검색"
            placeholder="이름·아이디·초성 검색"
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <p className={searchStyles.count} role="status">
            <span className={searchStyles.num}>{rows.length}</span> / {members.length}명
          </p>
        </div>
      )}

      <div className={styles.wrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.rankCol}>
                #
              </th>
              <th scope="col">멤버</th>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={styles.num}
                  aria-sort={col.key === sort ? 'descending' : undefined}
                >
                  <Link
                    href={sortHref(col.key)}
                    className={styles.sortLink}
                    data-active={col.key === sort || undefined}
                    scroll={false}
                  >
                    {col.label}
                    <span aria-hidden="true">{col.key === sort ? ' ↓' : ''}</span>
                    <LinkPending size={10} />
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length + 2} className={styles.empty}>
                  검색 결과가 없습니다.
                </td>
              </tr>
            )}
            {rows.map(({ m, rank }) => (
              <tr key={m.userId} data-selected={m.userId === query.member || undefined}>
                <td className={styles.rankCol}>{rank}</td>
                <td>
                  <MemberLink href={detailHref(m.userId)} linked={linked} member={m} className={styles.member}>
                    <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                    <span className={styles.names}>
                      <span className={styles.displayName}>{m.displayName}</span>
                      <span className={styles.username}>@{m.username}</span>
                    </span>
                    {linked && <LinkPending size={12} />}
                  </MemberLink>
                </td>
                <td className={styles.num}>{formatDuration(m.voiceSeconds)}</td>
                <td className={styles.num}>{formatLastSeen(m.lastSeenAt, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.mobile}>
        <nav className={styles.sortChips} aria-label="정렬 기준">
          {COLUMNS.map((col) => (
            <Link
              key={col.key}
              href={sortHref(col.key)}
              className={styles.chip}
              aria-current={col.key === sort ? 'true' : undefined}
              scroll={false}
            >
              {col.label}
              <LinkPending size={10} />
            </Link>
          ))}
        </nav>

        {rows.length === 0 && <p className={styles.empty}>검색 결과가 없습니다.</p>}
        <ol className={styles.cards}>
          {rows.map(({ m, rank }) => (
            <li key={m.userId}>
              <MemberLink
                href={detailHref(m.userId)}
                linked={linked}
                member={m}
                className={styles.card}
                data-selected={m.userId === query.member || undefined}
              >
                <span className={styles.cardHead}>
                  <span className={styles.cardRank}>{rank}</span>
                  <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                  <span className={styles.names}>
                    <span className={styles.displayName}>{m.displayName}</span>
                    <span className={styles.username}>@{m.username}</span>
                  </span>
                  {linked && (
                    <span className={styles.cardPending}>
                      <LinkPending size={12} />
                    </span>
                  )}
                </span>
                <dl className={styles.cardStats}>
                  <div data-active={sort === 'voice' || undefined}>
                    <dt>음성</dt>
                    <dd>{formatDuration(m.voiceSeconds)}</dd>
                  </div>
                  <div data-active={sort === 'lastSeen' || undefined}>
                    <dt>마지막 접속</dt>
                    <dd>{formatLastSeen(m.lastSeenAt, now)}</dd>
                  </div>
                </dl>
              </MemberLink>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
