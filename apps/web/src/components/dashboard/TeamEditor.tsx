'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { MemberListItem, MemberRef, Team, TeamMember } from '@gbti/db';
import { TEAM_MARKS, TEAM_NAME_MAX, type TeamMark } from '@gbti/db/team';

import { Avatar } from '@/components/ui/Avatar';
import { Spinner } from '@/components/ui/Spinner';

import formStyles from './PairSearch.module.css';
import styles from './TeamEditor.module.css';
import { TeamMemberDialog } from './TeamMemberDialog';

interface TeamEditorProps {
  members: MemberListItem[];
  teams: Team[];
}

const MARKS: Record<TeamMark, { letter: string; label: string }> = {
  veteran: { letter: 'G', label: '고인물' },
  newbie: { letter: 'N', label: '뉴비' },
};

interface Dragging {
  member: TeamMember;
  fromTeamId: number;
}

type Result = { ok: true; data: { id?: number } } | { ok: false; error: string };

async function request(path: string, method: string, body: unknown): Promise<Result> {
  try {
    const res = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as { id?: number; error?: string } | null;
    return res.ok ? { ok: true, data: data ?? {} } : { ok: false, error: data?.error ?? '저장하지 못했습니다.' };
  } catch {
    return { ok: false, error: '네트워크 오류로 저장하지 못했습니다.' };
  }
}

/** 멤버를 팀에서 뺀 상태. 리더였으면 해제된다 (서버와 같은 규칙) */
const without = (team: Team, userId: string): Team => ({
  ...team,
  leaderUserId: team.leaderUserId === userId ? null : team.leaderUserId,
  members: team.members.filter((m) => m.userId !== userId),
});

/** 다음 팀 기본 이름: "1팀", "2팀"… 중 아직 없는 것 */
function nextTeamName(teams: Team[]): string {
  let n = teams.length + 1;
  while (teams.some((t) => t.name === `${n}팀`)) n++;
  return `${n}팀`;
}

