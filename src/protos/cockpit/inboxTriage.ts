// 결재함 거르기(2026-12-09 사용자 결정): 한 승무원의 결재 가운데 꼭 볼 것만 펼치고 나머지는 접는다.
// 결재 대부분이 세션 책상의 기다림이라 하나씩 보기 버거웠다. 건수(decisionCount)는 그대로 두고 화면만 거른다.
// 2026-12-10부터 본부가 urgent를 보내면 급하지 않은 것은 "쌓인 결정"으로 따로 가서, 승무원 묶음에는 접을 것이 거의 남지 않는다.
// 그때 "모두 추천대로"는 쌓인 결정의 승무원 칸에서 같은 후보(bulkCandidates)로 쓴다. urgent가 없는 옛 본부면 여기 거르기가 그대로 일한다.
// 화면은 Inbox.tsx(SheetPapers), 설계는 docs/cockpit-inbox.md "꼭 볼 것과 나머지".
import { type Desk, deskTaskId, type Waiting } from "@/protocol/desk";
import type { Task } from "@/protocol/v1";

/**
 * 꼭 볼 까닭.
 * - blocks: 세션이 이것 때문에 멈췄다(waiting.blocks)
 * - outbound: 바깥으로 나가는 일의 승인(approve, 또는 "물을 까닭: 바깥으로 나감")
 * - only-you: 사용자만 아는 정보를 묻는다("물을 까닭: 사용자만 아는 정보", 또는 글로 답하는 answer)
 * - irreversible: 삭제하거나 되돌리기 어려운 일("물을 까닭: 삭제|되돌리기 어려움"). "모두 추천대로"에 섞이지 않게 펼친다
 * - outside: 책상 밖에서 온 일(사람의 부름·경보·GitHub 리뷰 요청). 세션이 거른 카드가 아니라서 접지 않는다
 * - unknown: 책상을 아직 못 읽었거나 책상에서 그 기다림을 못 찾았다. 놓치지 않게 펼친다
 */
export type MustSee =
  | "blocks"
  | "outbound"
  | "only-you"
  | "irreversible"
  | "outside"
  | "unknown";

/**
 * 기다림 detail 첫 줄의 "물을 까닭: …" 값. 없으면 undefined.
 * 책상 규칙(desk 안내)상 decide는 이 줄을 쓴다. 값 뒤에 괄호로 덧붙인 말도 그대로 돌려준다.
 */
export function askReason(detail: string | undefined): string | undefined {
  const first = (detail ?? "").split("\n", 1)[0] ?? "";
  const m = /^\s*물을\s*까닭\s*[:：]\s*(.*)$/.exec(first);
  return m ? (m[1] ?? "").trim() : undefined;
}

/**
 * 할 일 하나를 꼭 볼지. 꼭 볼 까닭이 있으면 그 까닭, 접어 둘 것이면 null.
 * wait는 그 할 일의 책상 기다림(desk:<crewId>:<waitId>). deskRead가 false면 책상을 아직 못 읽은 것이다.
 */
export function mustSee(
  task: Task,
  wait: Waiting | undefined,
  deskRead: boolean,
): MustSee | null {
  if (!task.id.startsWith("desk:")) return "outside";
  if (!deskRead || !wait) return "unknown";
  if (wait.blocks) return "blocks";
  const reason = askReason(wait.detail);
  if (reason !== undefined) {
    if (reason.startsWith("바깥으로 나감")) return "outbound";
    if (reason.startsWith("사용자만 아는")) return "only-you";
    if (reason.startsWith("삭제") || reason.startsWith("되돌리기 어려움"))
      return "irreversible";
    return null;
  }
  // 까닭 줄이 없는 것: 승인은 바깥 일 승인(책상 형식의 approve), 글로 답하기는 세션이 추천을 낼 수 없는 질문
  if (wait.type === "approve") return "outbound";
  if (wait.type === "answer") return "only-you";
  return null;
}

/** 승무원 책상의 기다림을 Task id로 찾는 표 */
function waitsById(crewId: string, desk: Desk | null): Map<string, Waiting> {
  return new Map(
    (desk?.waiting ?? []).map((w) => [deskTaskId(crewId, w.id), w]),
  );
}

export type InboxSplit = {
  /** 기본으로 펼칠 것. 본부가 준 순서 그대로 */
  shown: Task[];
  /** 접어 둘 것. 본부가 준 순서 그대로 */
  folded: Task[];
};

/**
 * 한 승무원의 결재를 꼭 볼 것과 나머지로 나눈다.
 * desk가 undefined면 책상을 아직 못 읽은 것이라 모두 펼친다(읽으면 다시 나눈다).
 */
export function splitInbox(
  tasks: readonly Task[],
  crewId: string,
  desk: Desk | null | undefined,
): InboxSplit {
  const waits = waitsById(crewId, desk ?? null);
  const shown: Task[] = [];
  const folded: Task[] = [];
  for (const t of tasks) {
    if (mustSee(t, waits.get(t.id), desk !== undefined) === null)
      folded.push(t);
    else shown.push(t);
  }
  return { shown, folded };
}

/**
 * "모두 추천대로"에 넣을 수 있는 후보: 꼭 볼 것을 뺀 나머지(splitInbox의 folded).
 * 승무원 묶음의 접힌 줄과 쌓인 결정의 승무원 칸(2026-12-10)이 같은 안전장치를 쓰게 한 곳에 둔다.
 * 삭제·되돌리기 어려움·바깥 일 승인·사용자만 아는 질문·세션 멈춤·책상 밖 일·책상에서 못 찾은 것은 들지 않는다.
 */
export function bulkCandidates(
  tasks: readonly Task[],
  crewId: string,
  desk: Desk | null | undefined,
): Task[] {
  return splitInbox(tasks, crewId, desk).folded;
}

export type RecommendedPlan = {
  /** 추천대로 보낼 답. answer는 선실 카드가 그 안을 고를 때 보내는 글(선택지 label)과 같다 */
  sends: { task: Task; answer: string }[];
  /** 추천이 없거나 답할 수 없어 건너뛸 것 */
  skipped: Task[];
};

/**
 * "모두 추천대로": 접힌 것 가운데 추천 선택지가 있는 고르기에 그 선택지로 답한다.
 * 추천은 책상 decide의 options[].recommended뿐이다(확인·승인·글로 답하기에는 추천이 없다).
 * 할 일에 answer 동작이 없거나, 고를 것(choices)에 그 선택지가 없으면 건너뛴다.
 */
export function recommendedPlan(
  tasks: readonly Task[],
  crewId: string,
  desk: Desk | null | undefined,
): RecommendedPlan {
  const waits = waitsById(crewId, desk ?? null);
  const sends: RecommendedPlan["sends"] = [];
  const skipped: Task[] = [];
  for (const t of tasks) {
    const w = waits.get(t.id);
    const pick =
      w?.type === "decide"
        ? w.options?.find((o) => o.recommended)?.label
        : undefined;
    const ok =
      pick !== undefined &&
      t.actions.includes("answer") &&
      (t.choices === undefined || t.choices.includes(pick));
    if (ok) sends.push({ task: t, answer: pick });
    else skipped.push(t);
  }
  return { sends, skipped };
}
