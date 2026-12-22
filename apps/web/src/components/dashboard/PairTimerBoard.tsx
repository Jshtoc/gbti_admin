'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';

import type { MemberListItem, MemberRef } from '@gbti/db';

import { Avatar } from '@/components/ui/Avatar';
import { Spinner } from '@/components/ui/Spinner';
import { formatDateTime, formatDuration } from '@/lib/format';

import { MemberSelect } from './MemberSelect';
import formStyles from './PairSearch.module.css';
import styles from './PairTimerBoard.module.css';

/** 서버에서 직렬화해 넘기는 타이머 (Date 대신 epoch ms) */
export interface PairTimerRow {
  id: number;
  a: MemberRef;
  b: MemberRef;
  registeredAtMs: number;
  releaseAtMs: number;
  /** 위반 기록 (최근 순). endedAtMs null = 지금도 같은 방 */
  violations: { channelName: string; startedAtMs: number; endedAtMs: number | null }[];
}

interface PairTimerBoardProps {
  members: MemberListItem[];
  timers: PairTimerRow[];
  /** 서버 렌더 시각 (hydration 때 남은 시간 표기가 어긋나지 않게 처음엔 이 값으로 그린다) */
  nowMs: number;
  days: number;
  /** 등록 취소·기록 삭제 버튼 (관리자·제한 계정만) */
  canDelete: boolean;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** 남은 시간 → "13일 4시간" / "5시간 12분" / "12분" */
function formatRemaining(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / MIN));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h > 0 ? `${d}일 ${h}시간` : `${d}일`;
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  return `${m}분`;
}

async function request(method: 'POST' | 'DELETE', body: unknown): Promise<string | null> {
  try {
    const res = await fetch('/api/pair-timers', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => null)) as { error?: string } | null;
    return data?.error ?? '요청에 실패했습니다.';
  } catch {
    return '네트워크 오류가 발생했습니다.';
  }
}

