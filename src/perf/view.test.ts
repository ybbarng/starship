import { describe, expect, it } from "vitest";
import type { PerfNow } from "@/protocol/perf";
import {
  appRatio,
  bytesLabel,
  corePct,
  coreShare,
  cpuLevel,
  diskLevel,
  diskText,
  gbLabel,
  headline,
  kstHourKey,
  memLevel,
  memUseText,
  pressureHourText,
  pressureLevel,
  pressureSlots,
  summaryRows,
  swapLevel,
} from "./view";

const AT = 1_796_871_121_000;

function now(over: Partial<PerfNow> = {}): PerfNow {
  return {
    at: AT,
    stale: false,
    cpuTotal: 312,
    cores: 10,
    apps: [],
    top: [],
    mem: { freeMb: 443, compressedMb: 7082, swapMb: 512 },
    diskFreeGb: 53,
    ...over,
  };
}

describe("corePct", () => {
  it("CPU 합을 코어 수로 나눠 코어 대비 %로 바꾼다", () => {
    expect(corePct(312, 10)).toBe(31);
    expect(corePct(442.2, 12)).toBe(37);
  });

  it("코어 수나 CPU 합을 모르면 없다", () => {
    expect(corePct(312, undefined)).toBeUndefined();
    expect(corePct(undefined, 10)).toBeUndefined();
    expect(corePct(312, 0)).toBeUndefined();
  });
});

describe("상태 기준", () => {
  it("CPU는 60%부터 주의, 85%부터 무거움", () => {
    expect([59, 60, 84, 85].map(cpuLevel)).toEqual([
      "ok",
      "warn",
      "warn",
      "bad",
    ]);
  });

  it("스왑은 2GB부터 주의, 8GB부터 무거움", () => {
    expect([2047, 2048, 8191, 8192].map(swapLevel)).toEqual([
      "ok",
      "warn",
      "warn",
      "bad",
    ]);
  });

  it("메모리 압력은 정상·경고·위험을 괜찮음·주의·무거움으로, 모르는 글자는 없음으로 본다", () => {
    expect(
      ["정상", "경고", "위험", "높음", undefined].map(pressureLevel),
    ).toEqual(["ok", "warn", "bad", undefined, undefined]);
  });

  it("메모리 등급은 압력이 없는 옛 기록이면 스왑 크기로 매긴다", () => {
    expect(memLevel(now({ mem: { swapMb: 5438 } }))).toBe("warn");
    expect(
      memLevel(
        now({
          mem: { swapMb: 5438 },
          memUse: { usedGb: 28.9, totalGb: 36, pressure: "정상" },
        }),
      ),
    ).toBe("ok");
  });

  it("디스크 여유는 30GB 밑이면 주의, 10GB 밑이면 무거움", () => {
    expect([30, 29.9, 10, 9.9].map(diskLevel)).toEqual([
      "ok",
      "warn",
      "warn",
      "bad",
    ]);
  });
});

describe("글 만들기", () => {
  it("MB를 GB로 적되 10GB부터는 소수점을 뗀다", () => {
    expect(gbLabel(7082)).toBe("6.9GB");
    expect(gbLabel(12_800)).toBe("13GB");
  });

  it("디스크 여유는 GB 아래를 버린 값이라 0을 1GB 미만으로 적는다", () => {
    expect(diskText(0)).toBe("1GB 미만");
    expect(diskText(6)).toBe("6.0GB");
    expect(diskText(52)).toBe("52GB");
  });

  it("쓰는 메모리를 전체 몇 GB 중 몇 GB로 적는다", () => {
    expect(memUseText(28.94, 36)).toBe("36GB 중 28.9GB 사용");
    expect(memUseText(6.2, 8)).toBe("8.0GB 중 6.2GB 사용");
  });

  it("압력 막대 글에 그 시간의 최소·최대·평균을 적는다", () => {
    expect(
      pressureHourText({
        hour: "2026-12-10T08",
        min: 30,
        max: 41.4,
        avg: 35.6,
      }),
    ).toBe("12-10 8시 · 최소 30% · 최대 41% · 평균 36%");
  });

  it("그 시간에 macOS 경고·위험이 있었으면 막대 글 끝에 적고, 정상이면 붙이지 않는다", () => {
    const h = { hour: "2026-12-10T18", min: 36, max: 56, avg: 47.2 };
    expect(pressureHourText({ ...h, worst: "경고" })).toBe(
      "12-10 18시 · 최소 36% · 최대 56% · 평균 47% · macOS 경고 있었음",
    );
    expect(pressureHourText({ ...h, worst: "위험" })).toMatch(
      / · macOS 위험 있었음$/,
    );
    expect(pressureHourText({ ...h, worst: "정상" })).toBe(
      "12-10 18시 · 최소 36% · 최대 56% · 평균 47%",
    );
  });

  it("지난 1분 송수신 바이트를 KB·MB로 적는다", () => {
    expect(bytesLabel(641_979)).toBe("627KB");
    expect(bytesLabel(1_208_785)).toBe("1.2MB");
    expect(bytesLabel(800)).toBe("800B");
  });

  it("프로그램 CPU는 맥 전체로 나누지 않고 코어 몇 개 분량인지 소수 첫째 자리로 적는다", () => {
    expect(coreShare(197.8)).toBe("코어 2.0개");
    expect(coreShare(33.2)).toBe("코어 0.3개");
    expect(coreShare(121)).toBe("코어 1.2개");
  });

  it("막대는 가장 많이 쓴 프로그램을 끝으로 두되 코어 하나보다 짧게 잡지 않는다", () => {
    expect(appRatio(98.9, 197.8)).toBe(0.5);
    expect(appRatio(20, 40)).toBe(0.2);
  });
});

