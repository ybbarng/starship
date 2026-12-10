// 맥 성능 데모: 지어낸 숫자. 데모 모드(STARSHIP_SERVER_URL 없음)에서만 쓴다. 서버 모드와 섞지 않는다.
// 리포트는 저장소의 지어낸 예시 html(public/demo-files)을 가리킨다. 데모 모드 파일 끝점이 허용하는 폴더다.

const demoFile = (name: string) => `${process.cwd()}/public/demo-files/${name}`;

/** 지난 3일 시간별 메모리 압력: 낮엔 높고 밤엔 낮게 지어낸다 */
function demoPressure(now: number) {
  const hourly: {
    hour: string;
    min: number;
    max: number;
    avg: number;
    worst: string;
  }[] = [];
  for (let i = 71; i >= 0; i--) {
    const t = now - i * 3_600_000;
    const hourKst = (Math.floor(t / 3_600_000) + 9) % 24;
    const base =
      22 + 18 * Math.max(0, Math.sin(((hourKst - 8) / 24) * 2 * Math.PI));
    const min = Math.round(base - 4);
    const max = Math.round(base + 6 + (i % 5));
    hourly.push({
      hour: new Date(t + 9 * 3_600_000).toISOString().slice(0, 13),
      min,
      max,
      avg: Math.round((min + max) / 2),
      worst: max >= 46 ? "경고" : "정상",
    });
  }
  const span = (h: typeof hourly) => ({
    min: Math.min(...h.map((x) => x.min)),
    max: Math.max(...h.map((x) => x.max)),
  });
  return { hourly, last24h: span(hourly.slice(-24)), last7d: span(hourly) };
}

/** 비서 서버가 보내는 모양 그대로(검사는 src/protocol/perf.ts parsePerf가 한다) */
export function demoPerf(now: number): unknown {
  // 분마다 조금씩 흔들리게(같은 분에는 같은 값)
  const wave = Math.sin(Math.floor(now / 60_000) / 3);
  return {
    protocol: "starship/1",
    at: now,
    now: {
      at: now - 20_000,
      stale: false,
      load1: 4.2 + wave,
      cpuTotal: Math.round((310 + wave * 60) * 10) / 10,
      cores: 10,
      apps: [
        { n: "node", cpu: 140.3 },
        { n: "Safari", cpu: 62.1 },
        { n: "Code", cpu: 38.4 },
        { n: "WindowServer", cpu: 21.7 },
        { n: "Finder", cpu: 2.3 },
      ],
      top: [
        { n: "node", cpu: 98.2 },
        { n: "Safari Web Content", cpu: 41.9 },
        { n: "node", cpu: 42.1 },
        { n: "Code Helper", cpu: 30.6 },
        { n: "WindowServer", cpu: 21.7 },
      ],
      mem: { freeMb: 812, compressedMb: 5120, swapMb: 2600 },
      memUse: { usedGb: 21.4, totalGb: 32, pressure: "정상", pressurePct: 34 },
      diskFreeGb: 74,
      net: { rxBytes: 1_840_000, txBytes: 420_000 },
    },
    last24h: {
      hours: 24,
      cpuAvg: 228,
      cpuMax: 870,
      loadMax: 21.4,
      compMaxGb: 9.1,
      swapMaxGb: 3.2,
      diskMinGb: 71,
      linkBadMin: 4,
      drops: 0,
    },
    last7d: {
      hours: 168,
      cpuAvg: 196,
      cpuMax: 990,
      loadMax: 38.0,
      compMaxGb: 11.6,
      swapMaxGb: 5.8,
      diskMinGb: 22,
      linkBadMin: 37,
      drops: 2,
    },
    memPressure: demoPressure(now),
    reports: [
      {
        id: "test-runs",
        label: "시험 실행 기록 (데모)",
        path: demoFile("test-runs.html"),
        generatedAt: new Date(now - 40 * 60_000).toISOString(),
      },
      {
        id: "pr-board",
        label: "PR 현황판 (데모)",
        path: demoFile("pr-board.html"),
        generatedAt: new Date(now - 8 * 3_600_000).toISOString(),
      },
    ],
  };
}