/** 끼리끼리 타이머: 두 멤버를 등록하고, 격리 중(남은 시간)·격리 해제 목록을 보여준다 */
export function PairTimerBoard({ members, timers, nowMs, days, canDelete }: PairTimerBoardProps) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [first, setFirst] = useState<string>();
  const [second, setSecond] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1분마다 남은 시간을 다시 그린다 (해제 시각이 지나면 해제 목록으로 넘어간다)
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [nowMs]);

  const active = useMemo(() => timers.filter((t) => t.releaseAtMs > now), [timers, now]);
  const released = useMemo(
    () => timers.filter((t) => t.releaseAtMs <= now).sort((x, y) => y.releaseAtMs - x.releaseAtMs || y.id - x.id),
    [timers, now],
  );

  const same = first !== undefined && first === second;
  const ready = first !== undefined && second !== undefined && !same;
  const busy = submitting || isRefreshing;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || busy) return;
    setSubmitting(true);
    setError(null);
    const err = await request('POST', { a: first, b: second });
    setSubmitting(false);
    if (err) {
      setError(err);
      return;
    }
    setFirst(undefined);
    setSecond(undefined);
    startTransition(() => router.refresh());
  };

  const onDeleted = () => startTransition(() => router.refresh());

  return (
    <>
      <form className={formStyles.form} onSubmit={onSubmit}>
        <MemberSelect label="1번째 멤버" members={members} value={first} onChange={setFirst} />
        <span className={formStyles.amp} aria-hidden="true">
          &amp;
        </span>
        <MemberSelect label="2번째 멤버" members={members} value={second} onChange={setSecond} />
        <button type="submit" className={formStyles.submit} disabled={!ready || busy} aria-busy={busy}>
          {busy ? <Spinner size={14} label="등록 중" /> : '등록'}
        </button>
        {same && <p className={formStyles.hint}>서로 다른 두 멤버를 골라주세요.</p>}
        {error && (
          <p className={formStyles.hint} role="alert">
            {error}
          </p>
        )}
        <p className={styles.formNote}>등록한 시각부터 {days}일 뒤에 격리 해제됩니다.</p>
      </form>

      <div className={styles.group}>
        <h2 className={styles.groupTitle}>
          격리 중 <span className={styles.num}>{active.length}</span>
        </h2>
        {active.length === 0 ? (
          <p className={styles.empty}>격리 중인 끼리끼리가 없습니다.</p>
        ) : (
          <ul className={styles.list}>
            {active.map((t) => (
              <TimerCard key={t.id} timer={t} now={now} canDelete={canDelete} onDeleted={onDeleted} />
            ))}
          </ul>
        )}
      </div>

      <div className={styles.group}>
        <h2 className={styles.groupTitle}>
          격리 해제 <span className={styles.num}>{released.length}</span>
        </h2>
        {released.length === 0 ? (
          <p className={styles.empty}>격리 해제된 기록이 없습니다.</p>
        ) : (
          <ul className={styles.list}>
            {released.map((t) => (
              <TimerCard key={t.id} timer={t} now={now} canDelete={canDelete} onDeleted={onDeleted} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function TimerCard({
  timer,
  now,
  canDelete,
  onDeleted,
}: {
  timer: PairTimerRow;
  now: number;
  canDelete: boolean;
  onDeleted: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [showViolations, setShowViolations] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isReleased = timer.releaseAtMs <= now;
  const total = timer.releaseAtMs - timer.registeredAtMs;
  const remaining = timer.releaseAtMs - now;
  const progress = isReleased ? 100 : Math.min(100, Math.max(0, ((now - timer.registeredAtMs) / total) * 100));
  const dDay = Math.ceil(remaining / DAY);
  const violationSeconds = timer.violations.reduce(
    (sum, v) => sum + Math.max(0, ((v.endedAtMs ?? now) - v.startedAtMs) / 1000),
    0,
  );
  const together = timer.violations.some((v) => v.endedAtMs === null);

  // 확인 상태는 3초 뒤 풀린다 (실수로 한 번 누른 것 방지)
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  const onDelete = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setDeleting(true);
    setError(null);
    const err = await request('DELETE', { id: timer.id });
    setDeleting(false);
    setConfirming(false);
    if (err) setError(err);
    else onDeleted();
  };

  return (
    <li className={styles.card} data-released={isReleased || undefined}>
      <div className={styles.head}>
        <span className={styles.pair}>
          <span className={styles.who}>
            <Avatar name={timer.a.displayName} src={timer.a.avatarUrl} size="sm" />
            <span className={styles.name}>{timer.a.displayName}</span>
          </span>
          <span className={styles.amp} aria-hidden="true">
            &amp;
          </span>
          <span className={styles.who}>
            <Avatar name={timer.b.displayName} src={timer.b.avatarUrl} size="sm" />
            <span className={styles.name}>{timer.b.displayName}</span>
          </span>
        </span>
        <span className={styles.badges}>
          {timer.violations.length > 0 && <span className={styles.badgeViolation}>위반 {timer.violations.length}</span>}
          {isReleased ? (
            <span className={styles.badgeDone}>격리 해제</span>
          ) : (
            <span className={styles.badge}>D-{dDay}</span>
          )}
        </span>
      </div>

      <div className={styles.countdown}>
        {isReleased ? (
          <span className={styles.remainingDone}>격리 해제됨</span>
        ) : (
          <span className={styles.remaining}>
            <span className={styles.remainingNum}>{formatRemaining(remaining)}</span> 남음
          </span>
        )}
      </div>

      <div
        className={styles.bar}
        role="progressbar"
        aria-label="격리 기간 경과"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <span className={styles.fill} style={{ width: `${progress}%` }} />
      </div>

      <div className={styles.violations} data-has={timer.violations.length > 0 || undefined}>
        {timer.violations.length === 0 ? (
          <p className={styles.noViolation}>위반 기록 없음</p>
        ) : (
          <>
            <button
              type="button"
              className={styles.violationToggle}
              aria-expanded={showViolations}
              onClick={() => setShowViolations((v) => !v)}
            >
              <span>
                {together && <span className={styles.liveDot} aria-hidden="true" />}
                {together ? '지금 같은 음성방에 있음 · ' : ''}위반 <span className={styles.violationNum}>{timer.violations.length}</span>회 · 함께 있던 시간{' '}
                <span className={styles.violationNum}>{formatDuration(violationSeconds)}</span>
              </span>
              <span className={styles.chevron} aria-hidden="true">
                {showViolations ? '접기' : '기록 보기'}
              </span>
            </button>
            {showViolations && (
              <ul className={styles.violationList}>
                {timer.violations.map((v) => (
                  <li key={`${v.startedAtMs}-${v.channelName}`} className={styles.violationItem}>
                    <span className={styles.violationWhen}>
                      {formatDateTime(new Date(v.startedAtMs))} ~ {v.endedAtMs === null ? '지금' : formatDateTime(new Date(v.endedAtMs))}
                    </span>
                    <span className={styles.violationChannel}>{v.channelName}</span>
                    <span className={styles.violationDur}>
                      {v.endedAtMs === null ? '진행 중 · ' : ''}
                      {formatDuration(((v.endedAtMs ?? now) - v.startedAtMs) / 1000)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      <div className={styles.foot}>
        <dl className={styles.times}>
          <div>
            <dt>등록</dt>
            <dd>{formatDateTime(new Date(timer.registeredAtMs))}</dd>
          </div>
          <div>
            <dt>해제</dt>
            <dd>{formatDateTime(new Date(timer.releaseAtMs))}</dd>
          </div>
        </dl>
        {canDelete && (
          <button
            type="button"
            className={styles.delete}
            data-confirm={confirming || undefined}
            onClick={onDelete}
            disabled={deleting}
            aria-busy={deleting}
          >
            {deleting ? <Spinner size={12} label="삭제 중" /> : confirming ? '정말 삭제?' : isReleased ? '기록 삭제' : '등록 취소'}
          </button>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
