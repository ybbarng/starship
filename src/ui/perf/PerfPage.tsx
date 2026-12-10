"use client";

// 맥 성능(2026-12-10 사용자 요청): 지금 부하와 24시간·7일 요약을 한 화면에서 보고, 성능 리포트를 하나씩 연다.
// 이 화면이 묻는 것: 지금 맥이 무거운가(맨 위 한 줄) → 무엇이 무겁게 하나(CPU·메모리·디스크·프로그램) → 요즘 늘 그런가(24시간·7일).
// 값은 /api/v1/perf에서만 받는다(1분마다, 탭이 안 보이면 멈춤). 이 화면 때문에 서버가 ps·top을 띄우지 않는다.
// 리포트는 선실 대시보드처럼 FilePane(가둔 iframe, /api/files 검사)으로 이 화면 자리에 띄운다. 설명: docs/perf.md.
import Link from "next/link";
import { useCallback, useState } from "react";
import { usePerf } from "@/data/hooks";
import { useMinuteClock } from "@/data/limits";
import {
  appRatio,
  bytesLabel,
  corePct,
  coreShare,
  cpuLevel,
  diskLevel,
  diskText,
  gbLabel,
  gbText,
  headline,
  LEVEL_LABEL,
  type Level,
  memLevel,
  memUseText,
  pressureHourText,
  pressureLevel,
  pressureSlots,
  type SummaryRow,
  summaryRows,
  swapLevel,
} from "@/perf/view";
import type {
  MemPressure,
  Perf,
  PerfApp,
  PerfNow,
  PerfView,
} from "@/protocol/perf";
import cockpit from "@/protos/cockpit/cockpit.module.css";
import { FilePane } from "@/ui/files/FilePane";
import { syncViewParam } from "@/ui/files/viewParam";
import { paneKind } from "@/ui/kit/filePaths";
import { agoLabel } from "@/ui/kit/labels";
import { viewMenuItems } from "@/ui/map/viewMenu";

const COLOR: Record<Level, string> = {
  ok: "#5ee08a",
  warn: "#ffcf5c",
  bad: "#ff6b6b",
};
const DAY = "#7ce0ff";
const WEEK = "#9aa6bd";

