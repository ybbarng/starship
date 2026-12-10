import { describe, expect, it } from "vitest";
import type { Desk, Waiting } from "@/protocol/desk";
import type { Task } from "@/protocol/v1";
import {
  askReason,
  bulkCandidates,
  mustSee,
  recommendedPlan,
  splitInbox,
} from "./inboxTriage";

const CREW = "web-shop";
const NOW = Date.parse("2026-12-09T10:00:00+09:00");

/** 책상 기다림을 본부가 내보내는 모양의 할 일로(id desk:<crewId>:<waitId>, 고를 것은 deskChoices와 같게) */
function taskOf(w: Waiting, over: Partial<Task> = {}): Task {
  const choices =
    w.type === "decide"
      ? (w.options ?? []).map((o) => o.label)
      : w.type === "approve"
        ? ["승인", "보류"]
        : w.type === "check"
          ? ["확인함", "고칠 것 있음"]
          : undefined;
  return {
    id: `desk:${CREW}:${w.id}`,
    kind: "question",
    source: { kind: "session", service: "Claude Code" },
    context: "work",
    title: w.title,
    detail: w.detail,
    from: CREW,
    crewId: CREW,
    since: NOW,
    actions: ["focus", "answer", "snooze"],
    choices,
    ...over,
  };
}

function deskOf(waiting: Waiting[]): Desk {
  return {
    desk: "starship-desk/1",
    updatedAt: "2026-12-09T09:50:00+09:00",
    waiting,
    doing: [],
  };
}

const twoWays = (recommended?: "a" | "b"): Waiting["options"] => [
  {
    id: "a",
    label: "결제 칸 안에 바로 입력",
    recommended: recommended === "a",
  },
  {
    id: "b",
    label: "쿠폰함을 아래에서 열기",
    recommended: recommended === "b",
  },
];

const decide = (id: string, detail: string, over: Partial<Waiting> = {}) =>
  ({
    id,
    type: "decide",
    title: `${id} 고르기`,
    detail,
    options: twoWays("a"),
    ...over,
  }) satisfies Waiting;

describe("물을 까닭 줄 읽기", () => {
  it("detail 첫 줄의 물을 까닭 값을 돌려준다", () => {
    expect(askReason("물을 까닭: 바깥으로 나감\nmain에 push해요")).toBe(
      "바깥으로 나감",
    );
  });

  it("값 뒤에 덧붙인 괄호 말도 그대로 둔다", () => {
    expect(askReason("물을 까닭: 양쪽이 비슷함(지금 어느 쪽이든 돼요)")).toBe(
      "양쪽이 비슷함(지금 어느 쪽이든 돼요)",
    );
  });

  it("둘째 줄에 있는 물을 까닭은 읽지 않는다", () => {
    expect(askReason("쿠폰 자리를 정해요\n물을 까닭: 삭제")).toBeUndefined();
  });

  it("detail이 없으면 undefined", () => {
    expect(askReason(undefined)).toBeUndefined();
  });
});

describe("꼭 볼 까닭", () => {
  it("세션을 멈춘 기다림은 까닭 줄과 상관없이 꼭 본다", () => {
    const w = decide("a", "물을 까닭: 양쪽이 비슷함", { blocks: true });
    expect(mustSee(taskOf(w), w, true)).toBe("blocks");
  });

  it("바깥으로 나가는 고르기는 꼭 본다", () => {
    const w = decide("a", "물을 까닭: 바깥으로 나감(책상 밖 게시)");
    expect(mustSee(taskOf(w), w, true)).toBe("outbound");
  });

  it("사용자만 아는 정보를 묻는 고르기는 꼭 본다", () => {
    const w = decide("a", "물을 까닭: 사용자만 아는 정보");
    expect(mustSee(taskOf(w), w, true)).toBe("only-you");
  });

  it("양쪽이 비슷한 고르기는 접는다", () => {
    const w = decide("a", "물을 까닭: 양쪽이 비슷함");
    expect(mustSee(taskOf(w), w, true)).toBeNull();
  });

  it("삭제를 묻는 승인은 모두 추천대로에 섞이지 않게 꼭 본다", () => {
    const w: Waiting = {
      id: "drop",
      type: "approve",
      title: "옛 메모 지우기",
      detail: "물을 까닭: 삭제",
    };
    expect(mustSee(taskOf(w), w, true)).toBe("irreversible");
  });

  it("되돌리기 어려운 고르기는 꼭 본다", () => {
    const w = decide("a", "물을 까닭: 되돌리기 어려움(공개 저장소 기록)");
    expect(mustSee(taskOf(w), w, true)).toBe("irreversible");
  });

  it("까닭 줄이 없는 승인은 바깥 일 승인으로 보고 꼭 본다", () => {
    const w: Waiting = { id: "ship", type: "approve", title: "운영에 올리기" };
    expect(mustSee(taskOf(w), w, true)).toBe("outbound");
  });

  it("까닭 줄이 없는 글로 답하기는 사용자만 아는 질문으로 보고 꼭 본다", () => {
    const w: Waiting = { id: "fee", type: "answer", title: "무료 배송 기준" };
    expect(mustSee(taskOf(w), w, true)).toBe("only-you");
  });

  it("까닭 줄이 없는 확인은 접는다", () => {
    const w: Waiting = {
      id: "look",
      type: "check",
      title: "연출 보기",
      items: [{ label: "색종이", look: "2초 안에 끝나나" }],
    };
    expect(mustSee(taskOf(w), w, true)).toBeNull();
  });

  it("책상 밖에서 온 일은 접지 않는다", () => {
    const t = taskOf(decide("a", "물을 까닭: 양쪽이 비슷함"), {
      id: "gh-review-231",
    });
    expect(mustSee(t, undefined, true)).toBe("outside");
  });

  it("책상을 아직 못 읽었으면 펼친다", () => {
    const w = decide("a", "물을 까닭: 양쪽이 비슷함");
    expect(mustSee(taskOf(w), undefined, false)).toBe("unknown");
  });
});

