"use client";

// 조종석 결재함(2026-11-02, '지금 할 일' 한 장을 대신함). 묶는 규칙은 inboxGroups.ts, 설계는 docs/cockpit-inbox.md.
//   왼쪽 맨 위 = 코드 리뷰 칸(2026-11-03): 사람이 봐야 할 코드 리뷰를 승무원 상관없이 오래된 것부터. 누르면 그 서류 한 장
//   왼쪽 = 승무원 목차: 기다리는 일이 있는 승무원(건수·가장 오래 기다린 시간·지금 하는 일), 그 아래 나머지 승무원
//   가운데 = 고른 승무원의 결재 서류: 제목 전체·세부·선택지를 모두 펼치고 그 자리에서 처리
import Link from "next/link";
import {
  Children,
  memo,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAct, useBridgeStatus, useCrewDesk } from "@/data/hooks";
import { useSent } from "@/data/sent";
import { useToast } from "@/data/toast";
import type { Desk } from "@/protocol/desk";
import type { Context, Crew, Task } from "@/protocol/v1";
import { AnswerList } from "@/ui/desk/Answers";
import { FilePaneProvider } from "@/ui/files/paneTarget";
import {
  ago,
  CONTEXT_COLOR,
  CONTEXT_LABEL,
  elapsed,
  KIND_LABEL,
  sourceLabel,
  TaskActions,
} from "@/ui/kit";
import { FileButtons } from "@/ui/kit/FileButtons";
import { findPaths } from "@/ui/kit/filePaths";
import styles from "./cockpit.module.css";
import { inboxEmpty } from "./hqLink";
import { focusLost, focusPaper, indexButton, sheetPapers } from "./inboxFocus";
import {
  type InboxGroup,
  LOOSE_KEY,
  PILE_KEY,
  REVIEW_LATE_MS,
  REVIEW_PREFIX,
  type ReviewLane,
  STALE_MS,
} from "./inboxGroups";
import { type InboxRow, nestedCrewIds, teamsByForeman } from "./inboxTeams";
import {
  bulkCandidates,
  type RecommendedPlan,
  recommendedPlan,
  splitInbox,
} from "./inboxTriage";
import { CrewLamp, MapBadge, sortCrew } from "./Panel";
import { ContextTag, KEY_SMALL } from "./parts";

const LATE_MS = 3600_000;

function groupName(g: InboxGroup): string {
  if (g.key === LOOSE_KEY) return "새 일";
  if (g.key === PILE_KEY) return "쌓인 결정";
  if (g.crew) return g.crew.name;
  // 리뷰 칸에서 연 한 장: 승무원 목록에 없으면 crewId, 승무원 없이 왔으면 "새 일"
  if (g.key.startsWith(REVIEW_PREFIX)) return g.tasks[0]?.crewId ?? "새 일";
  return g.key;
}

function groupContext(g: InboxGroup): Context {
  return g.crew?.context ?? g.tasks[0]?.context ?? "work";
}

function ageTone(since: number, now: number): string {
  const d = now - since;
  return d > STALE_MS
    ? "text-[#ff8a7a]"
    : d > LATE_MS
      ? "text-[#ffd84a]"
      : "text-white/50";
}

/* ───────────── 왼쪽: 승무원 목차 ───────────── */

