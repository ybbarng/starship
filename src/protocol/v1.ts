// Starship 프로토콜 v1. 화면(이 앱)과 데이터를 주는 서버 사이의 약속이다.
// 서버는 GET {base}/v1/snapshot 으로 Snapshot을, POST {base}/v1/actions 로 ActionRequest를 받는다.
// 승무원 지도는 GET {base}/v1/crew/{id}/map, 책상은 GET {base}/v1/crew/{id}/desk 로 준다.
// 자세한 설명은 docs/protocol.md.
import { z } from "zod";
import { lenientArray, WebUrl } from "./common";
import { Desk } from "./desk";
import { ProjectMap } from "./map";

export const PROTOCOL = "starship/1" as const;

/** 업무인지 개인인지. 화면은 두 가지를 색과 글로 나눠 보여 준다. */
export const Context = z.enum(["work", "personal"]);
export type Context = z.infer<typeof Context>;

/** 시각은 모두 Unix 밀리초. 소수점이 와도 받아서 반올림한다. */
const Millis = z.number().nonnegative().transform(Math.round);

/**
 * 할 일이 어디서 왔나.
 * - session: AI 코딩 세션(세션이 나를 기다린다)
 * - chat: 채팅(DM·멘션)
 * - issue: 이슈 트래커(카드 담당·댓글·멘션)
 * - review: 코드 리뷰 요청
 * - doc: 문서 댓글·멘션
 * - reminder: 날짜가 정해진 할 일
 * - monitor: 정기 작업·점검 경보
 */
export const SourceKind = z.enum([
  "session",
  "chat",
  "issue",
  "review",
  "doc",
  "reminder",
  "monitor",
]);
export type SourceKind = z.infer<typeof SourceKind>;

export const Source = z.object({
  kind: SourceKind,
  /** 서비스 이름. 화면에 그대로 적는다(예: "Slack", "GitHub"). */
  service: z.string().min(1).optional(),
});
export type Source = z.infer<typeof Source>;

/**
 * 무엇을 바라나.
 * - question: 질문에 답해 달라
 * - permission: 허락해 달라
 * - input: 다음 지시를 기다린다
 * - reply: 세션이 일을 마쳤다, 결과를 봐 달라
 * - mention: 사람이 불렀다
 * - review: 봐 달라(코드·문서)
 * - todo: 할 일
 * - alert: 경보
 */
export const TaskKind = z.enum([
  "question",
  "permission",
  "input",
  "reply",
  "mention",
  "review",
  "todo",
  "alert",
]);
export type TaskKind = z.infer<typeof TaskKind>;

/**
 * 할 일에 할 수 있는 동작.
 * - focus: 그 일이 있는 곳으로 간다(세션 창, 원래 서비스)
 * - answer: 그 자리에서 답한다(choices 중 하나 또는 글)
 * - snooze: 미룬다(until까지)
 * - dismiss: 치운다
 * - handoff: 비서에게 넘긴다
 */
export const TaskAction = z.enum([
  "focus",
  "answer",
  "snooze",
  "dismiss",
  "handoff",
]);
export type TaskAction = z.infer<typeof TaskAction>;

export const Task = z.object({
  id: z.string().min(1),
  kind: TaskKind,
  source: Source,
  context: Context,
  /** 첫 줄. 화면에서 가장 크게 보이는 글이다. */
  title: z.string(),
  /** 나머지 글. 모달에서 펼쳐 보인다. */
  detail: z.string().optional(),
  /** 누가 기다리나(사람 이름, 세션 이름). */
  from: z.string().min(1),
  /** 어느 승무원(프로젝트)의 일인가. 없으면 "새 일". */
  crewId: z.string().min(1).optional(),
  /** 언제부터 기다렸나. */
  since: Millis,
  /** 할 수 있는 동작. 화면은 여기 있는 버튼만 보인다. */
  actions: z.array(TaskAction),
  /** answer로 고를 수 있는 선택지. */
  choices: z.array(z.string().min(1)).optional(),
  /** 원래 서비스에서 여는 주소. */
  url: WebUrl.optional(),
  /**
   * 급한 일인가(2026-12-10). 화면의 숫자(결재 n·배지·경고등)는 급한 것만 센다.
   * false면 결재함 "쌓인 결정"에 접어 둔다. 없으면(옛 본부) 급한 것으로 본다. 뜻은 docs/protocol.md.
   */
  urgent: z.boolean().optional(),
});
export type Task = z.infer<typeof Task>;

