'use client';

import { useState } from 'react';

import styles from './policy.module.css';

export interface MinutesSection {
  title: string;
  items: string[];
}

export interface Meeting {
  id: string;
  /** 접힌 상태에서 보이는 제목 (예: 1회차 회의록) */
  label: string;
  /** 회의 날짜 표시용 */
  date: string;
  sections: MinutesSection[];
}

/** 회차 제목만 나열하고, 제목을 누르면 아래로 펼쳐져 그 회차의 내용이 보인다 (최신 회차가 위) */
export function MeetingMinutes({ meetings }: { meetings: Meeting[] }) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className={styles.accordion}>
      {meetings.map((m) => {
        const open = openIds.has(m.id);
        const panelId = `meeting-${m.id}`;
        return (
          <section key={m.id} className={styles.meeting} data-open={open || undefined}>
            <button
              type="button"
              className={styles.meetingHead}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggle(m.id)}
            >
              <span className={styles.meetingTitle}>{m.label}</span>
              <span className={styles.meetingDate}>{m.date}</span>
              <svg className={styles.chevron} width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden="true">
                <path d="M1 1.5l5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {open && (
              <div id={panelId} className={styles.grid}>
                {m.sections.map((s) => (
                  <section key={s.title} className={styles.card}>
                    <h2 className={styles.title}>{s.title}</h2>
                    <ol className={styles.list}>
                      {s.items.map((text, i) => (
                        <li key={i} className={styles.item}>
                          <span className={styles.no}>{i + 1}.</span>
                          <span>{text}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
