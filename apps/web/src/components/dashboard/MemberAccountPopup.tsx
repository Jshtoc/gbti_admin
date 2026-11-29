'use client';

import { useRef, useState, type ComponentProps } from 'react';

import { Avatar } from '@/components/ui/Avatar';
import { accountRows, stripNameTag, type AccountIds } from '@/lib/accountCopy';

import { CopyButtons } from './CopyButtons';
import cardStyles from './DepartedList.module.css';
import styles from './AccountEdit.module.css';

type Props = Omit<ComponentProps<'div'>, 'onClick' | 'onKeyDown' | 'role' | 'tabIndex'> & {
  userId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
};

type Load = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; ids: AccountIds };

const FIELDS: { key: keyof AccountIds; label: string }[] = [
  { key: 'lolId', label: '롤 ID' },
  { key: 'steamId', label: '스팀 ID' },
  { key: 'pubgId', label: '배그 ID' },
  { key: 'robloxId', label: '로블록스 ID' },
];

/**
 * 개요 전용 계정용: 멤버를 누르면 계정 정보(롤·스팀·배그·로블록스 ID) 팝업이 뜨고, 그 안에서 수정할 수 있다.
 * 멤버 상세로 갈 수 없는 계정이 멤버 링크 대신 쓴다 (모양은 링크와 같은 박스).
 */
export function MemberAccountPopup({ userId, displayName, username, avatarUrl, ...boxProps }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<AccountIds>({ lolId: '', steamId: '', pubgId: '', robloxId: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const open = async () => {
    setLoad({ kind: 'loading' });
    setEditing(false);
    setError('');
    dialogRef.current?.showModal();
    try {
      const res = await fetch(`/api/member-accounts?userId=${encodeURIComponent(userId)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) setLoad({ kind: 'error', message: data.error ?? '불러오지 못했습니다.' });
      else setLoad({ kind: 'ready', ids: data });
    } catch {
      setLoad({ kind: 'error', message: '불러오지 못했습니다.' });
    }
  };
  const close = () => dialogRef.current?.close();

  const startEdit = () => {
    if (load.kind !== 'ready') return;
    setValues(load.ids);
    setError('');
    setEditing(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/member-accounts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? '저장에 실패했습니다.');
        return;
      }
      setLoad({ kind: 'ready', ids: data });
      setEditing(false);
    } catch {
      setError('저장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const name = stripNameTag(displayName);

  return (
    <>
      <div
        {...boxProps}
        role="button"
        tabIndex={0}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            open();
          }
        }}
        style={{ cursor: 'pointer', ...boxProps.style }}
      />

      <dialog ref={dialogRef} className={styles.dialog} aria-label={`${name} 계정 정보`}>
        {/* 탈퇴 유저 카드와 같은 머리: 아바타 + 이름 + @아이디 */}
        <div className={cardStyles.head}>
          <Avatar name={displayName} src={avatarUrl} />
          <span className={cardStyles.who}>
            <span className={cardStyles.name}>{name}</span>
            <span className={cardStyles.sub}>@{username}</span>
          </span>
        </div>

        {load.kind === 'loading' && <p className={styles.desc}>불러오는 중…</p>}
        {load.kind === 'error' && <p className={styles.error}>{load.message}</p>}

        {load.kind === 'ready' && !editing && (
          <div className={styles.cardBody}>
            {accountRows(load.ids).some(([, value]) => value.trim()) ? (
              <dl className={cardStyles.ids}>
                {accountRows(load.ids)
                  .filter(([, value]) => value.trim())
                  .map(([label, value]) => (
                    <div key={label} className={cardStyles.id}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
              </dl>
            ) : (
              <p className={cardStyles.noInfo}>입력된 계정 정보 없음</p>
            )}
            <CopyButtons displayName={displayName} {...load.ids} />
          </div>
        )}

        {load.kind === 'ready' && editing && (
          <form onSubmit={save}>
            <p className={styles.desc}>비워 두고 저장하면 해당 항목이 지워집니다.</p>
            <div className={styles.fields}>
              {FIELDS.map(({ key, label }) => (
                <label key={key} className={styles.field}>
                  <span>{label}</span>
                  <input
                    className={styles.input}
                    value={values[key]}
                    maxLength={100}
                    onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
              ))}
            </div>
            {error && <p className={styles.error}>{error}</p>}
            <div className={styles.actions}>
              <button type="button" className={styles.btn} onClick={() => setEditing(false)} disabled={busy}>
                취소
              </button>
              <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={busy}>
                {busy ? '저장 중…' : '저장'}
              </button>
            </div>
          </form>
        )}

        {!(load.kind === 'ready' && editing) && (
          <div className={styles.actions}>
            {load.kind === 'ready' && (
              <button type="button" className={styles.btn} onClick={startEdit}>
                수정
              </button>
            )}
            <button type="button" className={styles.btn} onClick={close}>
              닫기
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