export function PerfPage({ initialView }: { initialView?: string }) {
  const query = usePerf();
  const data = query.data;
  const now = useMinuteClock();
  const [viewing, setViewing] = useState<string | null>(() =>
    initialView && paneKind(initialView) ? initialView : null,
  );
  const showFile = useCallback((p: string) => {
    setViewing(p);
    syncViewParam(p);
  }, []);
  const closeFile = useCallback(() => {
    setViewing(null);
    syncViewParam(null);
  }, []);

  return (
    <main className={`flex h-dvh flex-col text-white ${cockpit.panel}`}>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-black/50 px-4 py-2.5 shadow-[0_1px_0_rgba(255,255,255,0.04)]">
        <Link
          href="/"
          className="rounded px-2 py-1 text-[12px] text-white/55 hover:bg-white/[0.06] hover:text-white"
        >
          ← 조종석으로
        </Link>
        <h1 className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[10px] font-semibold tracking-[0.3em] text-[#7ce0ff]/80">
            ENGINE ROOM
          </span>
          <span className="text-[15px] font-semibold">맥 성능</span>
          <span className="text-[12px] text-white/50">
            · 지금 부하와 하루·일주일 요약
          </span>
        </h1>
        {data && <Source data={data} failed={query.isError} />}
      </header>

      {viewing ? (
        <div className="min-h-0 flex-1 p-3">
          <FilePane
            path={viewing}
            onClose={closeFile}
            closeLabel="맥 성능으로 돌아가기"
          />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {query.isLoading ? (
            <p className="p-6 text-white/55">맥 성능을 읽는 중…</p>
          ) : !data ? (
            <p className="p-6 text-white/55">
              맥 성능을 읽지 못했어요 · {query.error?.message}
            </p>
          ) : data.status === "none" || !data.perf ? (
            <section className="mx-auto max-w-[760px] p-6">
              <p className="text-[15px]">본부에 맥 성능 기록이 아직 없어요.</p>
              <p className="mt-1 text-[13px] text-white/50">
                비서 서버가 /v1/perf를 내주기 시작하면 여기에 보여요.
              </p>
            </section>
          ) : (
            <Body
              perf={data.perf}
              problems={data.problems}
              now={now}
              onOpen={showFile}
            />
          )}
          {data && query.isError && (
            <p className="px-4 pb-4 text-[12px] text-[#ffcf5c]">
              새로 읽지 못해 마지막으로 받은 값을 보이고 있어요 ·{" "}
              {query.error?.message}
            </p>
          )}
        </div>
      )}
    </main>
  );
}

function Source({ data, failed }: { data: PerfView; failed: boolean }) {
  return (
    <span className="ml-auto flex flex-wrap items-center gap-x-3 text-[11.5px] text-white/50">
      {data.source === "demo" && (
        <span className="rounded bg-[#ffd84a]/15 px-1.5 py-0.5 font-semibold text-[#ffd84a]">
          데모 · 지어낸 숫자예요
        </span>
      )}
      <span data-perf-refresh>
        {failed
          ? "새로 읽지 못함"
          : "1분마다 새로 읽어요 · 실시간 값도 최대 1분 늦어요"}
      </span>
    </span>
  );
}

function Body({
  perf,
  problems,
  now,
  onOpen,
}: {
  perf: Perf;
  problems: string[];
  now: number;
  onOpen: (path: string) => void;
}) {
  const n = perf.now;
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-5 px-4 py-5">
      <Headline now={n} clock={now} />
      {n && <NowGrid n={n} perf={perf} />}
      {n && (n.apps.length > 0 || n.top.length > 0) && (
        <section className="grid gap-3 md:grid-cols-2">
          <Apps
            title="많이 쓰는 프로그램"
            hint="같은 프로그램의 여러 프로세스를 합친 값"
            apps={n.apps}
            dim={n.stale}
            attr="apps"
          />
          <Apps
            title="많이 쓰는 프로세스 5개"
            hint="프로세스 하나하나"
            apps={n.top.slice(0, 5)}
            dim={n.stale}
            attr="top"
          />
        </section>
      )}
      <Summary perf={perf} cores={n?.cores} />
      <Reports perf={perf} now={now} onOpen={onOpen} />
      {problems.length > 0 && (
        <details className="text-[12px] text-white/50">
          <summary className="cursor-pointer">
            받은 값 중 형식이 틀려 뺀 것 {problems.length}개
          </summary>
          <ul className="mt-1 list-disc pl-5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Headline({ now: n, clock }: { now?: PerfNow; clock: number }) {
  const h = headline(n);
  const color = COLOR[h.level];
  const age = n && clock > 0 ? agoLabel(n.at, clock) : null;
  return (
    <section
      data-perf-headline={h.level}
      data-perf-stale={n?.stale ? "true" : undefined}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3"
      style={{ borderColor: `${color}55`, background: `${color}10` }}
    >
      <span
        className="h-3 w-3 shrink-0 rounded-full"
        style={{ background: color, boxShadow: `0 0 10px ${color}` }}
      />
      <span className="text-[18px] font-semibold" style={{ color }}>
        지금 맥은 {h.text}
      </span>
      {h.reasons.length > 0 && (
        <span className="text-[13px] text-white/75">
          {h.reasons.join(" · ")}
        </span>
      )}
      {age && (
        <span className="ml-auto text-[12px] text-white/55">
          {n?.stale ? (
            <strong className="rounded bg-[#ffcf5c]/15 px-1.5 py-0.5 text-[#ffd84a]">
              멈춘 값 · {age} 기록
            </strong>
          ) : (
            `${age} 기록`
          )}
        </span>
      )}
    </section>
  );
}

function Card({
  title,
  level,
  children,
  attr,
  dim,
}: {
  title: string;
  level?: Level;
  children: React.ReactNode;
  attr: string;
  dim?: boolean;
}) {
  return (
    <section
      data-perf-card={attr}
      className={`flex flex-col gap-2 rounded-xl px-4 py-3 ${cockpit.bay} ${dim ? "opacity-60" : ""}`}
    >
      <h2 className="flex items-baseline justify-between text-[12px] font-semibold text-white/70">
        {title}
        {level && (
          <span
            className="rounded px-1.5 py-0.5 text-[11px]"
            style={{ color: COLOR[level], background: `${COLOR[level]}1a` }}
          >
            {LEVEL_LABEL[level]}
          </span>
        )}
      </h2>
      {children}
    </section>
  );
}

/** 0~1 막대. 기준선(marks, 0~1)이 있으면 얇은 선으로 긋는다 */
function Bar({
  ratio,
  color,
  marks = [],
  label,
}: {
  ratio: number;
  color: string;
  marks?: number[];
  label: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      className="relative block h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
    >
      <span
        className="absolute inset-y-0 left-0 rounded-full"
        style={{
          width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
          background: color,
        }}
      />
      {marks.map((m) => (
        <span
          key={m}
          className="absolute inset-y-0 w-px bg-white/40"
          style={{ left: `${m * 100}%` }}
        />
      ))}
    </span>
  );
}

/**
 * 메모리 압력 % 시간별 그래프(2026-12-10 사용자 요청: 눈으로 높다 낮다를 알 수 있게).
 * 시간마다 최소~최대를 세로 막대로, 평균을 흰 가로선으로 긋는다. 세로축은 0~100 고정이다(축이 움직이면 높낮이를 못 잰다).
 * macOS는 경고·위험 기준 %를 공개하지 않아 기준선을 긋지 않는다. 막대에 마우스를 올리면 그 시간 최소·최대·평균.
 */
/**
 * 압력 막대 색: 그 시간 가장 나빴던 macOS 단계가 경고면 노랑, 위험이면 빨강, 그 밖(정상·없음)은 어두운 회청색.
 * 정상 막대를 어둡게 둬야 경고·위험 막대가 색이 아니라 밝기로도 튄다(보라는 빨강과 밝기가 같아 색약이면 구분이 어렵다).
 */
function barColor(worst: string | undefined): string {
  const lv = pressureLevel(worst);
  return lv === "warn" || lv === "bad" ? COLOR[lv] : "#5b6b85";
}

function PressureChart({
  mp,
  nowPct,
  at,
}: {
  mp: MemPressure;
  nowPct?: number;
  at: number;
}) {
  const [span, setSpan] = useState<24 | 168>(24);
  const slots = pressureSlots(mp.hourly, span, at);
  const range = span === 24 ? mp.last24h : mp.last7d;
  const spanLabel = span === 24 ? "24시간" : "7일";
  const W = 240;
  const H = 100;
  const step = W / slots.length;
  const bw = Math.max(1, step * (span === 24 ? 0.7 : 0.85));
  return (
    <div className="flex flex-col gap-1.5" data-perf-pressure>
      <span className="flex items-baseline justify-between">
        <span className="text-white/70">메모리 압력</span>
        <span className="flex gap-1 text-[11px]">
          {([24, 168] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpan(s)}
              aria-pressed={span === s}
              className={`rounded px-1.5 py-0.5 ${span === s ? "bg-white/15 text-white/90" : "text-white/50 hover:text-white/80"}`}
            >
              {s === 24 ? "24시간" : "7일"}
            </button>
          ))}
        </span>
      </span>
      <span className="tabular-nums text-white/85">
        {nowPct !== undefined && (
          <>
            지금 <b className="font-semibold">{Math.round(nowPct)}%</b>
          </>
        )}
        {range && (
          <span className="text-white/60">
            {nowPct !== undefined ? " · " : ""}
            {spanLabel} 최소 {Math.round(range.min)}% · 최대{" "}
            {Math.round(range.max)}%
          </span>
        )}
      </span>
      <div className="flex gap-1.5">
        <span className="flex h-20 flex-col justify-between text-right text-[10px] leading-none text-white/40 tabular-nums">
          <span>100</span>
          <span>50</span>
          <span>0</span>
        </span>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-20 w-full rounded bg-white/[0.04]"
          role="img"
          aria-label={`메모리 압력 시간별 최소·최대, 최근 ${spanLabel}`}
        >
          {[25, 50, 75].map((y) => (
            <line
              key={y}
              x1={0}
              x2={W}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.08)"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {slots.map((s, i) => {
            if (!s.h) return null;
            const x = i * step + (step - bw) / 2;
            const top = H - s.h.max;
            const height = Math.max(1.5, s.h.max - s.h.min);
            return (
              <g key={s.hour}>
                <title>{pressureHourText(s.h)}</title>
                <rect
                  x={i * step}
                  y={0}
                  width={step}
                  height={H}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={Math.min(top, H - 1.5)}
                  width={bw}
                  height={height}
                  rx={Math.min(1.5, bw / 2)}
                  fill={barColor(s.h.worst)}
                  opacity={0.85}
                />
                <line
                  x1={x}
                  x2={x + bw}
                  y1={H - s.h.avg}
                  y2={H - s.h.avg}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>
      </div>
      <span className="flex justify-between pl-6 text-[10.5px] text-white/40">
        <span>{spanLabel} 전</span>
        <span>지금</span>
      </span>
      <span className="text-[11.5px] text-white/50">
        높을수록 빠듯해요 · 막대는 시간마다 최소~최대, 흰 선은 평균 ·{" "}
        <span style={{ color: COLOR.warn }}>노랑</span>·
        <span style={{ color: COLOR.bad }}>빨강</span>은 그 시간에 macOS
        경고·위험이 있었음
      </span>
    </div>
  );
}

/** CPU 반원 게이지. 60%·85% 자리에 눈금 */
function CpuGauge({ pct, level }: { pct: number; level: Level }) {
  const r = 40;
  const arc = (from: number, to: number) => {
    const a0 = Math.PI * (1 - from);
    const a1 = Math.PI * (1 - to);
    const x0 = r * Math.cos(a0);
    const y0 = -r * Math.sin(a0);
    const x1 = r * Math.cos(a1);
    const y1 = -r * Math.sin(a1);
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  };
  const v = Math.max(0, Math.min(1, pct / 100));
  return (
    <svg viewBox="-50 -48 100 56" className="w-full max-w-[180px]" aria-hidden>
      <path
        d={arc(0, 1)}
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.1"
        strokeWidth="9"
      />
      {v > 0 && (
        <path d={arc(0, v)} fill="none" stroke={COLOR[level]} strokeWidth="9" />
      )}
      {[0.6, 0.85].map((m) => {
        const a = Math.PI * (1 - m);
        return (
          <line
            key={m}
            x1={(r - 7) * Math.cos(a)}
            y1={-(r - 7) * Math.sin(a)}
            x2={(r + 7) * Math.cos(a)}
            y2={-(r + 7) * Math.sin(a)}
            stroke="#ffffff"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
        );
      })}
      <text
        y="-4"
        textAnchor="middle"
        fontSize="20"
        fontWeight="700"
        fill="#f4f6fa"
      >
        {pct}%
      </text>
    </svg>
  );
}

function NowGrid({ n, perf }: { n: PerfNow; perf: Perf }) {
  const pct = corePct(n.cpuTotal, n.cores);
  const day = perf.last24h;
  const week = perf.last7d;
  const swapMb = n.mem?.swapMb;
  const compMb = n.mem?.compressedMb;
  // 메모리 막대 끝: 지금 값과 하루 최대 중 큰 쪽(하루 중 어디쯤인지 보이게)
  const compTop = Math.max((compMb ?? 0) / 1024, day?.compMaxGb ?? 0);
  const swapTop = Math.max((swapMb ?? 0) / 1024, day?.swapMaxGb ?? 0, 8);
  // 쓰는 양(memUse)이 있으면 "몇 GB 중 몇 GB"와 압력 단계로 보인다. 옛 기록엔 없어 압축·스왑 카드로 돌아간다
  const use = n.memUse;
  const useLevel = pressureLevel(use?.pressure);
  const fallbackLevel = memLevel(n);
  // 압력이 정상이면 등급 글자를 달지 않는다(경고·위험만)
  const cardMemLevel = use
    ? useLevel === "ok"
      ? undefined
      : useLevel
    : fallbackLevel;
  const net = n.net;
  const netTop = net ? Math.max(net.rxBytes, net.txBytes, 1) : 1;
  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Card
        title="CPU"
        attr="cpu"
        level={pct !== undefined && !n.stale ? cpuLevel(pct) : undefined}
        dim={n.stale}
      >
        {pct !== undefined ? (
          <>
            <div className="flex justify-center">
              <CpuGauge pct={pct} level={cpuLevel(pct)} />
            </div>
            <p className="text-center text-[12.5px] text-white/75">
              맥 전체의 {pct}% · 코어 {n.cores}개 중{" "}
              {((n.cpuTotal ?? 0) / 100).toFixed(1)}개 분량
            </p>
            <p className="text-[11.5px] leading-snug text-white/55">
              성능 코어와 효율 코어가 나뉜 맥은 50%쯤이어도 성능 코어는 이미 다
              찼을 수 있어요.
            </p>
          </>
        ) : (
          <p className="text-[13px] text-white/60">
            {n.cpuTotal !== undefined
              ? `CPU 합 ${Math.round(n.cpuTotal)}% (코어 수 모름)`
              : "CPU 값이 없어요"}
          </p>
        )}
        {n.load1 !== undefined && (
          <p className="text-[12px] text-white/55">
            1분 평균 부하(load) {n.load1.toFixed(1)}
            {n.cores ? ` · 코어 ${n.cores}개` : ""}
          </p>
        )}
      </Card>

      <Card
        title="메모리"
        attr="mem"
        level={n.stale ? undefined : cardMemLevel}
        dim={n.stale}
      >
        {use ? (
          <div className="flex flex-col gap-2.5 text-[12.5px]">
            <div className="flex flex-col gap-1">
              <span className="text-[15px] font-semibold tabular-nums text-white/90">
                {memUseText(use.usedGb, use.totalGb)}
              </span>
              <Bar
                ratio={Math.min(1, use.usedGb / use.totalGb)}
                color={COLOR[useLevel ?? "ok"]}
                label={memUseText(use.usedGb, use.totalGb)}
              />
              <span className="text-[11.5px] text-white/50">
                캐시는 빼고 앱이 실제로 쓰는 양이에요
              </span>
            </div>
            {perf.memPressure && (
              <PressureChart
                mp={perf.memPressure}
                nowPct={use.pressurePct}
                at={perf.at}
              />
            )}
            {swapMb !== undefined && (
              <p className="flex items-baseline justify-between">
                <span className="text-white/70">스왑</span>
                <span className="tabular-nums">
                  지금 <b className="font-semibold">{gbLabel(swapMb)}</b>
                  {day?.swapMaxGb !== undefined && (
                    <span className="text-white/60">
                      {" "}
                      · 24시간 최대 {gbText(day.swapMaxGb)}
                    </span>
                  )}
                </span>
              </p>
            )}
          </div>
        ) : n.mem ? (
          <div className="flex flex-col gap-2.5 text-[12.5px]">
            {compMb !== undefined && (
              <Meter
                label="압축"
                value={gbLabel(compMb)}
                ratio={compTop ? compMb / 1024 / compTop : 0}
                color="#a58cff"
                note={
                  day?.compMaxGb !== undefined
                    ? `하루 최대 ${gbText(day.compMaxGb)}`
                    : undefined
                }
              />
            )}
            {swapMb !== undefined && (
              <Meter
                label="스왑"
                value={gbLabel(swapMb)}
                ratio={swapMb / 1024 / swapTop}
                color={COLOR[swapLevel(swapMb)]}
                marks={[2 / swapTop, 8 / swapTop].filter((m) => m < 1)}
                note={`2GB부터 주의, 8GB부터 무거움${day?.swapMaxGb !== undefined ? ` · 하루 최대 ${gbText(day.swapMaxGb)}` : ""}`}
              />
            )}
            {n.mem.freeMb !== undefined && (
              <p className="text-white/65">
                비어 있는 메모리 {gbLabel(n.mem.freeMb)}
              </p>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-white/60">메모리 값이 없어요</p>
        )}
      </Card>

      <Card
        title="디스크 여유"
        attr="disk"
        level={
          n.diskFreeGb !== undefined && !n.stale
            ? diskLevel(n.diskFreeGb)
            : undefined
        }
        dim={n.stale}
      >
        {n.diskFreeGb !== undefined ? (
          <div className="flex flex-col gap-2 text-[12.5px]">
            <p className="text-[24px] font-semibold tabular-nums">
              {diskText(n.diskFreeGb)}
              <span className="ml-1 text-[12px] font-normal text-white/55">
                남음
              </span>
            </p>
            <Bar
              ratio={Math.min(1, n.diskFreeGb / 100)}
              color={COLOR[diskLevel(n.diskFreeGb)]}
              marks={[0.1, 0.3]}
              label={`디스크 여유 ${diskText(n.diskFreeGb)}, 100GB 기준`}
            />
            <p className="text-white/55">
              30GB 밑이면 주의, 10GB 밑이면 무거움
              {week?.diskMinGb !== undefined
                ? ` · 7일 중 가장 적을 때 ${diskText(week.diskMinGb)}`
                : ""}
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-white/60">디스크 값이 없어요</p>
        )}
      </Card>

      <Card title="지난 1분 송수신" attr="net" dim={n.stale}>
        {net ? (
          <div className="flex flex-col gap-2.5 text-[12.5px]">
            <Meter
              label="받음"
              value={bytesLabel(net.rxBytes)}
              ratio={net.rxBytes / netTop}
              color="#6cb6ff"
            />
            <Meter
              label="보냄"
              value={bytesLabel(net.txBytes)}
              ratio={net.txBytes / netTop}
              color="#ffb86c"
            />
            {(day?.linkBadMin !== undefined || day?.drops !== undefined) && (
              <p className="text-white/55">
                하루 동안 회선 나쁨 {Math.round(day?.linkBadMin ?? 0)}분 · 끊김{" "}
                {Math.round(day?.drops ?? 0)}번
              </p>
            )}
          </div>
        ) : (
          <p className="text-[13px] text-white/60">송수신 값이 없어요</p>
        )}
      </Card>
    </section>
  );
}

function Meter({
  label,
  value,
  ratio,
  color,
  marks,
  note,
}: {
  label: string;
  value: string;
  ratio: number;
  color: string;
  marks?: number[];
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex items-baseline justify-between">
        <span className="text-white/70">{label}</span>
        <span className="font-semibold tabular-nums">{value}</span>
      </span>
      <Bar
        ratio={ratio}
        color={color}
        marks={marks}
        label={`${label} ${value}`}
      />
      {note && <span className="text-[11.5px] text-white/50">{note}</span>}
    </div>
  );
}

function Apps({
  title,
  hint,
  apps,
  dim,
  attr,
}: {
  title: string;
  hint: string;
  apps: PerfApp[];
  dim: boolean;
  attr: string;
}) {
  const max = apps[0]?.cpu ?? 0;
  return (
    <Card title={title} attr={attr} dim={dim}>
      <p className="-mt-1 text-[11.5px] text-white/50">
        {hint} · 코어 하나를 꽉 채우면 1.0개
      </p>
      {apps.length === 0 ? (
        <p className="text-[13px] text-white/60">값이 없어요</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {apps.map((a, i) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: 프로세스 목록은 이름이 겹칠 수 있고, 순위 자리가 곧 열쇠다
              key={`${a.n}-${i}`}
              className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-2 text-[12.5px]"
            >
              <span className="truncate text-white/85" title={a.n}>
                {a.n}
              </span>
              <Bar
                ratio={appRatio(a.cpu, max)}
                color="#7ce0ff"
                label={`${a.n} CPU ${coreShare(a.cpu)}`}
              />
              <span className="w-[5.5rem] text-right tabular-nums text-white/70">
                {coreShare(a.cpu)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Summary({ perf, cores }: { perf: Perf; cores?: number }) {
  const rows = summaryRows(perf.last24h, perf.last7d, cores);
  if (rows.length === 0) return null;
  const hours = (h?: number) => (h === undefined ? "" : ` · 기록 ${h}시간`);
  return (
    <section
      data-perf-card="summary"
      className={`flex flex-col gap-3 rounded-xl px-4 py-3 ${cockpit.bay}`}
    >
      <h2 className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px] font-semibold text-white/70">
        하루·일주일 요약
        <span className="flex items-center gap-1.5 font-normal text-white/60">
          <span className="h-2 w-3 rounded-sm" style={{ background: DAY }} />
          24시간{hours(perf.last24h?.hours)}
        </span>
        <span className="flex items-center gap-1.5 font-normal text-white/60">
          <span className="h-2 w-3 rounded-sm" style={{ background: WEEK }} />
          7일{hours(perf.last7d?.hours)}
        </span>
        {cores ? (
          <span className="font-normal text-white/50">
            CPU는 맥 전체(코어 {cores}개) 대비
          </span>
        ) : null}
      </h2>
      <ul className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
        {rows.map((r) => (
          <SummaryLine key={r.id} row={r} />
        ))}
      </ul>
    </section>
  );
}

function SummaryLine({ row }: { row: SummaryRow }) {
  return (
    <li
      data-perf-summary={row.id}
      className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] items-center gap-x-3 text-[12.5px]"
    >
      <span className="text-white/75">
        {row.label}
        {row.lowIsBad && (
          <span className="block text-[11px] text-white/50">적을수록 나쁨</span>
        )}
      </span>
      <span className="flex flex-col gap-1">
        {([0, 1] as const).map((i) => (
          <span key={i} className="flex items-center gap-2">
            <Bar
              ratio={row.ratios[i]}
              color={i === 0 ? DAY : WEEK}
              label={`${i === 0 ? "24시간" : "7일"} ${row.label} ${row.texts[i]}`}
            />
            <span className="w-14 shrink-0 text-right tabular-nums text-white/80">
              {row.texts[i]}
            </span>
          </span>
        ))}
      </span>
    </li>
  );
}

function Reports({
  perf,
  now,
  onOpen,
}: {
  perf: Perf;
  now: number;
  onOpen: (path: string) => void;
}) {
  const items = viewMenuItems(perf.reports, now || Date.now());
  return (
    <section
      data-perf-card="reports"
      className={`flex flex-col gap-2 rounded-xl px-4 py-3 ${cockpit.bay}`}
    >
      <h2 className="text-[12px] font-semibold text-white/70">
        성능 리포트
        <span className="ml-2 font-normal text-white/50">
          누르면 이 자리에 열려요
        </span>
      </h2>
      {items.length === 0 ? (
        <p className="text-[13px] text-white/60">리포트가 없어요</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                data-perf-report={v.id}
                onClick={() => onOpen(v.path)}
                title={v.path}
                className="flex w-full items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-2 text-left text-[13px] text-white/90 hover:bg-white/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7ce0ff]"
              >
                <span className="min-w-0 flex-1 truncate">{v.label}</span>
                {v.made && (
                  <span className="shrink-0 text-[11px] text-white/50">
                    {v.made}
                  </span>
                )}
                {v.stale && (
                  <span
                    className="shrink-0 rounded bg-[#ffcf5c]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#ffd84a]"
                    title="만든 지 6시간이 넘었어요"
                  >
                    오래됨
                  </span>
                )}
                <span aria-hidden className="text-white/50">
                  →
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
