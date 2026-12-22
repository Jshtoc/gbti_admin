import { PAIR_TIMER_DAYS } from '@gbti/db/pairTimer';

import { PairTimerBoard, type PairTimerRow } from '@/components/dashboard/PairTimerBoard';
import { PageHero } from '@/components/ui/PageHero';
import { requireFullAccess } from '@/lib/auth/server';
import { getRepository } from '@/lib/repository';

import styles from '../dashboard.module.css';

// 등록·해제가 계속 바뀌므로 정적 생성하지 않는다
export const dynamic = 'force-dynamic';

export default async function PairTimerPage() {
  await requireFullAccess('/pair-timer');
  const repo = await getRepository();
  const [members, timers] = await Promise.all([repo.getMembers(), repo.getPairTimers()]);

  const rows: PairTimerRow[] = timers.map((t) => ({
    id: t.id,
    a: t.a,
    b: t.b,
    registeredAtMs: t.registeredAt.getTime(),
    releaseAtMs: t.releaseAt.getTime(),
    violations: t.violations.map((v) => ({
      channelName: v.channelName,
      startedAtMs: v.startedAt.getTime(),
      endedAtMs: v.endedAt?.getTime() ?? null,
    })),
  }));

  return (
    <div className="container">
      <PageHero
        eyebrow="Pair timer"
        title="끼리끼리 타이머"
        description={`멤버 두 명을 등록하면 등록 시각부터 ${PAIR_TIMER_DAYS}일 뒤 끼리끼리 격리 해제 · 격리 중 같은 음성 채널에 함께 있으면 위반 기록`}
      />
      <section className={styles.section}>
        <PairTimerBoard members={members} timers={rows} nowMs={Date.now()} days={PAIR_TIMER_DAYS} />
      </section>
    </div>
  );
}
