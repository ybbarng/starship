// 맥 성능 화면(/perf)의 표시용 계산. 모두 순수 함수다. 화면은 src/ui/perf/PerfPage.tsx, 설명은 docs/perf.md.
import type { PerfNow, PerfSummary, PressureHour } from "@/protocol/perf";

/** 좋음·주의·나쁨. 화면은 색과 글자를 함께 쓴다 */
export type Level = "ok" | "warn" | "bad";

export const LEVEL_LABEL: Record<Level, string> = {
  ok: "괜찮음",
  warn: "주의",
  bad: "무거움",
};

const ORDER: Record<Level, number> = { ok: 0, warn: 1, bad: 2 };

export function worst(levels: readonly Level[]): Level {
  return levels.reduce<Level>((w, l) => (ORDER[l] > ORDER[w] ? l : w), "ok");
}

/**
 * CPU 합(%, 코어 하나가 100)을 코어 전체 대비 %로. 312% / 10코어 → 31.
 * 코어 수를 모르면 없다.
 */
export function corePct(
  cpuTotal: number | undefined,
  cores: number | undefined,
): number | undefined {
  if (cpuTotal === undefined || !cores) return undefined;
  return Math.round(cpuTotal / cores);
}

/** 코어 대비 CPU: 60% 미만 괜찮음, 85% 미만 주의, 그 위 무거움 */
export const CPU_WARN_PCT = 60;
export const CPU_BAD_PCT = 85;
/** 스왑: 2GB 미만 괜찮음, 8GB 미만 주의, 그 위 무거움 */
export const SWAP_WARN_MB = 2 * 1024;
export const SWAP_BAD_MB = 8 * 1024;
/** 디스크 여유: 30GB 넘으면 괜찮음, 10GB 넘으면 주의, 그 밑 무거움 */
export const DISK_WARN_GB = 30;
export const DISK_BAD_GB = 10;

export function cpuLevel(pct: number): Level {
  return pct >= CPU_BAD_PCT ? "bad" : pct >= CPU_WARN_PCT ? "warn" : "ok";
}

export function swapLevel(mb: number): Level {
  return mb >= SWAP_BAD_MB ? "bad" : mb >= SWAP_WARN_MB ? "warn" : "ok";
}

/**
 * 메모리 등급은 macOS 메모리 압력 단계로 매긴다: 정상·경고·위험. 모르는 글자면 없다.
 * 스왑 크기는 늘면 잘 줄지 않아 지금 빠듯한지 알려 주지 못해서다(2026-12-10 사용자 결정).
 */
export function pressureLevel(p: string | undefined): Level | undefined {
  return p === "정상"
    ? "ok"
    : p === "경고"
      ? "warn"
      : p === "위험"
        ? "bad"
        : undefined;
}

/** 메모리 등급: 압력 단계가 있으면 그것, 없으면(옛 기록) 스왑 크기 기준 */
export function memLevel(now: PerfNow): Level | undefined {
  const p = pressureLevel(now.memUse?.pressure);
  if (p) return p;
  return now.mem?.swapMb !== undefined ? swapLevel(now.mem.swapMb) : undefined;
}

/** "36GB 중 28.9GB 사용" */
export function memUseText(usedGb: number, totalGb: number): string {
  return `${gbText(totalGb)} 중 ${usedGb.toFixed(1)}GB 사용`;
}

const HOUR_MS = 3_600_000;
const KST_MS = 9 * HOUR_MS;

/** 밀리초 시각의 KST 시간 열쇠: "2026-12-10T18" */
export function kstHourKey(ms: number): string {
  return new Date(ms + KST_MS).toISOString().slice(0, 13);
}

export type PressureSlot = { hour: string; h?: PressureHour };

/**
 * 압력 그래프 칸: at이 든 시간까지 거꾸로 hours칸. 기록이 없는 시간은 빈칸으로 두어
 * 가로축이 실제 시간 간격과 어긋나지 않게 한다.
 */
