// 맥 성능(2026-12-10). 본부의 GET {base}/v1/perf 응답 모양이다. 설명은 docs/perf.md.
// 비서가 1분마다 남기는 기록을 요약해 준다. Starship 서버는 이 값을 받아 옮길 뿐 ps·top 같은 프로세스를 띄우지 않는다.
// 겉(protocol·at·reports가 배열인지)만 보고, 지금 값·24시간·7일 요약·프로그램·리포트는 하나씩 따로 검사해
// 틀린 것만 빼고 그 까닭을 problems에 적는다(책상·나르기 기록과 같은 방식).
import { z } from "zod";
import { opt, parseEach } from "./common";
import { DeskView } from "./desk";

/** 1분 기록이 이만큼 오래되면 멈춘 값으로 본다. 본부의 stale이 없을 때 Starship이 대신 판단한다 */
export const PERF_STALE_MS = 3 * 60_000;

/** 초 단위로 온 시각(10^11보다 작음)은 밀리초로 바꾼다 */
const Ms = z
  .number()
  .finite()
  .nonnegative()
  .transform((v) => (v > 0 && v < 1e11 ? v * 1000 : v));

const Num = z.number().finite().nonnegative();
const OptNum = opt(Num);

/** 프로그램 하나와 CPU(%, 코어 하나가 100) */
export const PerfApp = z.object({
  n: z.string().min(1).max(200),
  cpu: Num,
});
export type PerfApp = z.infer<typeof PerfApp>;

/** 지금 값. 지난 1분 기록 하나다 */
const PerfNowShape = z.object({
  /** 그 1분 기록을 남긴 때 */
  at: Ms,
  /** 1분 기록이 3분보다 오래됐다(본부 판단). 없으면 Starship이 at으로 판단한다 */
  stale: opt(z.boolean()),
  load1: OptNum,
  /** CPU 합(%). 코어 하나가 100이라 코어 10개면 1000까지 */
  cpuTotal: OptNum,
  cores: opt(z.number().int().positive().max(1024)),
  apps: z.array(z.unknown()).optional(),
  top: z.array(z.unknown()).optional(),
  mem: opt(
    z.object({
      freeMb: OptNum,
      compressedMb: OptNum,
      swapMb: OptNum,
    }),
  ),
  /**
   * 캐시를 뺀 쓰는 메모리(앱 메모리+고정+압축, 활동 모니터 "사용된 메모리"와 같은 식)와 macOS 메모리 압력 단계.
   * 압력은 "정상"·"경고"·"위험"이 오지만 모르는 글자여도 지금 값 전체를 버리지 않게 문자열로 받는다.
   * 옛 기록엔 없다. 모양이 틀리면 이것만 빼고 나머지 지금 값은 살린다.
   */
  memUse: opt(
    z.object({
      usedGb: Num,
      totalGb: z.number().finite().positive(),
      pressure: opt(z.string().max(20)),
      /** 메모리 압력 %(0~100, 높을수록 빠듯) = 100 − macOS가 매기는 남은 여유 % */
      pressurePct: opt(z.number().finite().min(0).max(100)),
    }),
  ).catch(undefined),
  diskFreeGb: OptNum,
  /** 지난 1분 동안 받고 보낸 바이트 */
  net: opt(z.object({ rxBytes: Num, txBytes: Num })),
});

export type PerfNow = Omit<
  z.output<typeof PerfNowShape>,
  "stale" | "apps" | "top"
> & {
  stale: boolean;
  apps: PerfApp[];
  top: PerfApp[];
};

/** 24시간·7일 요약 */
export const PerfSummary = z.object({
  /** 기록이 있는 시간 수 */
  hours: OptNum,
  cpuAvg: OptNum,
  cpuMax: OptNum,
  loadMax: OptNum,
  compMaxGb: OptNum,
  swapMaxGb: OptNum,
  diskMinGb: OptNum,
  /** 회선이 나빴던 분 수 */
  linkBadMin: OptNum,
  /** 끊긴 횟수 */
  drops: OptNum,
});
export type PerfSummary = z.infer<typeof PerfSummary>;

/**
 * 리포트 한 장. 모양은 책상의 대시보드(DeskView)와 같다: id·label·html 경로·만든 때.
 * 화면은 선실 대시보드처럼 /api/files 검사를 거친 가둔 iframe(FilePane)으로 띄운다.
 */
export const PerfReport = DeskView;
export type PerfReport = DeskView;

const Pct = z.number().finite().min(0).max(100);

/** 한 시간 동안의 메모리 압력 %. hour는 KST 시간 열쇠("2026-12-10T18") */
export const PressureHour = z
  .object({
    hour: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}$/),
    min: Pct,
    max: Pct,
    avg: Pct,
    /** 그 시간 1분 기록 중 가장 나빴던 macOS 단계(정상·경고·위험). 옛 시간엔 없다. 모르는 글자도 받는다 */
    worst: opt(z.string().max(20)),
  })
  .refine((h) => h.min <= h.avg && h.avg <= h.max, "min ≤ avg ≤ max가 아님");
export type PressureHour = z.infer<typeof PressureHour>;

const PctRange = z.object({ min: Pct, max: Pct });
export type PctRange = z.infer<typeof PctRange>;

/** 메모리 압력 기록(최근 7일 시간별)과 24시간·7일 최소·최대. 옛 본부엔 없다 */
export type MemPressure = {
  hourly: PressureHour[];
  last24h?: PctRange;
  last7d?: PctRange;
};

