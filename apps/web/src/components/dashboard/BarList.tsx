import Link from 'next/link';

import { LinkPending } from '@/components/ui/LinkPending';
import { formatDuration } from '@/lib/format';

import styles from './BarList.module.css';

export interface BarListItem {
  key: string;
  label: React.ReactNode;
  /** 막대 길이 기준 값 */
  value: number;
  /** 오른쪽에 표시할 값. 없으면 value를 초 단위 시간으로 표시 */
  valueText?: string;
  href?: string;
  /** 막대 아래에 붙는 추가 내용 (예: 스레드 목록) */
  detail?: React.ReactNode;
}

interface BarListProps {
  items: BarListItem[];
  emptyText: string;
  /** 1위부터 순번 표시 */
  ranked?: boolean;
  /** 순번 시작값 (나눠서 보여줄 때 9위부터 등). 기본 1 */
  rankStart?: number;
  /** 막대 길이 기준 최댓값. 없으면 이 목록의 최댓값 (여러 목록을 같은 기준으로 맞출 때 사용) */
  maxValue?: number;
}

/** 순위형 가로 막대 목록 (듀오 랭킹, 방 종류, 함께한 멤버, 게임별 시간) */
export function BarList({ items, emptyText, ranked = false, rankStart = 1, maxValue }: BarListProps) {
  if (items.length === 0) return <p className={styles.empty}>{emptyText}</p>;

  const max = maxValue ?? Math.max(...items.map((i) => i.value));

  return (
    <ol className={styles.list}>
      {items.map((item, index) => {
        const body = (
          <>
            {ranked && <span className={styles.rank}>{String(rankStart + index).padStart(2, '0')}</span>}
            <span className={styles.main}>
              <span className={styles.row}>
                <span className={styles.label}>{item.label}</span>
                <span className={styles.value}>{item.valueText ?? formatDuration(item.value)}</span>
              </span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.fill} style={{ width: `${max > 0 ? (item.value / max) * 100 : 0}%` }} />
              </span>
            </span>
          </>
        );

        return (
          // 전체 1위만 강조 (나눠 보여줄 때 다른 칸의 첫 줄은 제외)
          <li key={item.key} data-top={rankStart + index === 1 || undefined}>
            {item.href ? (
              <Link href={item.href} className={`${styles.item} ${styles.link}`}>
                {body}
                <LinkPending size={12} />
              </Link>
            ) : (
              <div className={styles.item}>{body}</div>
            )}
            {item.detail && <div className={styles.detail} data-ranked={ranked || undefined}>{item.detail}</div>}
          </li>
        );
      })}
    </ol>
  );
}