/** 결재함 맨 위 코드 리뷰 칸. 0건이면 숨긴다. 건수는 아래 "결재 n"에 이미 들어 있어 따로 더하지 않는다 */
function ReviewLaneBox({
  lane,
  selected,
  crew,
  now,
  onSelect,
}: {
  lane: ReviewLane;
  selected: string | undefined;
  crew: Crew[];
  now: number;
  onSelect: (key: string) => void;
}) {
  if (!lane.tasks.length) return null;
  const late = lane.late > 0;
  const nameOf = (t: Task) =>
    (t.crewId && crew.find((c) => c.id === t.crewId)?.name) ||
    t.crewId ||
    t.from;
  return (
    <div
      data-review-lane
      data-scroll-inside
      data-review-late={late ? lane.late : undefined}
      className={`shrink-0 rounded-md border px-1 pt-1 pb-1 ${
        late
          ? "border-[#ff8a7a]/35 bg-[#ff8a7a]/[0.06]"
          : "border-[#b9a2ff]/25 bg-[#b9a2ff]/[0.05]"
      }`}
    >
      <div
        className={`flex items-center gap-2 px-1 text-[9.5px] font-semibold tracking-[0.22em] ${
          late ? "text-[#ff8a7a]" : "text-[#cdbdff]/80"
        }`}
      >
        <span>코드 리뷰 {lane.tasks.length}</span>
        <span
          className={`h-px flex-1 ${late ? "bg-[#ff8a7a]/25" : "bg-[#b9a2ff]/20"}`}
        />
        {late && (
          <span className="tracking-normal">반나절 넘음 {lane.late}</span>
        )}
      </div>
      <ul className="mt-0.5 max-h-[132px] space-y-px overflow-y-auto [scrollbar-color:rgba(255,255,255,.15)_transparent] [scrollbar-width:thin]">
        {lane.tasks.map((t) => {
          const key = `${REVIEW_PREFIX}${t.id}`;
          const on = key === selected;
          const old = now - t.since > REVIEW_LATE_MS;
          return (
            <li key={t.id}>
              <button
                type="button"
                data-review-item={t.id}
                aria-pressed={on}
                onClick={() => onSelect(key)}
                title={t.title}
                className={`flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[11.5px] transition ${
                  on
                    ? "bg-[#7fb8ff]/[0.13] shadow-[inset_2px_0_0_#7fb8ff]"
                    : "hover:bg-white/[0.06]"
                }`}
              >
                <span className="max-w-[38%] shrink-0 truncate font-semibold text-white/80">
                  {nameOf(t)}
                </span>
                <span className="min-w-0 flex-1 truncate text-white/60">
                  {t.title}
                </span>
                <span
                  className={`shrink-0 font-mono text-[10.5px] tabular-nums ${
                    old ? "text-[#ff8a7a]" : ageTone(t.since, now)
                  }`}
                >
                  {elapsed(t.since, now)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 목차 한 줄: 승무원 묶음 하나. 작업팀은 소장 줄 아래에 들여서 "작업팀" 꼬리표를 단다 */
function GroupItem({
  g,
  on,
  now,
  tag,
  onSelect,
}: {
  g: InboxGroup;
  on: boolean;
  now: number;
  /** "소장"·"작업팀" 꼬리표(현장 방식). 없으면 달지 않는다 */
  tag?: "소장" | "작업팀";
  onSelect: (key: string) => void;
}) {
  return (
    <button
      type="button"
      data-inbox-group={g.key}
      data-inbox-team={tag === "작업팀" ? "" : undefined}
      aria-pressed={on}
      onClick={() => onSelect(g.key)}
      className={`relative block w-full rounded-md px-2 py-1.5 text-left transition ${
        on
          ? "bg-[#7fb8ff]/[0.13] shadow-[inset_2px_0_0_#7fb8ff]"
          : "hover:bg-white/[0.06]"
      }`}
    >
      {/* 이름이 먼저 자리를 갖고, 숫자가 들어갈 자리가 모자라면 숫자만 다음 줄 오른쪽으로 내려간다(NameFirst) */}
      <NameFirst
        className="text-[12px]"
        name={
          <>
            {g.crew ? (
              <CrewLamp status={g.crew.status} />
            ) : (
              <span className="h-[7px] w-[7px] shrink-0 rounded-full border border-dashed border-white/40" />
            )}
            <span
              className="h-2.5 w-[3px] shrink-0 rounded-sm"
              style={{ background: CONTEXT_COLOR[groupContext(g)] }}
            />
            {tag && <RoleTag tag={tag} />}
            <span
              data-crew-name
              className={`truncate font-semibold ${on ? "text-white" : "text-white/85"}`}
            >
              {groupName(g)}
            </span>
          </>
        }
      >
        {g.answers > 0 && (
          <span
            data-group-answers
            title={`답해 둔 것 ${g.answers}`}
            className="rounded-full bg-[#7ce0ff]/20 px-1.5 text-[10.5px] leading-[15px] font-bold text-[#bfefff] tabular-nums"
          >
            답 {g.answers}
          </span>
        )}
        {g.tasks.length > 0 && (
          <span className="rounded-full bg-[#ffd84a] px-1.5 text-[10.5px] leading-[15px] font-bold text-hull-950 tabular-nums">
            {g.tasks.length}
          </span>
        )}
      </NameFirst>
      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 pl-[19px] text-[10.5px]">
        <span className="min-w-0 flex-1 truncate text-white/50">
          {g.key === LOOSE_KEY
            ? "감시·알림·리뷰 등 승무원 없이 온 일"
            : (g.crew?.activity ?? "")}
        </span>
        {g.stale > 0 && (
          <span className="shrink-0 text-[#ff8a7a]">묵음 {g.stale}</span>
        )}
        {g.tasks.length > 0 && (
          <span
            className={`shrink-0 font-mono tabular-nums ${ageTone(g.oldest, now)}`}
          >
            {ago(g.oldest, now)}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * 승무원 이름 줄: 이름(등·꼬리표 포함)이 먼저 자리를 갖고, 뒤의 숫자·배지는 남는 자리에 오른쪽으로 붙는다.
 * 자리가 모자라면 숫자 묶음만 다음 줄 오른쪽으로 내려간다. 이름은 칸 전체보다 길 때만 말줄임한다.
 * 배지가 shrink-0이고 이름만 줄어들 수 있어서, 작업팀·기다림 수가 크면 이름이 "we…"까지 줄던 일(2026-11-24).
 */
function NameFirst({
  name,
  children,
  className = "",
}: {
  name: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const tail = Children.toArray(children);
  return (
    <span
      className={`flex min-w-0 flex-wrap items-center gap-x-1.5 ${className}`}
    >
      <span className="flex max-w-full min-w-0 items-center gap-1.5">
        {name}
      </span>
      {tail.length > 0 && (
        <span
          data-name-tail
          className="ml-auto flex shrink-0 items-center gap-1.5"
        >
          {tail}
        </span>
      )}
    </span>
  );
}

function RoleTag({ tag }: { tag: "소장" | "작업팀" }) {
  return (
    <span
      className={`shrink-0 rounded px-1 text-[9.5px] leading-[14px] font-semibold ${
        tag === "소장"
          ? "bg-[#e9b872]/20 text-[#f3d3a0]"
          : "bg-white/[0.08] text-white/60"
      }`}
    >
      {tag}
    </span>
  );
}

/**
 * 작업팀을 둔 소장 줄: 소장 묶음(결재가 없으면 소장 이름만), 그 아래 작업팀을 들여 접어 둔다.
 * 결재가 있는 작업팀이 있으면 펼쳐 두고, 결재 없는 작업팀만 있으면 접어 둔다. 고른 작업팀은 늘 보인다.
 */
function ForemanRow({
  row,
  selected,
  now,
  onSelect,
  onCrew,
}: {
  row: InboxRow;
  selected: string | undefined;
  now: number;
  onSelect: (key: string) => void;
  onCrew: (id: string) => void;
}) {
  const boss = row.foreman;
  const [picked, setOpen] = useState<boolean | null>(null);
  const holdsSelected = row.teams.some((g) => g.key === selected);
  const open = holdsSelected || (picked ?? row.teams.length > 0);
  const count = row.teams.length + row.idleTeams.length;
  const teamDecisions = row.teams.reduce((n, g) => n + g.tasks.length, 0);
  if (!boss) return null;
  return (
    <div data-inbox-foreman={boss.id}>
      {row.group ? (
        <GroupItem
          g={row.group}
          on={row.group.key === selected}
          now={now}
          tag="소장"
          onSelect={onSelect}
        />
      ) : (
        <button
          type="button"
          onClick={() => onCrew(boss.id)}
          title={`${boss.name} 승무원 정보`}
          className="block w-full rounded-md px-2 py-1.5 text-left hover:bg-white/[0.06]"
        >
          <NameFirst
            className="text-[12px]"
            name={
              <>
                <CrewLamp status={boss.status} />
                <span
                  className="h-2.5 w-[3px] shrink-0 rounded-sm"
                  style={{ background: CONTEXT_COLOR[boss.context] }}
                />
                <RoleTag tag="소장" />
                <span
                  data-crew-name
                  className="truncate font-semibold text-white/70"
                >
                  {boss.name}
                </span>
              </>
            }
          >
            <span className="text-[10.5px] text-white/50">결재 없음</span>
          </NameFirst>
        </button>
      )}
      <button
        type="button"
        data-team-fold={boss.id}
        aria-expanded={open}
        disabled={holdsSelected}
        onClick={() => setOpen(!open)}
        className="ml-[22px] flex items-center gap-1 rounded px-1.5 py-px text-[10.5px] text-white/50 hover:bg-white/[0.06] hover:text-white/75 disabled:hover:bg-transparent"
      >
        <span aria-hidden>{open ? "▾" : "▸"}</span>
        작업팀 {count}
        {!open && teamDecisions > 0 && (
          <span className="text-[#ffd84a]">· 결재 {teamDecisions}</span>
        )}
      </button>
      {open && (
        <ul
          data-team-list={boss.id}
          className="mt-px ml-[18px] space-y-px border-l border-white/[0.08] pl-1.5"
        >
          {row.teams.map((g) => (
            <li key={g.key}>
              <GroupItem
                g={g}
                on={g.key === selected}
                now={now}
                tag="작업팀"
                onSelect={onSelect}
              />
            </li>
          ))}
          {row.idleTeams.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                data-crew-lamp={c.id}
                data-status={c.status}
                onClick={() => onCrew(c.id)}
                title={`${c.name} · ${c.activity ?? ""}`}
                className="flex w-full min-w-0 items-center gap-1.5 rounded px-2 py-1 text-left text-[11px] text-white/55 hover:bg-white/[0.06]"
              >
                <CrewLamp status={c.status} />
                <RoleTag tag="작업팀" />
                <span className="shrink-0 truncate">{c.name}</span>
                <span className="min-w-0 flex-1 truncate text-white/50">
                  {c.activity ?? ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * 목차 맨 아래 "쌓인 결정" 줄(2026-12-10): 급하지 않은 할 일. 숫자는 노랑 결재 배지가 아니라 흐린 칸으로,
 * 머리의 "결재 n"에 더하지 않는다. 누르면 승무원별로 접힌 쌓인 결정이 열린다.
 */
function PileItem({
  pile,
  on,
  now,
  onSelect,
}: {
  pile: InboxGroup;
  on: boolean;
  now: number;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="mt-2 border-t border-white/[0.07] pt-1.5">
      <button
        type="button"
        data-inbox-group={pile.key}
        data-inbox-pile={pile.tasks.length}
        aria-pressed={on}
        onClick={() => onSelect(pile.key)}
        className={`relative block w-full rounded-md px-2 py-1.5 text-left transition ${
          on
            ? "bg-[#7fb8ff]/[0.13] shadow-[inset_2px_0_0_#7fb8ff]"
            : "hover:bg-white/[0.06]"
        }`}
      >
        <NameFirst
          className="text-[12px]"
          name={
            <>
              <span className="h-[7px] w-[7px] shrink-0 rounded-[2px] border border-white/40" />
              <span
                className={`truncate font-semibold ${on ? "text-white" : "text-white/70"}`}
              >
                쌓인 결정
              </span>
            </>
          }
        >
          <span
            title="급하지 않은 할 일. 결재 수·배지·경고등에 넣지 않아요"
            className="rounded-full bg-white/[0.12] px-1.5 text-[10.5px] leading-[15px] font-bold text-white/70 tabular-nums"
          >
            {pile.tasks.length}
          </span>
        </NameFirst>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 pl-[13px] text-[10.5px]">
          <span className="min-w-0 flex-1 truncate text-white/50">
            급하지 않아 세지 않아요 · {pile.sections?.length ?? 0}곳
          </span>
          <span
            className={`shrink-0 font-mono tabular-nums ${ageTone(pile.oldest, now)}`}
          >
            {ago(pile.oldest, now)}
          </span>
        </span>
      </button>
    </div>
  );
}

function InboxIndexView({
  groups,
  rows,
  crewById,
  reviews,
  pile,
  selected,
  crew,
  now,
  onSelect,
  onCrew,
}: {
  groups: InboxGroup[];
  /** 목차 줄: 작업팀을 소장 아래로 들인 것(inboxTeams.ts nestTeams) */
  rows: InboxRow[];
  crewById: ReadonlyMap<string, Crew>;
  /** 맨 위 코드 리뷰 칸(reviewLane) */
  reviews: ReviewLane;
  /** 목차 맨 아래 "쌓인 결정"(pileGroup). 없으면 숨긴다 */
  pile?: InboxGroup;
  selected: string | undefined;
  crew: Crew[];
  now: number;
  onSelect: (key: string) => void;
  onCrew: (id: string) => void;
}) {
  const busy = nestedCrewIds(rows, crewById);
  const teamCount = new Map(
    [...teamsByForeman(crewById)].map(([id, list]) => [id, list.length]),
  );
  const others = sortCrew(crew.filter((c) => !busy.has(c.id)));
  // 건수는 묶음(groups)으로 센다. 작업팀을 들여도 그대로다(docs/crew-views.md "건수")
  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  // "곳"은 결재가 있는 묶음만(답해 둔 것만 있는 승무원은 세지 않는다)
  const places = groups.filter((g) => g.tasks.length > 0).length;
  const answerTotal = groups.reduce((n, g) => n + g.answers, 0);
  return (
    <section
      aria-label="승무원 결재 목차"
      data-inbox-index
      className={`${styles.bay} flex h-full min-h-0 flex-col gap-1.5 overflow-hidden rounded-lg px-2 pt-2 pb-2`}
    >
      <ReviewLaneBox
        lane={reviews}
        selected={selected}
        crew={crew}
        now={now}
        onSelect={onSelect}
      />
      <div className="flex items-center gap-2 px-0.5 text-[9.5px] font-semibold tracking-[0.22em] text-white/50">
        <span>승무원</span>
        <span className="h-px flex-1 bg-white/[0.07]" />
        <span className="tracking-normal text-white/50">
          결재 {total} · {places}곳{answerTotal > 0 && ` · 답 ${answerTotal}`}
        </span>
      </div>
      <div
        data-scroll-inside
        className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:rgba(255,255,255,.15)_transparent] [scrollbar-width:thin]"
      >
        <ul className="space-y-[3px]">
          {rows.map((r) => (
            <li key={r.key}>
              {r.foreman ? (
                <ForemanRow
                  row={r}
                  selected={selected}
                  now={now}
                  onSelect={onSelect}
                  onCrew={onCrew}
                />
              ) : (
                r.group && (
                  <GroupItem
                    g={r.group}
                    on={r.group.key === selected}
                    now={now}
                    onSelect={onSelect}
                  />
                )
              )}
            </li>
          ))}
          {groups.length === 0 && (
            <li className="px-2 py-3 text-[12px] text-white/50">
              <EmptyLine />
            </li>
          )}
        </ul>
        {pile && (
          <PileItem
            pile={pile}
            on={pile.key === selected}
            now={now}
            onSelect={onSelect}
          />
        )}
        {others.length > 0 && (
          <>
            <div className="mt-2 mb-1 px-1 text-[10px] text-white/50">
              나머지 승무원 {others.length}
            </div>
            <div className="grid grid-cols-2 gap-x-1 gap-y-[2px]">
              {others.map((c) => {
                const teams = teamCount.get(c.id) ?? 0;
                return (
                  <button
                    key={c.id}
                    type="button"
                    data-crew-lamp={c.id}
                    data-status={c.status}
                    title={`${c.name} · ${c.activity ?? ""}${teams ? ` · 작업팀 ${teams}` : ""}`}
                    onClick={() => onCrew(c.id)}
                    className={`relative block min-w-0 rounded px-1.5 py-[3px] text-left transition hover:bg-white/[0.07] ${
                      c.status === "off" ? "text-white/35" : "text-white/65"
                    }`}
                  >
                    <NameFirst
                      className="text-[11px]"
                      name={
                        <>
                          <CrewLamp status={c.status} />
                          <span data-crew-name className="truncate">
                            {c.name}
                          </span>
                        </>
                      }
                    >
                      {teams > 0 && (
                        <span className="text-[10px] text-white/50">
                          팀 {teams}
                        </span>
                      )}
                      <MapBadge crew={c} compact />
                    </NameFirst>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

// 5초 폴링·30초 시계에 내용이 같으면 다시 그리지 않게(2026-11-03)
export const InboxIndex = memo(InboxIndexView);

/* ───────────── 가운데: 결재 서류 ───────────── */

function InboxSheetView({
  group,
  reply,
  now,
  onCrew,
}: {
  group: InboxGroup | undefined;
  /** 이 승무원의 마지막 답변(소식). 결재가 아니라 맨 아래에 접어 둔다. */
  reply?: Task;
  now: number;
  onCrew: (id: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // 처리 단추를 누른 서류의 자리. 그 서류가 빠지면 같은 자리(없으면 바로 앞) 서류로 포커스를 옮긴다.
  // 누른 단추가 서류와 함께 사라져 포커스가 body로 떨어지면 키보드로 이어 처리할 수 없었다(2026-11-03).
  const pending = useRef<{ group: string; index: number; id: string } | null>(
    null,
  );
  const remember = (e: React.SyntheticEvent) => {
    const t = e.target as HTMLElement;
    // 동작 단추를 눌렀거나 글 답을 보냈을 때
    if (e.type === "click" && !t.closest("[data-action]")) return;
    const item = t.closest<HTMLElement>("[data-inbox-item]");
    const ul = listRef.current;
    if (!item || !ul || !group) return;
    pending.current = {
      group: group.key,
      index: sheetPapers(ul).indexOf(item),
      id: item.dataset.inboxItem ?? "",
    };
  };
  const key = group?.key;
  const ids = group?.tasks.map((t) => t.id).join("|") ?? "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: 묶음과 서류 목록이 바뀔 때만 본다(ids가 그 목록)
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    const ul = listRef.current;
    if (key === p.group && ul) {
      const papers = sheetPapers(ul);
      if (papers.some((el) => el.dataset.inboxItem === p.id)) return; // 아직 남아 있다(보내는 중·실패)
      pending.current = null;
      // 그사이 다른 곳으로 옮겨 갔으면 건드리지 않는다
      if (!focusLost() && !ul.contains(document.activeElement)) return;
      focusPaper(papers[Math.min(p.index, papers.length - 1)]);
      return;
    }
    // 묶음을 다 처리해 다른 묶음으로 넘어갔으면 목차에서 새로 고른 묶음 단추로
    pending.current = null;
    if (key && focusLost()) indexButton(key)?.focus();
  }, [key, ids]);
  return (
    <div className="relative flex h-full min-w-0 flex-col rounded-xl bg-[#07090d] p-[3px] shadow-[0_0_0_1px_rgba(255,255,255,0.07),0_8px_22px_rgba(0,0,0,0.55)]">
      <div
        className={`relative flex h-full min-h-0 flex-col overflow-hidden rounded-[9px] ${styles.screen}`}
        data-inbox-sheet={group?.key ?? "none"}
      >
        {group ? (
          <>
            <SheetHeader group={group} now={now} onCrew={onCrew} />
            <ul
              key={group.key}
              ref={listRef}
              onClickCapture={remember}
              onSubmitCapture={remember}
              data-scroll-inside
              className={`min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pt-2 pb-3 [scrollbar-color:rgba(255,255,255,.15)_transparent] [scrollbar-width:thin] ${styles.swap}`}
            >
              {group.crew && group.answers > 0 && (
                <li className="list-none">
                  <SheetAnswers crewId={group.crew.id} now={now} />
                </li>
              )}
              <SheetPapers group={group} now={now} />
              {reply && <ReplyNote key={reply.id} task={reply} now={now} />}
            </ul>
            <p
              data-inbox-keys
              className="shrink-0 border-t border-white/[0.05] px-4 py-1 font-mono text-[10px] text-white/50"
            >
              J/K 서류 · [ ] 묶음 · 1–9 선택지 · S 1시간 뒤 · O 원래 곳 · G 창밖
              감상
            </p>
          </>
        ) : (
          <EmptySheet />
        )}
      </div>
    </div>
  );
}

export const InboxSheet = memo(InboxSheetView);

/** 결재함이 비었을 때 상태. 받은 때·오류는 이 작은 부품만 읽는다(결재함 전체가 5초마다 다시 그려지지 않게) */
function useEmptyState() {
  const { ready, error } = useBridgeStatus();
  return inboxEmpty(ready, !!error);
}

const EMPTY_LINE = {
  loading: "본부에서 받아 오는 중…",
  unreachable: "본부에 닿지 않아요. 아직 받은 자료가 없어요.",
  calm: "결재할 것이 없어요. 순항 중.",
} as const;

function EmptyLine() {
  const state = useEmptyState();
  return <span data-inbox-empty={state}>{EMPTY_LINE[state]}</span>;
}

function EmptySheet() {
  const state = useEmptyState();
  const lamp =
    state === "calm"
      ? "bg-[#5ee08a] shadow-[0_0_16px_#5ee08a]"
      : state === "unreachable"
        ? "bg-[#ff8a7a] shadow-[0_0_16px_#ff8a7a]"
        : `bg-white/40 ${styles.wait}`;
  return (
    <div
      data-inbox-empty={state}
      className="flex flex-1 flex-col items-center justify-center gap-2 text-center"
    >
      <span className={`h-3.5 w-3.5 rounded-full ${lamp}`} />
      <div className="text-[24px] font-semibold text-white">
        {state === "calm"
          ? "순항 중"
          : state === "unreachable"
            ? "본부에 닿지 않아요"
            : "받아 오는 중"}
      </div>
      <div className="text-[13px] text-white/45">
        {state === "calm"
          ? "결재할 것이 없어요. 승무원이 부르면 여기 쌓여요."
          : state === "unreachable"
            ? "아직 받은 자료가 없어요. 본부(비서 서버)가 켜지면 저절로 채워져요."
            : "본부에서 받아 오는 중…"}
      </div>
    </div>
  );
}

function SheetHeader({
  group,
  now,
  onCrew,
}: {
  group: InboxGroup;
  now: number;
  onCrew: (id: string) => void;
}) {
  const c = group.crew;
  const m = c?.map;
  const about = c
    ? [
        c.activity && `지금: ${c.activity}`,
        m &&
          `지도 ${Math.round(m.progress * 100)}%${m.forksForMe ? ` · 내가 정할 갈림길 ${m.forksForMe}` : ""}`,
        c.desk?.doing && `하는 일 ${c.desk.doing}`,
      ]
        .filter(Boolean)
        .join(" · ") || CONTEXT_LABEL[c.context]
    : group.key === PILE_KEY
      ? `본부가 급하지 않다고 한 일 ${group.sections?.length ?? 0}곳이에요. 숫자에 넣지 않아요. 승무원별로 펼쳐 보거나 추천대로 한꺼번에 답해요.`
      : "승무원 없이 온 일이에요(감시·알림·리뷰). 하나씩 보고 치우거나 원래 자리로 가요.";
  return (
    <header className="shrink-0 border-b border-white/[0.07] px-4 pt-2.5 pb-2">
      <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold tracking-[0.24em] text-[#7fb8ff]/70">
        <span>
          {group.key.startsWith(REVIEW_PREFIX)
            ? "결재함 · 코드 리뷰"
            : group.key === PILE_KEY
              ? "결재함 · 세지 않음"
              : "결재함"}
        </span>
        <span className="h-px flex-1 bg-[#7fb8ff]/15" />
        <span className="font-mono tracking-normal text-white/50 tabular-nums">
          {group.tasks.length
            ? `${group.tasks.length}건 · 가장 오래 ${elapsed(group.oldest, now)}`
            : `답해 둔 것 ${group.answers}`}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {c && <ContextTag context={c.context} />}
        <h2 className="truncate text-[19px] font-semibold text-white">
          {groupName(group)}
        </h2>
        {c && (
          <span className="ml-auto flex shrink-0 items-center gap-1 text-[11.5px]">
            <button
              type="button"
              onClick={() => onCrew(c.id)}
              className="rounded px-1.5 py-0.5 text-white/55 hover:bg-white/10 hover:text-white"
            >
              승무원 정보
            </button>
            <Link
              href={`/crew/${encodeURIComponent(c.id)}`}
              data-cabin-link={c.id}
              className="rounded px-1.5 py-0.5 text-white/55 hover:bg-white/10 hover:text-white"
            >
              선실로 →
            </Link>
          </span>
        )}
      </div>
      <p className="mt-0.5 truncate text-[12px] text-white/50" title={about}>
        {about}
      </p>
    </header>
  );
}

/**
 * 묶음의 서류들. 승무원 묶음은 꼭 볼 것만 펼치고 나머지는 접는다(inboxTriage.ts, 2026-12-09).
 * 승무원 없이 온 일과 리뷰 칸에서 연 한 장은 거르지 않는다(책상 기다림이 아니거나 이미 골라 연 것).
 */
function SheetPapers({ group, now }: { group: InboxGroup; now: number }) {
  const paper = (t: Task) => (
    <Paper
      key={t.id}
      task={t}
      now={now}
      showFrom={t.from !== groupName(group)}
      showContext={!group.crew}
    />
  );
  if (group.key === PILE_KEY)
    return (
      <PilePapers sections={group.sections ?? []} now={now} paper={paper} />
    );
  if (!group.crew || group.key.startsWith(REVIEW_PREFIX))
    return <>{group.tasks.map(paper)}</>;
  return (
    <TriagedPapers crewId={group.crew.id} tasks={group.tasks} paper={paper} />
  );
}

type BulkState =
  | { phase: "idle" }
  | { phase: "confirm"; plan: RecommendedPlan }
  | { phase: "sending"; total: number; done: number }
  | { phase: "done"; sent: number; failed: number; skipped: number };

function TriagedPapers({
  crewId,
  tasks,
  paper,
}: {
  crewId: string;
  tasks: Task[];
  paper: (t: Task) => ReactNode;
}) {
  // undefined면 아직 못 읽은 것이라 모두 펼친다(splitInbox)
  const desk = useCrewDesk(crewId).data?.desk;
  const { shown, folded } = useMemo(
    () => splitInbox(tasks, crewId, desk),
    [tasks, crewId, desk],
  );
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState<BulkState>({ phase: "idle" });
  return (
    <>
      {shown.map(paper)}
      {(folded.length > 0 || bulk.phase !== "idle") && (
        <FoldBar
          crewId={crewId}
          desk={desk}
          count={folded.length}
          label={`${shown.length === 0 ? "꼭 볼 것은 없어요 · " : ""}나머지 ${folded.length}건`}
          hint={
            <span
              className="text-[11px] text-white/50"
              title="세션을 멈추게 한 것, 바깥으로 나가는 일의 승인, 내가 알아야 답할 수 있는 질문, 지우거나 되돌리기 어려운 일만 펼쳐 둬요"
            >
              급하지 않아 접어 뒀어요
            </span>
          }
          bulkFrom={folded}
          open={open}
          onToggle={() => setOpen((v) => !v)}
          bulk={bulk}
          setBulk={setBulk}
        />
      )}
      {open && folded.map(paper)}
    </>
  );
}

/**
 * "쌓인 결정" 묶음의 서류(2026-12-10): 승무원별로 접어 두고, 펼치면 그 승무원의 쌓인 것을 모두 보인다.
 * 숫자(결재 n·배지·경고등)에는 넣지 않는다(inboxGroups.ts pileGroup).
 */
function PilePapers({
  sections,
  now,
  paper,
}: {
  sections: InboxGroup[];
  now: number;
  paper: (t: Task) => ReactNode;
}) {
  return (
    <>
      {sections.map((s) =>
        s.key === LOOSE_KEY ? (
          <PileSection
            key={s.key}
            section={s}
            now={now}
            paper={paper}
            desk={null}
          />
        ) : (
          <PileCrewSection key={s.key} section={s} now={now} paper={paper} />
        ),
      )}
    </>
  );
}

/** 승무원 책상을 읽어 "모두 추천대로"를 쓸 수 있게 한다 */
function PileCrewSection(props: {
  section: InboxGroup;
  now: number;
  paper: (t: Task) => ReactNode;
}) {
  // undefined면 아직 못 읽은 것: splitInbox가 모두 꼭 볼 것으로 두어 "모두 추천대로"가 비어 있다
  const desk = useCrewDesk(props.section.key).data?.desk;
  return <PileSection {...props} desk={desk} />;
}

/**
 * 쌓인 결정 안 승무원 한 칸. 처음엔 접혀 있다.
 * "모두 추천대로"는 12-09 거르기의 안전장치를 그대로 쓴다: splitInbox로 꼭 볼 것(세션 멈춤·바깥 일 승인·
 * 사용자만 아는 질문·삭제·되돌리기 어려움·책상 밖 일·책상에서 못 찾은 것)을 빼고, 남은 것에서
 * 추천 선택지가 있는 고르기(recommendedPlan)만 보낸다.
 */
function PileSection({
  section,
  desk,
  now,
  paper,
}: {
  section: InboxGroup;
  /** 승무원 책상. 승무원 없는 칸은 null(추천대로 보낼 것이 없다) */
  desk: Desk | null | undefined;
  now: number;
  paper: (t: Task) => ReactNode;
}) {
  const crewId = section.key === LOOSE_KEY ? "" : section.key;
  const bulkFrom = useMemo(
    () => (crewId ? bulkCandidates(section.tasks, crewId, desk) : []),
    [section.tasks, crewId, desk],
  );
  const [open, setOpen] = useState(false);
  const [bulk, setBulk] = useState<BulkState>({ phase: "idle" });
  return (
    <>
      <FoldBar
        crewId={crewId}
        desk={desk}
        count={section.tasks.length}
        pileKey={section.key}
        label={
          <>
            <span className="font-semibold text-white/80">
              {groupName(section)}
            </span>{" "}
            {section.tasks.length}건
          </>
        }
        hint={
          <span
            className={`font-mono text-[11px] tabular-nums ${ageTone(section.oldest, now)}`}
          >
            가장 오래 {elapsed(section.oldest, now)}
            {section.stale > 0 && ` · 묵음 ${section.stale}`}
          </span>
        }
        bulkFrom={bulkFrom}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        bulk={bulk}
        setBulk={setBulk}
      />
      {open && section.tasks.map(paper)}
    </>
  );
}

/** 접힌 묶음 머리: 펼치기 단추와 "모두 추천대로"(화면 안에서 한 번 더 확인하고 보낸다) */
function FoldBar({
  crewId,
  desk,
  count,
  label,
  hint,
  pileKey,
  bulkFrom,
  open,
  onToggle,
  bulk,
  setBulk,
}: {
  crewId: string;
  desk: Desk | null | undefined;
  /** 접어 둔 서류 수. 0이면 펼치기 단추를 숨긴다 */
  count: number;
  /** 펼치기 단추 글 */
  label: ReactNode;
  /** 접혀 있을 때 단추 옆에 붙는 말 */
  hint?: ReactNode;
  /** 쌓인 결정의 승무원 칸이면 그 열쇠(화면 확인용 표시) */
  pileKey?: string;
  /** "모두 추천대로"로 답할 수 있는 후보. 꼭 볼 것은 부르는 쪽이 이미 뺐다 */
  bulkFrom: Task[];
  open: boolean;
  onToggle: () => void;
  bulk: BulkState;
  setBulk: (s: BulkState) => void;
}) {
  const act = useAct();
  const mark = useSent((s) => s.mark);
  const toast = useToast((s) => s.show);
  const plan = useMemo(
    () => recommendedPlan(bulkFrom, crewId, desk),
    [bulkFrom, crewId, desk],
  );
  // 선실 카드에서 안을 고를 때와 같은 길: 할 일마다 answer를 보내고, 받으면 보낸 답을 남긴다(DeskPanel WaitCard)
  const send = async (p: RecommendedPlan) => {
    let sent = 0;
    let failed = 0;
    setBulk({ phase: "sending", total: p.sends.length, done: 0 });
    for (const s of p.sends) {
      const result = await act.task(s.task, "answer", s.answer);
      if (result.ok) {
        mark(s.task.id, s.answer);
        sent++;
      } else failed++;
      setBulk({ phase: "sending", total: p.sends.length, done: sent + failed });
    }
    setBulk({ phase: "done", sent, failed, skipped: p.skipped.length });
    // 다 보내 묶음이 비면 다른 묶음으로 넘어가 결과 줄이 사라진다. 그래도 몇 건 보냈는지 알게 한 줄 더 띄운다
    toast(
      `추천대로 ${sent}건 보냈어요${p.skipped.length ? ` · 추천이 없어 건너뜀 ${p.skipped.length}건` : ""}${failed ? ` · 못 보냄 ${failed}건` : ""}`,
      failed ? "error" : "ok",
    );
  };
  return (
    <li
      data-inbox-fold
      data-pile-section={pileKey}
      data-pile-open={pileKey ? String(open) : undefined}
      className="list-none"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-white/[0.07] bg-white/[0.02] px-2 py-1.5 text-[12px]">
        {count > 0 && (
          <button
            type="button"
            data-fold-toggle
            aria-expanded={open}
            onClick={onToggle}
            className="flex items-center gap-1 rounded px-1 text-white/65 hover:bg-white/[0.06] hover:text-white"
          >
            <span aria-hidden>{open ? "▾" : "▸"}</span>
            {label}
          </button>
        )}
        {count > 0 && !open && hint}
        {bulk.phase === "idle" && plan.sends.length > 0 && (
          <button
            type="button"
            data-bulk-recommended={plan.sends.length}
            onClick={() => setBulk({ phase: "confirm", plan })}
            className={`${KEY_SMALL} ml-auto`}
          >
            모두 추천대로 {plan.sends.length}건
          </button>
        )}
        {bulk.phase === "done" && (
          <span
            data-bulk-result
            className="ml-auto text-[11.5px] text-white/60"
          >
            추천대로 {bulk.sent}건 보냈어요
            {bulk.skipped > 0 && ` · 추천이 없어 건너뜀 ${bulk.skipped}건`}
            {bulk.failed > 0 && (
              <span className="text-[#ff8a7a]"> · 못 보냄 {bulk.failed}건</span>
            )}
            <button
              type="button"
              onClick={() => setBulk({ phase: "idle" })}
              className="ml-2 text-white/50 hover:text-white/75"
            >
              닫기
            </button>
          </span>
        )}
        {bulk.phase === "sending" && (
          <span className="ml-auto text-[11.5px] text-white/60">
            보내는 중 {bulk.done}/{bulk.total}
          </span>
        )}
      </div>
      {bulk.phase === "confirm" && (
        <div
          data-bulk-confirm
          className="mt-1.5 rounded-md border border-[#ffd84a]/30 bg-[#ffd84a]/[0.05] px-3 py-2 text-[12px] text-white/75"
        >
          <p className="font-semibold text-white">
            이 {bulk.plan.sends.length}건에 추천한 안으로 답을 보낼까요?
          </p>
          <ul className="mt-1 max-h-[140px] space-y-0.5 overflow-y-auto text-[11.5px] [scrollbar-width:thin]">
            {bulk.plan.sends.map((s) => (
              <li key={s.task.id} className="flex min-w-0 gap-1.5">
                <span className="min-w-0 flex-1 truncate text-white/55">
                  {s.task.title}
                </span>
                <span className="max-w-[45%] shrink-0 truncate text-white/85">
                  → {s.answer}
                </span>
              </li>
            ))}
          </ul>
          {bulk.plan.skipped.length > 0 && (
            <p className="mt-1 text-[11px] text-white/50">
              추천이 없는 {bulk.plan.skipped.length}건은 건너뛰어요.
            </p>
          )}
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="button"
              data-bulk-send
              onClick={() => void send(bulk.plan)}
              className={`${KEY_SMALL} ${styles.keyPrimary}`}
            >
              보내기
            </button>
            <button
              type="button"
              onClick={() => setBulk({ phase: "idle" })}
              className={KEY_SMALL}
            >
              그만두기
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** 그 승무원 책상의 답해 둔 것(책상을 따로 읽는다: 스냅숏에는 수만 온다) */
function SheetAnswers({ crewId, now }: { crewId: string; now: number }) {
  const desk = useCrewDesk(crewId).data?.desk;
  const answers = desk?.answers ?? [];
  if (!answers.length) return null;
  return (
    <FilePaneProvider crewId={crewId}>
      <AnswerList crewId={crewId} answers={answers} now={now} />
    </FilePaneProvider>
  );
}

/** 마지막 답변: 터미널에서 이미 읽었을 수 있어 한 줄로 접어 두고, 펼치면 서류처럼 답할 수 있다. */
export function ReplyNote({ task, now }: { task: Task; now: number }) {
  const [open, setOpen] = useState(false);
  if (open)
    return <Paper task={task} now={now} showFrom={false} showContext={false} />;
  return (
    <li data-inbox-reply={task.id}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-[11.5px] text-white/50 hover:bg-white/[0.05] hover:text-white/65"
      >
        <span className="shrink-0">마지막 답변 · {ago(task.since, now)}</span>
        <span className="min-w-0 flex-1 truncate">{task.title}</span>
        <span className="shrink-0 text-[#7fb8ff]/70">펼치기</span>
      </button>
    </li>
  );
}

/** 결재 서류 한 장: 무엇을·언제부터·전문·단추. 세부가 길면 접어 두고 펼친다. */
function PaperView({
  task,
  now,
  showFrom,
  showContext,
}: {
  task: Task;
  now: number;
  showFrom: boolean;
  /** 승무원 없이 온 묶음은 업무·개인이 섞여서 서류마다 꼬리표를 단다 */
  showContext: boolean;
}) {
  const [open, setOpen] = useState(false);
  const long =
    (task.detail?.length ?? 0) > 220 ||
    (task.detail?.split("\n").length ?? 0) > 4;
  const stale = now - task.since > STALE_MS;
  // 제목·세부에 적힌 이 맥의 파일 경로는 그 자리에서 보기·열기(2026-11-02 사용자 요청)
  const files = useMemo(
    () => findPaths(`${task.title}\n${task.detail ?? ""}`),
    [task.title, task.detail],
  );
  return (
    <li
      data-inbox-item={task.id}
      tabIndex={-1}
      className={`rounded-lg border px-3 pt-2 pb-2.5 ${
        stale
          ? "border-[#ff8a7a]/25 bg-[#ff8a7a]/[0.035]"
          : "border-white/[0.07] bg-white/[0.025]"
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-white/50">
        {showContext && <ContextTag context={task.context} />}
        <span className="font-semibold text-white/75">
          {KIND_LABEL[task.kind]}
        </span>
        {showFrom && <span className="truncate">· {task.from}</span>}
        <span className="truncate text-white/50">
          · {sourceLabel(task.source)}
        </span>
        {/* 원래 곳으로(코드 리뷰면 PR). 책상 코드 리뷰는 본부가 첫 확인 항목 주소를 url로 준다. O 키로도 연다 */}
        {task.url && (
          <a
            href={task.url}
            target="_blank"
            rel="noopener noreferrer"
            data-paper-url
            className="shrink-0 text-[#7fb8ff]/85 hover:text-[#7fb8ff] hover:underline"
          >
            {task.source.kind === "review" ? "PR 열기 ↗" : "원래 곳에서 열기 ↗"}
          </a>
        )}
        <span
          className={`ml-auto shrink-0 font-mono tabular-nums ${ageTone(task.since, now)}`}
        >
          {stale && "묵음 · "}
          {elapsed(task.since, now)} 기다림
        </span>
      </div>
      <h3 className="mt-1 text-[15px] leading-snug font-semibold whitespace-pre-line text-white">
        {task.title}
      </h3>
      {task.detail && (
        <>
          <p
            className={`mt-1 text-[12.5px] leading-relaxed whitespace-pre-line text-white/55 ${long && !open ? "line-clamp-4" : ""}`}
          >
            {task.detail}
          </p>
          {long && (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="mt-0.5 text-[11px] text-[#7fb8ff]/80 hover:text-[#7fb8ff]"
            >
              {open ? "접기" : "전부 보기"}
            </button>
          )}
        </>
      )}
      {files.length > 0 && (
        // html·md "보기"는 그 승무원 선실의 지도 자리로 간다(선실 안에서는 그 자리에 바로 띄운다, paneTarget.tsx)
        <FilePaneProvider crewId={task.crewId}>
          <div
            className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1"
            data-paper-files
          >
            {files.map((p) => (
              <FileButtons key={p} path={p} />
            ))}
          </div>
        </FilePaneProvider>
      )}
      <TaskActions
        task={task}
        className="mt-2 flex flex-wrap items-center gap-1.5"
        buttonClassName={KEY_SMALL}
        renderButton={(b) => (
          <button
            key={b.key}
            type="button"
            data-action={b.action}
            // 1~9 키가 누를 선택지(inboxFocus.ts runInboxKey)
            data-choice={b.choice !== undefined ? "" : undefined}
            onClick={b.onClick}
            className={`${KEY_SMALL} ${
              b.action === "answer" && b.choice
                ? styles.keyChoice
                : b.primary
                  ? styles.keyPrimary
                  : ""
            }`}
          >
            {b.label}
          </button>
        )}
      />
    </li>
  );
}

/** 서류 한 장. 묶음 안 다른 서류가 바뀌어도 이 서류는 다시 그리지 않는다 */
export const Paper = memo(PaperView);