/** 교신: 사람이 나에게 보낸 메시지 한 통. 할 일과 이어질 수 있다. */
export const Hail = z.object({
  id: z.string().min(1),
  from: z.object({
    name: z.string().min(1),
    /** 보낸 사람의 역할이나 자리(예: "디자이너", "#web-team"). */
    where: z.string().optional(),
  }),
  source: Source,
  context: Context,
  /** 메시지 한 줄. */
  line: z.string(),
  since: Millis,
  /** 이 교신으로 생긴 할 일. 있으면 할 일 동작으로 답한다. */
  taskId: z.string().min(1).optional(),
  crewId: z.string().min(1).optional(),
  url: WebUrl.optional(),
});
export type Hail = z.infer<typeof Hail>;

/**
 * 승무원 상태.
 * - working: 일하는 중
 * - needs-you: 나를 기다린다
 * - idle: 쉬는 중(세션은 있음)
 * - off: 세션 없음
 */
export const CrewStatus = z.enum(["working", "needs-you", "idle", "off"]);
export type CrewStatus = z.infer<typeof CrewStatus>;

export const CrewAction = z.enum(["focus", "brief"]);
export type CrewAction = z.infer<typeof CrewAction>;

/** 승무원 = 프로젝트 하나(와 그 AI 세션). */
export const Crew = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  context: Context,
  status: CrewStatus,
  /** 지금 하는 일 한 줄. */
  activity: z.string().optional(),
  /** 마지막으로 상태가 바뀐 때. */
  since: Millis.optional(),
  /** 창(터미널)이 열려 있나. 열린 승무원은 크게, 나머지는 작게. */
  onDeck: z.boolean(),
  /**
   * 이 승무원이 작업팀이면 그 현장 소장의 승무원 id. 작업팀에만 붙는다(2026-11-06, docs/protocol.md).
   * 화면은 작업팀을 소장 아래로 접고, 소장 지도에 작업팀 그림을 세운다.
   */
  foreman: z.string().min(1).optional(),
  brief: z
    .object({
      summary: z.string(),
      today: z.array(z.string()),
      next: z.array(z.string()),
      risks: z.array(z.string()),
      at: Millis,
    })
    .optional(),
  actions: z.array(CrewAction),
  /** 지도(map.json) 요약. 지도가 없으면 생략. 갑판에서 승무원 옆에 작게 보인다. */
  map: z
    .object({
      /** 진행률 0..1 */
      progress: z.number().min(0).max(1),
      /** 버림을 뺀 구역 수 */
      regions: z.number().int().nonnegative(),
      /** 그 가운데 처음 계획에 없다가 생긴 구역 수 */
      found: z.number().int().nonnegative(),
      /** 내가 정할 열린 갈림길 수 */
      forksForMe: z.number().int().nonnegative(),
      /** 지도가 일보다 오래 뒤처졌나 */
      stale: z.boolean(),
    })
    .optional(),
  /** 책상(starship-desk/1) 요약. 책상이 없으면 생략. 갑판에서 기다림 수가 보인다. */
  desk: z
    .object({
      /** 나를 기다리는 것 수 */
      waiting: z.number().int().nonnegative(),
      /** 지금 하는 일 수 */
      doing: z.number().int().nonnegative(),
      /** 답해 둔 것(아직 안 읽은 답) 수. 없으면 0 */
      answers: z.number().int().nonnegative().optional(),
    })
    .optional(),
});
export type Crew = z.infer<typeof Crew>;

/**
 * GET {base}/v1/crew/{id}/map 응답. 지도 형식은 ./map.ts(starship-map/1).
 * map이 null이면 지도가 아직 없다. problems는 형식 검사에 걸린 것이고,
 * 그때 서버는 마지막으로 맞았던 지도를 map에 그대로 준다(없으면 null).
 */
export const CrewMapResponse = z.object({
  map: ProjectMap.nullable(),
  problems: z.array(z.string()).optional(),
  stale: z.boolean().optional(),
  /** map.json을 마지막으로 고친 때. */
  mapAt: Millis.optional(),
});
export type CrewMapResponse = z.infer<typeof CrewMapResponse>;

/**
 * GET {base}/v1/crew/{id}/map/history 응답: 지도가 지나온 모습, 오래된 것부터(40장 안).
 * 서버가 주는 map은 검사 전이라 unknown이고, Starship이 장마다 검사해 걸린 장은 뺀다(docs/protocol.md).
 */
