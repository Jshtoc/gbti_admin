// "멤버 구성 편집기": 팀 이름 최대 글자 수
export const TEAM_NAME_MAX = 30;

/** 멤버 표시: 고인물(G) / 뉴비(N). 둘 다 붙일 수 있다 */
export const TEAM_MARKS = ['veteran', 'newbie'] as const;
export type TeamMark = (typeof TEAM_MARKS)[number];

/** DB에는 쉼표로 이어 저장한다 ("veteran,newbie"). 없으면 null */
export const joinTeamMarks = (marks: readonly TeamMark[]): string | null =>
  TEAM_MARKS.filter((mark) => marks.includes(mark)).join(',') || null;

export function parseTeamMarks(value: string | null): TeamMark[] {
  const saved = value?.split(',') ?? [];
  return TEAM_MARKS.filter((mark) => saved.includes(mark));
}
