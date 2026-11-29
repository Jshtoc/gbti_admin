import Link from 'next/link';
import type { ComponentProps } from 'react';

import { MemberAccountPopup } from '@/components/dashboard/MemberAccountPopup';

type MemberLinkProps = Omit<ComponentProps<'a'>, 'href'> & {
  href: string;
  /** false면 멤버 상세로 가는 링크 대신 같은 모양의 박스로 그린다 (개요 전용 계정은 멤버 상세로 갈 수 없다) */
  linked: boolean;
  /** linked=false일 때 이 멤버를 누르면 계정 정보 팝업(보기·수정)을 연다 */
  member: { userId: string; displayName: string; username: string; avatarUrl: string | null };
};

/** 멤버 상세로 가는 링크. linked=false면 계정 정보 팝업을 여는 박스 */
export function MemberLink({ href, linked, member, ...rest }: MemberLinkProps) {
  if (linked) return <Link href={href} {...rest} />;
  return (
    <MemberAccountPopup
      userId={member.userId}
      displayName={member.displayName}
      username={member.username}
      avatarUrl={member.avatarUrl}
      {...(rest as ComponentProps<'div'>)}
    />
  );
}
