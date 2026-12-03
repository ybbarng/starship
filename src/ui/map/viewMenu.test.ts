import { describe, expect, it } from "vitest";
import { nextIndex, viewMenuItems } from "./viewMenu";

const now = Date.parse("2026-12-03T14:00:00+09:00");

describe("viewMenuItems", () => {
  it("책상 차례대로, 만든 때가 6시간 넘으면 오래됨을 붙인다", () => {
    const items = viewMenuItems(
      [
        {
          id: "prs",
          label: "PR 현황",
          path: "/a/prs.html",
          generatedAt: "2026-12-03T13:30:00+09:00",
        },
        {
          id: "old",
          label: "시험 기록",
          path: "/a/old.html",
          generatedAt: "2026-12-03T07:00:00+09:00",
        },
        { id: "bare", label: "만든 때 없음", path: "/a/bare.htm" },
      ],
      now,
    );
    expect(items).toEqual([
      {
        id: "prs",
        label: "PR 현황",
        path: "/a/prs.html",
        stale: false,
        made: "30분 전",
      },
      {
        id: "old",
        label: "시험 기록",
        path: "/a/old.html",
        stale: true,
        made: "7시간 전",
      },
      {
        id: "bare",
        label: "만든 때 없음",
        path: "/a/bare.htm",
        stale: false,
      },
    ]);
  });

  it("없으면 빈 목록", () => {
    expect(viewMenuItems(undefined, now)).toEqual([]);
  });
});

describe("nextIndex", () => {
  it("화살표는 끝에서 처음으로 돌고, Home·End는 끝으로 간다", () => {
    expect(nextIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextIndex("ArrowUp", 0, 3)).toBe(2);
    expect(nextIndex("ArrowDown", 0, 3)).toBe(1);
    expect(nextIndex("Home", 2, 3)).toBe(0);
    expect(nextIndex("End", 0, 3)).toBe(2);
  });

  it("다른 키는 null", () => {
    expect(nextIndex("a", 0, 3)).toBeNull();
  });
});