describe("pressureSlots", () => {
  // 2026-12-10 18:13 KST = 09:13 UTC
  const AT_1813 = Date.UTC(2026, 11, 10, 9, 13);
  const hour = (h: string, v: number) => ({ hour: h, min: v, max: v, avg: v });

  it("시각을 KST 시간 열쇠로 바꾼다", () => {
    expect(kstHourKey(AT_1813)).toBe("2026-12-10T18");
    expect(kstHourKey(Date.UTC(2026, 11, 9, 15, 0))).toBe("2026-12-10T00");
  });

  it("지금이 든 시간까지 거꾸로 칸을 만들고 기록 없는 시간은 빈칸으로 둔다", () => {
    const slots = pressureSlots(
      [hour("2026-12-10T15", 40), hour("2026-12-10T18", 36)],
      4,
      AT_1813,
    );
    expect(slots.map((s) => [s.hour, s.h?.avg])).toEqual([
      ["2026-12-10T15", 40],
      ["2026-12-10T16", undefined],
      ["2026-12-10T17", undefined],
      ["2026-12-10T18", 36],
    ]);
  });

  it("창보다 오래된 시간은 칸에 넣지 않는다", () => {
    const slots = pressureSlots([hour("2026-12-09T18", 50)], 24, AT_1813);
    expect(slots).toHaveLength(24);
    expect(slots[0]?.hour).toBe("2026-12-09T19");
    expect(slots.some((s) => s.h)).toBe(false);
  });
});

describe("headline", () => {
  it("모두 기준 안이면 여유 있다고 하고 까닭을 붙이지 않는다", () => {
    expect(headline(now())).toEqual({
      level: "ok",
      text: "여유 있어요",
      reasons: [],
    });
  });

  it("무거운 까닭부터 주의 까닭 순으로 적는다", () => {
    const h = headline(
      now({
        cpuTotal: 700,
        mem: { swapMb: 9000 },
        diskFreeGb: 5,
      }),
    );
    expect(h.level).toBe("bad");
    expect(h.text).toBe("무거워요");
    expect(h.reasons).toEqual([
      "스왑 8.8GB",
      "디스크 5.0GB 남음",
      "CPU 맥 전체의 70%",
    ]);
  });

  it("메모리 압력 단계가 있으면 스왑 크기 대신 압력으로 매긴다", () => {
    const h = headline(
      now({
        mem: { swapMb: 9000 },
        memUse: { usedGb: 30.2, totalGb: 36, pressure: "경고" },
      }),
    );
    expect(h).toEqual({
      level: "warn",
      text: "조금 바빠요",
      reasons: ["메모리 압력 경고"],
    });
  });

  it("압력이 정상이면 스왑이 커도 메모리 까닭을 붙이지 않는다", () => {
    const h = headline(
      now({
        mem: { swapMb: 5438 },
        memUse: { usedGb: 28.9, totalGb: 36, pressure: "정상" },
      }),
    );
    expect(h.level).toBe("ok");
    expect(h.reasons).toEqual([]);
  });

  it("멈춘 값이면 숫자로 판단하지 않고 멈췄다고만 한다", () => {
    const h = headline(now({ stale: true, cpuTotal: 990 }));
    expect(h).toEqual({
      level: "warn",
      text: "멈춘 값이에요",
      reasons: ["1분 기록이 3분 넘게 새로 오지 않았어요"],
    });
  });

  it("지금 값이 없으면 없다고 한다", () => {
    expect(headline(undefined).text).toBe("지금 값이 없어요");
  });
});

describe("summaryRows", () => {
  it("CPU는 코어 대비 %로 적고 막대 끝을 100%로 둔다", () => {
    const rows = summaryRows(
      { cpuAvg: 320.7, cpuMax: 1112.8 },
      { cpuAvg: 254 },
      12,
    );
    expect(rows.map((r) => r.id)).toEqual(["cpuAvg", "cpuMax"]);
    expect(rows[0]?.texts).toEqual(["27%", "21%"]);
    expect(rows[0]?.ratios[1]).toBeCloseTo(254 / 1200, 5);
    expect(rows[1]?.texts).toEqual(["93%", "-"]);
    expect(rows[1]?.ratios).toEqual([1112.8 / 1200, 0]);
  });

  it("코어 수를 모르면 CPU를 합(%) 그대로 적고 두 값 중 큰 쪽을 막대 끝으로 둔다", () => {
    const rows = summaryRows({ cpuAvg: 300 }, { cpuAvg: 150 }, undefined);
    expect(rows[0]?.texts).toEqual(["300%", "150%"]);
    expect(rows[0]?.ratios).toEqual([1, 0.5]);
  });

  it("두 요약에 다 없는 칸은 줄을 만들지 않고, 디스크 여유는 작을수록 나쁜 값으로 표시한다", () => {
    const rows = summaryRows(
      { diskMinGb: 6, drops: 0 },
      { diskMinGb: 0, drops: 1 },
      12,
    );
    expect(rows.map((r) => [r.id, r.texts, r.lowIsBad ?? false])).toEqual([
      ["diskMinGb", ["6.0GB", "1GB 미만"], true],
      ["drops", ["0번", "1번"], false],
    ]);
  });

  it("요약이 둘 다 없으면 빈 목록", () => {
    expect(summaryRows(undefined, undefined, 12)).toEqual([]);
  });
});
