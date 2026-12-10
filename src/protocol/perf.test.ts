import { describe, expect, it } from "vitest";
import { PERF_STALE_MS, parsePerf, readPerfResponse } from "./perf";

const AT = 1_796_871_151_007;

/** 본부가 보내는 모양 그대로(프로그램 이름은 흔한 것으로 지어냄) */
function full() {
  return {
    protocol: "starship/1",
    at: AT,
    reports: [
      {
        id: "system-report",
        label: "맥 성능 기록",
        path: "/Users/me/reports/system-report.html",
        generatedAt: "2026-12-10T02:40:15.062Z",
      },
    ],
    now: {
      at: AT - 30_000,
      stale: false,
      load1: 7.93,
      cpuTotal: 442.2,
      cores: 12,
      apps: [
        { n: "node", cpu: 197.8 },
        { n: "Safari", cpu: 33.2 },
      ],
      top: [{ n: "node", cpu: 197.8 }],
      mem: { freeMb: 443, compressedMb: 7082, swapMb: 4507 },
      memUse: { usedGb: 28.9, totalGb: 36, pressure: "정상" } as unknown,
      diskFreeGb: 53,
      net: { rxBytes: 641_979, txBytes: 1_208_785 },
    },
    last24h: {
      hours: 25,
      cpuAvg: 320.7,
      cpuMax: 1112.8,
      loadMax: 52.5,
      compMaxGb: 12.3,
      swapMaxGb: 6.4,
      diskMinGb: 6,
      linkBadMin: 1,
      drops: 0,
    },
    last7d: { hours: 168, cpuAvg: 254, drops: 1 },
  };
}

