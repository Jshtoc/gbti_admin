import { TeamEditor } from '@/components/dashboard/TeamEditor';
import { PageHero } from '@/components/ui/PageHero';
import { requireViewer } from '@/lib/auth/server';
import { getRepository } from '@/lib/repository';

import styles from '../dashboard.module.css';

export const dynamic = 'force-dynamic';

export default async function TeamsPage() {
  await requireViewer('/teams');
  const repo = await getRepository();
  const [members, teams] = await Promise.all([repo.getMembers(), repo.getTeams()]);

  return (
    <div className="container">
      <PageHero
        eyebrow="Team builder"
        title="멤버 구성 편집기"
        description="팀을 만들어 멤버를 추가하고, 드래그해서 다른 팀으로 옮기세요 · 왕관을 누르면 팀 리더로 지정 · G는 고인물, N은 뉴비 표시 · 바뀐 내용은 바로 저장"
      />
      <section className={styles.section}>
        <TeamEditor members={members} teams={teams} />
      </section>
    </div>
  );
}