/** 멤버 구성 편집기: 팀 생성, 멤버 추가·삭제·드래그 이동, 리더 지정. 화면을 먼저 바꾸고 저장한다 */
export function TeamEditor({ members, teams: savedTeams }: TeamEditorProps) {
  const router = useRouter();
  const [teams, setTeams] = useState(savedTeams);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  /** 멤버 추가 팝업을 연 팀 */
  const [addingTo, setAddingTo] = useState<number | null>(null);

  // 저장은 누른 순서대로 하나씩 보낸다 (추가 직후 리더 지정처럼 순서가 중요한 경우)
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  // 서버 데이터가 새로 오면 맞춘다. 저장 중이면 아직 옛 상태이므로 건너뛴다 (끝나면 다시 받아온다)
  useEffect(() => {
    if (pending.current === 0) setTeams(savedTeams);
  }, [savedTeams]);

  const save = async (path: string, method: string, body: unknown): Promise<Result> => {
    setError(null);
    pending.current++;
    const task = queue.current.then(() => request(path, method, body));
    queue.current = task;
    const result = await task;
    pending.current--;
    if (!result.ok) setError(result.error);
    if (pending.current === 0) router.refresh();
    return result;
  };

  const unassigned = useMemo(() => {
    const assigned = new Set(teams.flatMap((t) => t.members.map((m) => m.userId)));
    return members.filter((m) => !assigned.has(m.userId));
  }, [members, teams]);

  const onCreate = async () => {
    setCreating(true);
    const name = nextTeamName(teams);
    const result = await save('/api/teams', 'POST', { name });
    setCreating(false);
    const id = result.ok ? result.data.id : undefined;
    if (id === undefined) return;
    setTeams((prev) => (prev.some((t) => t.id === id) ? prev : [...prev, { id, name, leaderUserId: null, members: [] }]));
  };

  const onRename = (id: number, name: string) => {
    setTeams((prev) => prev.map((t) => (t.id === id ? { ...t, name } : t)));
    void save('/api/teams', 'PATCH', { id, name });
  };

  const onDeleteTeam = (id: number) => {
    setTeams((prev) => prev.filter((t) => t.id !== id));
    void save('/api/teams', 'DELETE', { id });
  };

  /** 추가와 이동은 같은 동작: 어느 팀에 있든 빼서 대상 팀 끝에 넣는다 */
  const onAssign = (teamId: number, added: TeamMember[]) => {
    setTeams((prev) =>
      prev.map((t) => {
        const rest = added.reduce((team, m) => without(team, m.userId), t);
        return t.id === teamId ? { ...rest, members: [...rest.members, ...added] } : rest;
      }),
    );
    void save('/api/teams/members', 'PUT', { teamId, userIds: added.map((m) => m.userId) });
  };

  const onRemove = (teamId: number, userId: string) => {
    setTeams((prev) => prev.map((t) => (t.id === teamId ? without(t, userId) : t)));
    void save('/api/teams/members', 'DELETE', { teamId, userId });
  };

  const onMarks = (teamId: number, userId: string, marks: TeamMark[]) => {
    setTeams((prev) =>
      prev.map((t) => (t.id === teamId ? { ...t, members: t.members.map((m) => (m.userId === userId ? { ...m, marks } : m)) } : t)),
    );
    void save('/api/teams/members', 'PATCH', { teamId, userId, marks });
  };

  const onLeader = (id: number, leaderUserId: string | null) => {
    setTeams((prev) => prev.map((t) => (t.id === id ? { ...t, leaderUserId } : t)));
    void save('/api/teams', 'PATCH', { id, leaderUserId });
  };

  const addingTeam = teams.find((t) => t.id === addingTo);

  return (
    <>
      <div className={styles.toolbar}>
        <button type="button" className={formStyles.submit} onClick={onCreate} disabled={creating} aria-busy={creating}>
          {creating ? <Spinner size={14} label="팀 생성 중" /> : '팀 생성하기'}
        </button>
        <p className={styles.summary}>
          팀 <span className={styles.num}>{teams.length}</span>개 · 팀 없는 멤버 <span className={styles.num}>{unassigned.length}</span>명
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>

      {teams.length === 0 ? (
        <p className={styles.noTeams}>아직 팀이 없습니다. 팀 생성하기를 눌러 첫 팀을 만들어보세요.</p>
      ) : (
        <ul className={styles.grid}>
          {teams.map((team) => (
            <TeamCard
              key={team.id}
              team={team}
              onOpenAdd={() => setAddingTo(team.id)}
              dragging={dragging}
              onDragging={setDragging}
              onRename={(name) => onRename(team.id, name)}
              onDelete={() => onDeleteTeam(team.id)}
              onDropMember={(member) => onAssign(team.id, [member])}
              onRemove={(userId) => onRemove(team.id, userId)}
              onLeader={(userId) => onLeader(team.id, userId)}
              onMarks={(userId, marks) => onMarks(team.id, userId, marks)}
            />
          ))}
        </ul>
      )}

      {addingTeam && (
        <TeamMemberDialog
          key={addingTeam.id}
          teamName={addingTeam.name}
          candidates={unassigned}
          onAdd={(added) => onAssign(addingTeam.id, added.map((m) => ({ ...m, marks: [] })))}
          onClose={() => setAddingTo(null)}
        />
      )}
    </>
  );
}

interface TeamCardProps {
  team: Team;
  onOpenAdd: () => void;
  dragging: Dragging | null;
  onDragging: (dragging: Dragging | null) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  onDropMember: (member: TeamMember) => void;
  onRemove: (userId: string) => void;
  onLeader: (userId: string | null) => void;
  onMarks: (userId: string, marks: TeamMark[]) => void;
}