export function pressureSlots(
  hourly: readonly PressureHour[],
  hours: number,
  at: number,
): PressureSlot[] {
  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  const slots: PressureSlot[] = [];
  for (let i = hours - 1; i >= 0; i--) {
    const hour = kstHourKey(at - i * HOUR_MS);
    const h = byHour.get(hour);
    slots.push(h ? { hour, h } : { hour });
  }
  return slots;
}

/**
 * 막대에 마우스를 올리면 보이는 글: "12-10 18시 · 최소 30% · 최대 41% · 평균 36%".
 * 그 시간에 macOS 경고·위험이 있었으면 끝에 적는다(막대 색만으로 구분하지 않게).
 */
export function pressureHourText(h: PressureHour): string {
  const [date = "", hh = ""] = h.hour.split("T");
  const base = `${date.slice(5)} ${Number(hh)}시 · 최소 ${Math.round(h.min)}% · 최대 ${Math.round(h.max)}% · 평균 ${Math.round(h.avg)}%`;
  const lv = pressureLevel(h.worst);
  return lv === "warn" || lv === "bad"
    ? `${base} · macOS ${h.worst} 있었음`
    : base;
}

export function diskLevel(gb: number): Level {
  return gb < DISK_BAD_GB ? "bad" : gb < DISK_WARN_GB ? "warn" : "ok";
}

/** MB를 GB 글로: 7082 → "6.9GB". 10GB부터는 소수점을 뗀다 */
export function gbLabel(mb: number): string {
  return gbText(mb / 1024);
}

export function gbText(gb: number): string {
  return gb >= 10 ? `${Math.round(gb)}GB` : `${gb.toFixed(1)}GB`;
}

/** 디스크 여유 GB 글. 비서 기록은 df -g라 GB 아래를 버린다. 그래서 0은 "1GB 미만"이다 */
export function diskText(gb: number): string {
  return gb < 1 ? "1GB 미만" : gbText(gb);
}

/** 바이트 글: 641979 → "627KB", 1208785 → "1.2MB" */
export function bytesLabel(b: number): string {
  if (b < 1024) return `${Math.round(b)}B`;
  const kb = b / 1024;
  if (kb < 1024) return `${Math.round(kb)}KB`;
  const mb = kb / 1024;
  if (mb < 1024) return mb >= 10 ? `${Math.round(mb)}MB` : `${mb.toFixed(1)}MB`;
  return `${(mb / 1024).toFixed(1)}GB`;
}

/**
 * 프로그램 CPU를 코어 몇 개 분량으로: 121 → "코어 1.2개", 33.2 → "코어 0.3개".
 * 맥 전체로 나누면 코어 하나를 꽉 채운 병목이 8%처럼 작게 보여 가려지므로 나누지 않는다(2026-12-10 사용자 결정).
 */
export function coreShare(cpu: number): string {
  return `코어 ${(cpu / 100).toFixed(1)}개`;
}

export type Headline = { level: Level; text: string; reasons: string[] };

/**
 * 맨 위 한 줄. 무거운 것부터 까닭을 붙인다.
 * 멈춘 값이면 판단하지 않고 "멈춘 값"이라고만 한다(오래된 숫자로 괜찮다고 하지 않으려고).
 */
export function headline(now: PerfNow | undefined): Headline {
  if (!now)
    return {
      level: "warn",
      text: "지금 값이 없어요",
      reasons: ["비서의 1분 기록을 아직 받지 못했어요"],
    };
  if (now.stale)
    return {
      level: "warn",
      text: "멈춘 값이에요",
      reasons: ["1분 기록이 3분 넘게 새로 오지 않았어요"],
    };
  const parts: { level: Level; why: string }[] = [];
  const pct = corePct(now.cpuTotal, now.cores);
  if (pct !== undefined)
    parts.push({ level: cpuLevel(pct), why: `CPU 맥 전체의 ${pct}%` });
  const pressure = pressureLevel(now.memUse?.pressure);
  if (pressure)
    parts.push({ level: pressure, why: `메모리 압력 ${now.memUse?.pressure}` });
  else if (now.mem?.swapMb !== undefined)
    parts.push({
      level: swapLevel(now.mem.swapMb),
      why: `스왑 ${gbLabel(now.mem.swapMb)}`,
    });
  if (now.diskFreeGb !== undefined)
    parts.push({
      level: diskLevel(now.diskFreeGb),
      why: `디스크 ${diskText(now.diskFreeGb)} 남음`,
    });
  const level = worst(parts.map((p) => p.level));
  const reasons = parts
    .filter((p) => p.level !== "ok")
    .sort((a, b) => ORDER[b.level] - ORDER[a.level])
    .map((p) => p.why);
  const text =
    level === "ok"
      ? "여유 있어요"
      : level === "warn"
        ? "조금 바빠요"
        : "무거워요";
  return { level, text, reasons };
}

