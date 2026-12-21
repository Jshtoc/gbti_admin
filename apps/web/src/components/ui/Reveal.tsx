'use client';

import { useEffect, useRef } from 'react';

import styles from './Reveal.module.css';

interface RevealProps {
  children: React.ReactNode;
  /** 순차 등장 순서 (40ms 간격, 최대 300ms) */
  index?: number;
  className?: string;
}

/** 스크롤 진입 시 fade + slide-up. prefers-reduced-motion이면 즉시 표시(CSS). */
export function Reveal({ children, index = 0, className }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          el.dataset.inView = 'true';
          observer.disconnect();
        }
      },
      // 비율 threshold(예: 0.15)는 멤버 표처럼 화면보다 긴 요소에서 한참 스크롤해야 충족되어
      // 그동안 빈 칸으로 보인다. 조금이라도 화면에 들어오면 바로 표시한다.
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={className ? `${styles.reveal} ${className}` : styles.reveal}
      style={{ transitionDelay: `${Math.min(index * 40, 300)}ms` }}
    >
      {children}
    </div>
  );
}
