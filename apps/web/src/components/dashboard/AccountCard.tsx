import { accountRows, type AccountIds } from '@/lib/accountCopy';

import { AccountEdit } from './AccountEdit';
import { CopyButtons } from './CopyButtons';
import styles from './AccountCard.module.css';

interface AccountCardProps extends AccountIds {
  userId: string;
  /** 닉네임 (대괄호 태그는 복사할 때 뺀다) */
  displayName: string;
  /** 수정 버튼 표시 (DB 모드에서만 저장할 수 있다) */
  editable?: boolean;
}

/** 멤버의 게임 계정 정보 + 수정 / 복사 버튼 (계정정보 복사 / 퇴출 복사) */
export function AccountCard({ userId, displayName, editable, ...ids }: AccountCardProps) {
  return (
    <section className={styles.card} aria-label="계정 정보">
      <dl className={styles.list}>
        {accountRows(ids).map(([label, value]) => (
          <div key={label} className={styles.row}>
            <dt>{label}</dt>
            <dd className={value ? undefined : styles.empty}>{value || '-'}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.actions}>
        {editable && <AccountEdit userId={userId} displayName={displayName} {...ids} />}
        <CopyButtons displayName={displayName} {...ids} />
      </div>
    </section>
  );
}