export const CrewMapHistoryResponse = z.object({
  frames: z.array(z.object({ at: Millis, map: ProjectMap })),
});
export type CrewMapHistoryResponse = z.infer<typeof CrewMapHistoryResponse>;
export type MapFrame = CrewMapHistoryResponse["frames"][number];

/**
 * GET {base}/v1/crew/{id}/desk 응답. 책상 형식은 ./desk.ts(starship-desk/1).
 * 모양은 지도 응답과 같다: desk가 null이면 책상이 아직 없고, problems는 형식 검사에 걸린 것이다.
 * 기다림 하나하나는 Task로도 나온다(id는 desk:<crewId>:<waitId>). 답은 그 Task의 answer 동작으로 보낸다.
 */
export const CrewDeskResponse = z.object({
  desk: Desk.nullable(),
  problems: z.array(z.string()).optional(),
  /** 책상 파일을 마지막으로 고친 때. */
  deskAt: Millis.optional(),
});
export type CrewDeskResponse = z.infer<typeof CrewDeskResponse>;

export const GaugeStatus = z.enum(["ok", "warn", "error", "off"]);
export type GaugeStatus = z.infer<typeof GaugeStatus>;

/** 계기판 등 하나: 정기 작업, 서비스 상태, 숫자. */
export const Gauge = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  status: GaugeStatus,
  /** 등 옆에 적을 짧은 값(예: "3/4", "2시간 전"). */
  value: z.string().optional(),
  detail: z.string().optional(),
  at: Millis.optional(),
});
export type Gauge = z.infer<typeof Gauge>;

/**
 * 관제 링크: 우주선(이 컴퓨터) → 중계 위성(Wi-Fi) → 지상국(공유기) → 지구(인터넷) → 항법 신호(DNS)로
 * 이어지는 통신 사슬 하나하나의 상태. 측정은 서버가 하고 화면은 그리기만 한다.
 */
export const LinkHop = z.object({
  /** wifi · gateway · internet · dns. 모르는 칸은 이름 그대로 그린다. */
  id: z.string().min(1),
  status: GaugeStatus,
  /** 칸 옆에 적을 값. wifi는 SSID, gateway·internet은 지연("2ms"). */
  value: z.string().optional(),
  /** 주의·끊김일 때 왜 그런지 사람 말 한 줄(예: "공유기까지 보낸 핑의 33%가 돌아오지 않음") */
  why: z.string().optional(),
});
export type LinkHop = z.infer<typeof LinkHop>;

export const Link = z.object({
  /** 마지막 측정 때 */
  at: Millis,
  /** 어디서 재고 있나(home · office · other, 또는 서버가 붙인 이름) */
  place: z.string().optional(),
  /** 한마디로: ok 정상 · warn 불안 · down 끊김 · off 측정이 멈춤 */
  verdict: z.enum(["ok", "warn", "down", "off"]),
  /** 원인 한 줄(사람 말) */
  cause: z.string().optional(),
  hops: z.array(LinkHop),
  drops: z.object({
    /** 오늘 끊긴 횟수 */
    today: z.number().int().nonnegative(),
    /** 마지막으로 끊겼던 때 */
    lastAt: Millis.optional(),
    /** 마지막 끊김이 이어진 초 */
    lastSecs: z.number().nonnegative().optional(),
  }),
  /** 비밀 통로(VPN·터널) 상태. vpn이 있으면 화면은 vpn을 쓴다 */
  tunnel: GaugeStatus.optional(),
  /**
   * 회사 VPN. 인터넷은 되는데 VPN만 안 되는 경우를 따로 보이려고 둔다.
   * error: 꺼짐·키 만료·회사 망 오프라인·라우터 모두 꺼짐, warn: 건강 경고·키 3일 안 만료·라우터 일부 꺼짐.
   */
  vpn: z
    .object({
      status: GaugeStatus,
      /** warn·error일 때 사람 말 한 줄 */
      cause: z.string().optional(),
      /** 기기 키가 만료되기까지 남은 날 */
      keyDays: z.number().optional(),
      /** 회사 망으로 이어 주는 라우터 */
      routers: z
        .object({
          online: z.number().int().nonnegative(),
          total: z.number().int().nonnegative(),
        })
        .optional(),
    })
    .optional()
    .catch(undefined),
});
export type Link = z.infer<typeof Link>;

