'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { stripNameTag, type AccountIds } from '@/lib/accountCopy';

import styles from './AccountEdit.module.css';

interface AccountEditProps extends AccountIds {
  userId: string;
  displayName: string;
}

const FIELDS: { key: keyof AccountIds; label: string }[] = [
  { key: 'lolId', label: '롤 ID' },
  { key: 'steamId', label: '스팀 ID' },
  { key: 'pubgId', label: '배그 ID' },
  { key: 'robloxId', label: '로블록스 ID' },
];

/** 멤버 계정 정보(롤·스팀·배그·로블록스 ID) 수정 버튼 + 팝업. 멤버 상세·탈퇴 유저 목록 공용 */
export function AccountEdit({ userId, displayName, lolId, steamId, pubgId, robloxId }: AccountEditProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [values, setValues] = useState<AccountIds>({ lolId, steamId, pubgId, robloxId });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const open = () => {
    // 열 때마다 서버에서 받은 최신 값으로 채운다
    setValues({ lolId, steamId, pubgId, robloxId });
    setError('');
    dialogRef.current?.showModal();
  };
  const close = () => dialogRef.current?.close();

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
      close();
      router.refresh();
    } catch {
      setError('저장에 실패했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className={styles.trigger} onClick={open}>
        수정
      </button>

      <dialog ref={dialogRef} className={styles.dialog} aria-label={`${stripNameTag(displayName)} 계정 정보 수정`}>
        <form onSubmit={save}>
          <h3 className={styles.title}>{stripNameTag(displayName)} · 계정 정보 수정</h3>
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
            <button type="button" className={styles.btn} onClick={close} disabled={busy}>
              취소
            </button>
            <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={busy}>
              {busy ? '저장 중…' : '저장'}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