function TeamCard({ team, onOpenAdd, dragging, onDragging, onRename, onDelete, onDropMember, onRemove, onLeader, onMarks }: TeamCardProps) {
  const [over, setOver] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // 리더를 맨 위에, 나머지는 들어온 순서 그대로
  const isLeaderOf = (m: MemberRef) => m.userId === team.leaderUserId;
  const ordered = [...team.members.filter(isLeaderOf), ...team.members.filter((m) => !isLeaderOf(m))];
  const canDrop = dragging !== null && dragging.fromTeamId !== team.id;

  // 확인 상태는 3초 뒤 풀린다 (실수로 한 번 누른 것 방지)
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3000);
    return () => clearTimeout(t);
  }, [confirming]);

  return (
    <li
      className={styles.card}
      data-over={(canDrop && over) || undefined}
      onDragOver={(e) => {
        if (!canDrop) return;
        e.preventDefault(); // 놓을 수 있는 곳으로 표시
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={(e) => {
        // 카드 안의 자식 사이를 오갈 때는 무시
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        setOver(false);
        if (!canDrop) return;
        e.preventDefault();
        onDropMember(dragging.member);
        onDragging(null);
      }}
    >
      <div className={styles.head}>
        <TeamName key={team.name} name={team.name} onRename={onRename} />
        <span className={styles.count}>{team.members.length}명</span>
        <button
          type="button"
          className={styles.deleteTeam}
          data-confirm={confirming || undefined}
          onClick={() => (confirming ? onDelete() : setConfirming(true))}
        >
          {confirming ? '정말 삭제?' : '팀 삭제'}
        </button>
      </div>

      <button type="button" className={styles.add} aria-haspopup="dialog" onClick={onOpenAdd}>
        + 멤버 추가
      </button>

      {team.members.length === 0 ? (
        <p className={styles.empty}>멤버를 추가하거나 여기로 끌어다 놓으세요</p>
      ) : (
        <ul className={styles.members}>
          {ordered.map((m) => {
            const isLeader = isLeaderOf(m);
            return (
              <li
                key={m.userId}
                className={styles.member}
                draggable
                data-dragging={dragging?.member.userId === m.userId || undefined}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', m.displayName); // 파이어폭스는 데이터가 있어야 드래그가 시작된다
                  onDragging({ member: m, fromTeamId: team.id });
                }}
                onDragEnd={() => onDragging(null)}
              >
                <span className={styles.avatar}>
                  <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                </span>
                <span className={styles.who}>
                  <span className={styles.name} title={m.displayName}>
                    {m.displayName}
                  </span>
                  {(isLeader || m.marks.length > 0) && (
                    <span className={styles.badges}>
                      {isLeader && <span className={styles.badge}>리더</span>}
                      {m.marks.map((mark) => (
                        <span key={mark} className={styles.badge} data-mark={mark} title={MARKS[mark].label}>
                          {MARKS[mark].letter}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span className={styles.actions}>
                  {TEAM_MARKS.map((mark) => {
                    const { letter, label } = MARKS[mark];
                    const isOn = m.marks.includes(mark);
                    return (
                      <button
                        key={mark}
                        type="button"
                        className={styles.mark}
                        data-mark={mark}
                        aria-pressed={isOn}
                        aria-label={`${m.displayName} ${label} 표시`}
                        title={isOn ? `${label} 표시 해제` : `${label} 표시`}
                        onClick={() => onMarks(m.userId, TEAM_MARKS.filter((x) => (x === mark ? !isOn : m.marks.includes(x))))}
                      >
                        {letter}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={styles.crown}
                    aria-pressed={isLeader}
                    aria-label={`${m.displayName} 팀 리더`}
                    title={isLeader ? '리더 해제' : '리더로 지정'}
                    onClick={() => onLeader(isLeader ? null : m.userId)}
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill={isLeader ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
                      <path d="M2 4.5l3 3 3-4.5 3 4.5 3-3-1.2 8H3.2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={styles.remove}
                    aria-label={`${m.displayName} 팀에서 삭제`}
                    title="팀에서 삭제"
                    onClick={() => onRemove(m.userId)}
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
                    </svg>
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** 바로 고칠 수 있는 팀 이름. Enter나 바깥 클릭으로 저장, Esc나 빈 값이면 되돌린다 */
function TeamName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  const cancelled = useRef(false);

  const commit = () => {
    const next = text.trim();
    if (cancelled.current || !next || next === name) setText(name);
    else onRename(next);
    cancelled.current = false;
  };

  return (
    <input
      className={styles.teamName}
      aria-label="팀 이름"
      title="눌러서 이름 바꾸기"
      value={text}
      maxLength={TEAM_NAME_MAX}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return; // 한글 조합 중 Enter
        if (e.key === 'Escape') cancelled.current = true;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
      autoComplete="off"
      spellCheck={false}
    />
  );
}