/**
 * GET {base}/v1/snapshot 응답.
 * 바깥(protocol·generatedAt)만 엄격하다. tasks·hails·crew·gauges는 항목마다 따로 검사해
 * 틀린 항목만 빼고, 왜 뺐는지는 problems에 모은다(본부가 모르는 enum 값을 하나 보내도 화면 전체가 죽지 않게).
 */
export const Snapshot = z
  .object({
    protocol: z.literal(PROTOCOL),
    generatedAt: Millis,
    /** 할 일. 서버가 급한 순으로 정렬해 준다. 첫째가 "지금 할 일". */
    tasks: lenientArray(Task, "tasks"),
    hails: lenientArray(Hail, "hails"),
    crew: lenientArray(Crew, "crew"),
    gauges: lenientArray(Gauge, "gauges"),
    /** 관제 링크(회선 상태). 형식이 틀리면 스냅샷 전체를 버리지 않고 이것만 뺀다. */
    link: Link.optional().catch(undefined),
    /** 화면 구석에 적을 안내(예: "데모 데이터"). */
    notice: z.string().optional(),
    /** 형식 검사에 걸려 뺀 항목(사람이 읽을 한 줄씩). 본부가 보내도 되고 Starship이 더해 넣는다. 없으면 생략. */
    problems: z.array(z.string()).optional(),
  })
  .transform(({ tasks, hails, crew, gauges, problems, ...rest }) => {
    const all = [
      ...(problems ?? []),
      ...tasks.problems,
      ...hails.problems,
      ...crew.problems,
      ...gauges.problems,
    ];
    return {
      ...rest,
      tasks: tasks.items,
      hails: hails.items,
      crew: crew.items,
      gauges: gauges.items,
      ...(all.length ? { problems: all } : {}),
    };
  });
export type Snapshot = z.infer<typeof Snapshot>;

/** 동작 요청의 id·crewId·region 길이 상한. */
const ReqId = z.string().min(1).max(200);
/** 동작 요청의 답 글 길이 상한. 세션 창에 그대로 넘기는 글이라 넉넉히 두되 끝없이 받지는 않는다. */
const ReqAnswer = z.string().max(4000);

export const ActionRequest = z.discriminatedUnion("target", [
  /** 할 일에 동작 하나(답하기·미루기 등). */
  z.object({
    target: z.literal("task"),
    id: ReqId,
    action: TaskAction,
    /** answer일 때 고른 선택지나 쓴 글. */
    answer: ReqAnswer.optional(),
    /** snooze일 때 다시 보일 시각. */
    until: Millis.optional(),
  }),
  /** 승무원에 동작 하나(창으로 가기·브리핑 다시 만들기). */
  z.object({
    target: z.literal("crew"),
    id: ReqId,
    action: CrewAction,
  }),
  /** 책상의 답해 둔 것을 읽음으로: 서버가 그 책상에서 뺀다(docs/desk.md "답해 둔 것"). */
  z.object({
    target: z.literal("answer"),
    crewId: ReqId,
    id: ReqId,
    action: z.literal("read"),
  }),
  /**
   * 지도 갈림길에 선실에서 바로 답하기(docs/map.md "갈림길에 답하기"). 서버가 그 세션에 넘기고,
   * map.json은 세션이 고친다(화면이 파일을 직접 쓰지 않는다).
   */
  z.object({
    target: z.literal("sign"),
    /** 승무원(프로젝트) id */
    crewId: ReqId,
    /** 표지가 놓인 구역 id */
    region: ReqId,
    /** 갈림길 표지 id */
    id: ReqId,
    action: z.literal("answer"),
    /** 고른 선택지나 쓴 글 */
    answer: ReqAnswer.min(1),
  }),
]);
export type ActionRequest = z.infer<typeof ActionRequest>;

export const ActionResult = z.object({
  ok: z.boolean(),
  /** 화면에 잠깐 띄울 한 줄. */
  note: z.string().optional(),
  /**
   * 브라우저에서 열 주소(focus가 원래 서비스로 가야 할 때). http(s)만.
   * 동작은 이미 끝났으니 주소가 틀리면 결과 전체를 버리지 않고 주소만 뺀다.
   */
  openUrl: WebUrl.optional().catch(undefined),
});
export type ActionResult = z.infer<typeof ActionResult>;