const MemPressureShape = z.object({
  hourly: z.array(z.unknown()).optional(),
  last24h: opt(PctRange).catch(undefined),
  last7d: opt(PctRange).catch(undefined),
});

export type Perf = {
  protocol?: string;
  at: number;
  now?: PerfNow;
  last24h?: PerfSummary;
  last7d?: PerfSummary;
  memPressure?: MemPressure;
  reports: PerfReport[];
};

const Envelope = z.object({
  protocol: opt(z.string()),
  at: Ms,
  now: z.unknown().optional(),
  last24h: z.unknown().optional(),
  last7d: z.unknown().optional(),
  memPressure: z.unknown().optional(),
  reports: z.array(z.unknown()).optional(),
});

/** 겉이 틀리면 통째로 빼고, 시간 항목은 틀린 것만 뺀다. 같은 시간은 앞의 것만, 시간순으로 세운다 */
function memPressure(
  raw: unknown,
  problems: string[],
): MemPressure | undefined {
  if (raw === undefined || raw === null) return undefined;
  const r = MemPressureShape.safeParse(raw);
  if (!r.success) {
    problems.push(issues("memPressure", r.error));
    return undefined;
  }
  const hourly = parseEach(
    r.data.hourly ?? [],
    PressureHour,
    "memPressure.hourly",
    problems,
    { keyOf: (h) => h.hour },
  ).sort((a, b) => (a.hour < b.hour ? -1 : a.hour > b.hour ? 1 : 0));
  return {
    hourly,
    ...(r.data.last24h ? { last24h: r.data.last24h } : {}),
    ...(r.data.last7d ? { last7d: r.data.last7d } : {}),
  };
}

export type PerfParse =
  | { ok: true; perf: Perf; problems: string[] }
  | { ok: false; problems: string[] };

function issues(label: string, error: z.ZodError): string {
  return `${label}: ${error.issues
    .map((i) => `${i.path.join(".") || "(값)"}: ${i.message}`)
    .join("; ")}`;
}

/** 이름이 같은 프로그램은 앞(많이 쓴 쪽)만 남긴다. 많이 쓴 순으로 다시 세운다 */
function apps(
  raw: unknown[] | undefined,
  label: string,
  problems: string[],
): PerfApp[] {
  if (!raw) return [];
  return parseEach(raw, PerfApp, label, problems, {
    keyOf: (a) => a.n,
  }).sort((a, b) => b.cpu - a.cpu);
}

function summary(
  raw: unknown,
  label: string,
  problems: string[],
): PerfSummary | undefined {
  if (raw === undefined || raw === null) return undefined;
  const r = PerfSummary.safeParse(raw);
  if (!r.success) {
    problems.push(issues(label, r.error));
    return undefined;
  }
  return r.data;
}

/**
 * 본부 응답을 읽는다. 겉이 틀리면 ok:false.
 * now가 틀리면 now만 빼고, 프로그램·리포트는 틀린 항목만 뺀다. 빠진 칸은 없는 채로 둔다.
 */
export function parsePerf(raw: unknown): PerfParse {
  const problems: string[] = [];
  const env = Envelope.safeParse(raw);
  if (!env.success) return { ok: false, problems: [issues("perf", env.error)] };
  const e = env.data;

  let now: PerfNow | undefined;
  if (e.now !== undefined && e.now !== null) {
    const r = PerfNowShape.safeParse(e.now);
    if (!r.success) problems.push(issues("now", r.error));
    else {
      const { stale, apps: a, top: t, ...rest } = r.data;
      now = {
        ...rest,
        stale: stale ?? e.at - rest.at > PERF_STALE_MS,
        apps: apps(a, "now.apps", problems),
        top: apps(t, "now.top", problems),
      };
    }
  }

  const reports = parseEach(e.reports ?? [], PerfReport, "reports", problems, {
    keyOf: (v) => v.id,
  });
  const last24h = summary(e.last24h, "last24h", problems);
  const last7d = summary(e.last7d, "last7d", problems);
  const mp = memPressure(e.memPressure, problems);

  return {
    ok: true,
    perf: {
      ...(e.protocol ? { protocol: e.protocol } : {}),
      at: e.at,
      ...(now ? { now } : {}),
      ...(last24h ? { last24h } : {}),
      ...(last7d ? { last7d } : {}),
      ...(mp ? { memPressure: mp } : {}),
      reports,
    },
    problems,
  };
}

/**
 * Starship의 GET /api/v1/perf 응답. source는 데모인지 본부 값인지.
 * status "none"은 본부가 이 끝점을 모른다(404)는 뜻이라 perf가 없다.
 */
export const PerfResponse = z.object({
  source: z.enum(["demo", "remote"]),
  status: z.enum(["ok", "none"]),
  perf: z.unknown().optional(),
  problems: z.array(z.string()).optional(),
});

export type PerfView = {
  source: "demo" | "remote";
  status: "ok" | "none";
  perf?: Perf;
  problems: string[];
};

/** 화면에서 서버 응답을 읽는다. perf는 서버가 이미 고른 값이지만 같은 규칙으로 한 번 더 본다. */
export function readPerfResponse(raw: unknown): PerfView {
  const body = PerfResponse.parse(raw);
  const problems = [...(body.problems ?? [])];
  if (body.status === "none" || body.perf === undefined)
    return { source: body.source, status: body.status, problems };
  const parsed = parsePerf(body.perf);
  problems.push(...parsed.problems.filter((p) => !problems.includes(p)));
  return parsed.ok
    ? { source: body.source, status: "ok", perf: parsed.perf, problems }
    : { source: body.source, status: "ok", problems };
}