describe("parsePerf", () => {
  it("본부 응답을 빠짐없이 읽고 문제를 적지 않는다", () => {
    const r = parsePerf(full());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.problems).toEqual([]);
    expect(r.perf.now?.cpuTotal).toBe(442.2);
    expect(r.perf.now?.cores).toBe(12);
    expect(r.perf.now?.apps.map((a) => a.n)).toEqual(["node", "Safari"]);
    expect(r.perf.now?.mem).toEqual({
      freeMb: 443,
      compressedMb: 7082,
      swapMb: 4507,
    });
    expect(r.perf.now?.memUse).toEqual({
      usedGb: 28.9,
      totalGb: 36,
      pressure: "정상",
    });
    expect(r.perf.last24h?.cpuMax).toBe(1112.8);
    expect(r.perf.last7d).toEqual({ hours: 168, cpuAvg: 254, drops: 1 });
    expect(r.perf.reports.map((p) => p.id)).toEqual(["system-report"]);
  });

  it("now·요약·리포트가 모두 빠져도 겉만 맞으면 읽는다", () => {
    const r = parsePerf({ protocol: "starship/1", at: AT });
    expect(r).toEqual({
      ok: true,
      perf: { protocol: "starship/1", at: AT, reports: [] },
      problems: [],
    });
  });

  it("now 안의 선택 칸(mem·net·apps 등)이 빠져도 at만 있으면 지금 값을 남긴다", () => {
    const r = parsePerf({ at: AT, now: { at: AT - 10_000, cpuTotal: 50 } });
    expect(r.ok && r.perf.now).toEqual({
      at: AT - 10_000,
      cpuTotal: 50,
      stale: false,
      apps: [],
      top: [],
    });
  });

  it("쓰는 메모리 칸 모양이 틀리면 그 칸만 빼고 나머지 지금 값은 남긴다", () => {
    const body = full();
    body.now.memUse = { usedGb: "28.9", totalGb: 0 };
    const r = parsePerf(body);
    expect(r.ok && r.perf.now?.memUse).toBeUndefined();
    expect(r.ok && r.perf.now?.cpuTotal).toBe(442.2);
  });

  it("메모리 압력 기록은 틀린 시간 항목만 빼고 같은 시간은 앞의 것만 남겨 시간순으로 세운다", () => {
    const r = parsePerf({
      at: AT,
      memPressure: {
        hourly: [
          { hour: "2026-12-10T18", min: 30, max: 41, avg: 36 },
          { hour: "2026-12-10T16", min: 20, max: 25, avg: 22 },
          { hour: "2026-12-10T18", min: 1, max: 2, avg: 1 },
          { hour: "2026-12-10 17", min: 1, max: 2, avg: 1 },
          { hour: "2026-12-10T17", min: 10, max: 120, avg: 50 },
        ],
        last24h: { min: 20, max: 41 },
      },
    });
    expect(r.ok && r.perf.memPressure).toEqual({
      hourly: [
        { hour: "2026-12-10T16", min: 20, max: 25, avg: 22 },
        { hour: "2026-12-10T18", min: 30, max: 41, avg: 36 },
      ],
      last24h: { min: 20, max: 41 },
    });
    expect(r.ok && r.problems).toHaveLength(3);
  });

  it("메모리 압력 기록이 없으면 칸을 두지 않는다", () => {
    const r = parsePerf(full());
    expect(r.ok && r.perf.memPressure).toBeUndefined();
  });

  it("본부의 stale이 참이면 그대로 멈춘 값으로 둔다", () => {
    const body = full();
    body.now.stale = true;
    const r = parsePerf(body);
    expect(r.ok && r.perf.now?.stale).toBe(true);
  });

  it("stale이 없으면 응답 시각보다 3분 넘게 오래된 기록을 멈춘 값으로 본다", () => {
    const old = parsePerf({ at: AT, now: { at: AT - PERF_STALE_MS - 1 } });
    const fresh = parsePerf({ at: AT, now: { at: AT - PERF_STALE_MS } });
    expect(old.ok && old.perf.now?.stale).toBe(true);
    expect(fresh.ok && fresh.perf.now?.stale).toBe(false);
  });

  it("초 단위로 온 시각은 밀리초로 바꾼다", () => {
    const r = parsePerf({ at: 1_796_871_151, now: { at: 1_796_871_121 } });
    expect(r.ok && r.perf.at).toBe(1_796_871_151_000);
    expect(r.ok && r.perf.now?.at).toBe(1_796_871_121_000);
  });

  it("틀린 프로그램 항목만 빼고, 같은 이름은 하나만 남기고, 많이 쓴 순으로 세운다", () => {
    const body = full();
    const r = parsePerf({
      ...body,
      now: {
        ...body.now,
        apps: [
          { n: "Safari", cpu: 12 },
          { n: "", cpu: 3 },
          { n: "node", cpu: "많이" },
          { n: "Finder", cpu: 40 },
          { n: "Safari", cpu: 99 },
        ],
      },
    });
    expect(r.ok && r.perf.now?.apps).toEqual([
      { n: "Finder", cpu: 40 },
      { n: "Safari", cpu: 12 },
    ]);
    expect(r.problems).toHaveLength(3);
    expect(r.problems[0]).toMatch(/^now\.apps\[1\]/);
  });

  it("now의 겉이 틀리면 now만 빼고 요약과 리포트는 남긴다", () => {
    const r = parsePerf({ ...full(), now: { cpuTotal: 12 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.perf.now).toBeUndefined();
    expect(r.perf.last24h?.hours).toBe(25);
    expect(r.perf.reports).toHaveLength(1);
    expect(r.problems).toEqual([
      "now: at: Invalid input: expected number, received undefined",
    ]);
  });

  it("요약 칸 값이 숫자가 아니면 그 요약만 뺀다", () => {
    const r = parsePerf({ ...full(), last7d: { cpuAvg: "높음" } });
    expect(r.ok && r.perf.last7d).toBeUndefined();
    expect(r.ok && r.perf.last24h?.cpuAvg).toBe(320.7);
    expect(r.problems[0]).toMatch(/^last7d: cpuAvg/);
  });

  it("html이 아니거나 경로가 아닌 리포트, id가 겹친 리포트는 뺀다", () => {
    const r = parsePerf({
      at: AT,
      reports: [
        { id: "a", label: "가", path: "~/reports/a.html" },
        { id: "b", label: "나", path: "~/reports/b.sh" },
        { id: "c", label: "다", path: "reports/c.html" },
        { id: "a", label: "가 두 번째", path: "/tmp/a2.html" },
      ],
    });
    expect(r.ok && r.perf.reports.map((p) => p.label)).toEqual(["가"]);
    expect(r.problems).toHaveLength(3);
  });

  it("at이 없거나 reports가 배열이 아니면 겉이 틀린 것으로 본다", () => {
    expect(parsePerf({ reports: [] }).ok).toBe(false);
    expect(parsePerf({ at: AT, reports: "없음" }).ok).toBe(false);
    expect(parsePerf("엉뚱한 값").ok).toBe(false);
  });
});

describe("readPerfResponse", () => {
  it("본부가 끝점을 모르면 perf 없이 none을 돌려준다", () => {
    expect(readPerfResponse({ source: "remote", status: "none" })).toEqual({
      source: "remote",
      status: "none",
      problems: [],
    });
  });

  it("서버가 적은 문제를 같은 글로 두 번 적지 않는다", () => {
    const r = readPerfResponse({
      source: "remote",
      status: "ok",
      perf: { at: AT, now: { cpuTotal: 1 } },
      problems: ["now: at: Invalid input: expected number, received undefined"],
    });
    expect(r.problems).toEqual([
      "now: at: Invalid input: expected number, received undefined",
    ]);
    expect(r.perf?.now).toBeUndefined();
  });
});