describe("꼭 볼 것과 나머지로 나누기", () => {
  const ship: Waiting = { id: "ship", type: "approve", title: "운영에 올리기" };
  const order = decide("order", "물을 까닭: 사용자가 맡긴 판단");
  const color = decide("color", "물을 까닭: 양쪽이 비슷함");
  const tasks = [taskOf(order), taskOf(ship), taskOf(color)];

  it("본부 순서를 지키며 꼭 볼 것만 펼친다", () => {
    const { shown, folded } = splitInbox(
      tasks,
      CREW,
      deskOf([order, ship, color]),
    );
    expect(shown.map((t) => t.id)).toEqual(["desk:web-shop:ship"]);
    expect(folded.map((t) => t.id)).toEqual([
      "desk:web-shop:order",
      "desk:web-shop:color",
    ]);
  });

  it("책상을 읽기 전에는 하나도 접지 않는다", () => {
    const { shown, folded } = splitInbox(tasks, CREW, undefined);
    expect(shown.length).toBe(3);
    expect(folded.length).toBe(0);
  });
});

describe("모두 추천대로", () => {
  it("추천 선택지가 있는 고르기에는 그 선택지 이름으로 답한다", () => {
    const w = decide("entry", "물을 까닭: 양쪽이 비슷함", {
      options: twoWays("b"),
    });
    const plan = recommendedPlan([taskOf(w)], CREW, deskOf([w]));
    expect(plan.sends.map((s) => s.answer)).toEqual(["쿠폰함을 아래에서 열기"]);
    expect(plan.skipped).toEqual([]);
  });

  it("추천이 없는 고르기와 확인은 건너뛴다", () => {
    const plain = decide("plain", "물을 까닭: 양쪽이 비슷함", {
      options: twoWays(),
    });
    const look: Waiting = {
      id: "look",
      type: "check",
      title: "연출 보기",
      items: [{ label: "색종이", look: "2초 안에 끝나나" }],
    };
    const plan = recommendedPlan(
      [taskOf(plain), taskOf(look)],
      CREW,
      deskOf([plain, look]),
    );
    expect(plan.sends).toEqual([]);
    expect(plan.skipped.map((t) => t.id)).toEqual([
      "desk:web-shop:plain",
      "desk:web-shop:look",
    ]);
  });

  it("답할 수 없는 할 일은 추천이 있어도 건너뛴다", () => {
    const w = decide("entry", "물을 까닭: 양쪽이 비슷함");
    const t = taskOf(w, { actions: ["focus", "snooze"] });
    const plan = recommendedPlan([t], CREW, deskOf([w]));
    expect(plan.sends).toEqual([]);
    expect(plan.skipped.map((x) => x.id)).toEqual(["desk:web-shop:entry"]);
  });
});

describe("쌓인 결정에서 모두 추천대로(2026-12-10)", () => {
  // 본부는 blocks가 없는 책상 기다림을 모두 urgent: false로 보낸다. 그래도 위험한 것은 한꺼번에 답하지 않는다
  const piled = (w: Waiting) => taskOf(w, { urgent: false });
  const same = decide("same", "물을 까닭: 양쪽이 비슷함");
  const drop = decide("drop", "물을 까닭: 삭제\n옛 캐시 폴더를 지워요");
  const hard = decide("hard", "물을 까닭: 되돌리기 어려움\n표 구조를 바꿔요");
  const push = decide("push", "물을 까닭: 바깥으로 나감\nmain에 올려요");
  const mine = decide("mine", "물을 까닭: 사용자만 아는 정보");

  it("삭제·되돌리기 어려움·바깥 일·사용자만 아는 질문은 후보에서 빠지고 양쪽이 비슷한 고르기만 보낸다", () => {
    const all = [same, drop, hard, push, mine];
    const candidates = bulkCandidates(all.map(piled), CREW, deskOf(all));
    const plan = recommendedPlan(candidates, CREW, deskOf(all));
    expect(plan.sends.map((s) => [s.task.id, s.answer])).toEqual([
      ["desk:web-shop:same", "결제 칸 안에 바로 입력"],
    ]);
  });

  it("책상을 아직 못 읽었으면 후보가 없다", () => {
    expect(bulkCandidates([piled(same)], CREW, undefined)).toEqual([]);
  });

  it("책상 밖에서 온 쌓인 일(경보 등)은 후보가 아니다", () => {
    const alert = taskOf(same, {
      id: "ci-red",
      kind: "alert",
      source: { kind: "monitor", service: "ci" },
      urgent: false,
    });
    expect(bulkCandidates([alert], CREW, deskOf([same]))).toEqual([]);
  });
});