/** 24시간·7일 요약을 나란히 견줄 줄 하나 */
export type SummaryRow = {
  id: string;
  label: string;
  /** 24시간·7일 값. 없으면 undefined */
  values: [number | undefined, number | undefined];
  /** 값마다 화면 글 */
  texts: [string, string];
  /** 막대 길이(0~1). 두 값 중 큰 쪽(또는 기준 max)을 1로 본다 */
  ratios: [number, number];
  /** 작을수록 나쁜 값(디스크 여유) */
  lowIsBad?: boolean;
};

type Def = {
  id: keyof PerfSummary;
  label: string;
  fmt: (v: number) => string;
  /** 막대 끝 값. 없으면 두 값 중 큰 쪽 */
  max?: number;
  lowIsBad?: boolean;
};

/**
 * 24시간·7일 요약을 같은 기준으로 견주는 줄들. CPU는 코어 수를 알면 코어 대비 %로 적고 막대 끝을 100%로 둔다.
 * 두 요약에 모두 없는 칸은 줄을 만들지 않는다.
 */
export function summaryRows(
  day: PerfSummary | undefined,
  week: PerfSummary | undefined,
  cores: number | undefined,
): SummaryRow[] {
  const cpu = (v: number) =>
    cores ? `${Math.round(v / cores)}%` : `${Math.round(v)}%`;
  const cpuMax = cores ? cores * 100 : undefined;
  const defs: Def[] = [
    { id: "cpuAvg", label: "CPU 평균", fmt: cpu, max: cpuMax },
    { id: "cpuMax", label: "CPU 최대", fmt: cpu, max: cpuMax },
    {
      id: "loadMax",
      label: "최대 부하(load)",
      fmt: (v) => (v >= 10 ? `${Math.round(v)}` : v.toFixed(1)),
    },
    { id: "compMaxGb", label: "최대 메모리 압축", fmt: gbText },
    { id: "swapMaxGb", label: "최대 스왑", fmt: gbText },
    {
      id: "diskMinGb",
      label: "가장 적었던 디스크 여유",
      fmt: diskText,
      lowIsBad: true,
    },
    { id: "linkBadMin", label: "회선 나쁨", fmt: (v) => `${Math.round(v)}분` },
    { id: "drops", label: "끊김", fmt: (v) => `${Math.round(v)}번` },
  ];
  const rows: SummaryRow[] = [];
  for (const d of defs) {
    const a = day?.[d.id];
    const b = week?.[d.id];
    if (a === undefined && b === undefined) continue;
    const top = d.max ?? Math.max(a ?? 0, b ?? 0);
    const ratio = (v: number | undefined) =>
      v === undefined || top <= 0 ? 0 : Math.min(1, v / top);
    rows.push({
      id: d.id,
      label: d.label,
      values: [a, b],
      texts: [
        a === undefined ? "-" : d.fmt(a),
        b === undefined ? "-" : d.fmt(b),
      ],
      ratios: [ratio(a), ratio(b)],
      ...(d.lowIsBad ? { lowIsBad: true } : {}),
    });
  }
  return rows;
}

/** 막대 길이: 가장 많이 쓴 프로그램을 1로. 다만 코어 하나(100%)보다 짧게 잡지 않는다 */
export function appRatio(cpu: number, maxCpu: number): number {
  const top = Math.max(maxCpu, 100);
  return Math.min(1, Math.max(0, cpu / top));
}
