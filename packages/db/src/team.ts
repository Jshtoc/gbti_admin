// "멤버 구성 편집기": 팀 이름 최대 글자 수
export const TEAM_NAME_MAX = 30;

/** 멤버 표시: 고인물(G) / 뉴비(N). 한 멤버에 하나만 붙는다 */
export const TEAM_MARKS = ['veteran', 'newbie'] as const;
export type TeamMark = (typeof TEAM_MARKS)[number];
