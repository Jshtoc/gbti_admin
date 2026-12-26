'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { MemberListItem } from '@gbti/db';

import { Avatar } from '@/components/ui/Avatar';
import { searchMembers } from '@/lib/memberSearch';

import styles from './TeamMemberDialog.module.css';

interface TeamMemberDialogProps {
  teamName: string;
  /** 고를 수 있는 멤버 (아직 팀이 없는 멤버) */
  candidates: MemberListItem[];
  onAdd: (members: MemberListItem[]) => void;
  onClose: () => void;
}

/** 멤버 추가 팝업: 체크박스로 여러 명을 골라 한 번에 추가한다. 렌더되면 바로 열린다 */
export function TeamMemberDialog({ teamName, candidates, onAdd, onClose }: TeamMemberDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    // 터치 기기에서는 검색칸에 포커스가 가면 키보드가 목록을 가리므로 팝업 자체에 둔다
    if (window.matchMedia('(pointer: coarse)').matches) dialog.focus();
  }, []);

  const results = useMemo(() => searchMembers(candidates, query), [candidates, query]);
  // 검색으로 가려진 멤버의 선택도 유지한다
  const selected = candidates.filter((m) => checked.has(m.userId));

  const toggle = (userId: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      tabIndex={-1}
      aria-labelledby="team-member-title"
      onClose={onClose}
      // 안쪽은 form이 다 덮으므로 dialog 자신이 눌리면 바깥(배경) 클릭이다
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <form
        className={styles.body}
        onSubmit={(e) => {
          e.preventDefault();
          if (selected.length === 0) return;
          onAdd(selected);
          dialogRef.current?.close();
        }}
      >
        <h2 id="team-member-title" className={styles.title}>
          {teamName}에 멤버 추가
        </h2>
        <input
          type="search"
          className={styles.search}
          aria-label="멤버 검색"
          placeholder="이름·아이디·초성 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault(); // 검색하다 누른 Enter로 추가되지 않게
          }}
          autoComplete="off"
          spellCheck={false}
        />

        <ul className={styles.list}>
          {results.map((m) => (
            <li key={m.userId}>
              <label className={styles.option}>
                <input type="checkbox" className={styles.checkbox} checked={checked.has(m.userId)} onChange={() => toggle(m.userId)} />
                <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                <span className={styles.names}>
                  <span className={styles.name}>{m.displayName}</span>
                  <span className={styles.username}>@{m.username}</span>
                </span>
              </label>
            </li>
          ))}
          {results.length === 0 && (
            <li className={styles.empty}>{candidates.length === 0 ? '모든 멤버가 이미 팀에 있습니다' : '검색 결과가 없습니다'}</li>
          )}
        </ul>

        <div className={styles.actions}>
          <button type="button" className={styles.btn} onClick={() => dialogRef.current?.close()}>
            취소
          </button>
          <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={selected.length === 0}>
            {selected.length > 0 ? `${selected.length}명 추가` : '추가'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
