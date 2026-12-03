// 선실 "대시보드" 단추 목록의 순수 계산(2026-12-03). 화면은 ViewsMenu.tsx, 정의는 docs/desk.md "대시보드".
import { parseWhen } from "@/protocol/common";
import { type DeskView, viewStale } from "@/protocol/desk";
import { agoLabel } from "@/ui/kit/labels";

export type ViewMenuItem = {
  id: string;
  label: string;
  path: string;
  /** 만든 때가 6시간 넘게 지났다 */
  stale: boolean;
  /** "30분 전" 같은 만든 때. 만든 때가 없으면 없다 */
  made?: string;
};

/** 책상의 대시보드를 목록 줄로. 책상에 적힌 차례 그대로 둔다. */
export function viewMenuItems(
  views: readonly DeskView[] | undefined,
  now: number,
): ViewMenuItem[] {
  return (views ?? []).map((v) => {
    const at = v.generatedAt ? parseWhen(v.generatedAt) : Number.NaN;
    return {
      id: v.id,
      label: v.label,
      path: v.path,
      stale: viewStale(v, now),
      ...(Number.isNaN(at) ? {} : { made: agoLabel(at, now) }),
    };
  });
}

/** 목록 안에서 키로 옮길 자리. 위·아래 화살표는 끝에서 돌고, Home·End는 처음·끝. 다른 키면 null */
export function nextIndex(
  key: string,
  at: number,
  count: number,
): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowDown":
      return (at + 1) % count;
    case "ArrowUp":
      return (at - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
