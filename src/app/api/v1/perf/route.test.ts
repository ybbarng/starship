import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPerfResponse } from "@/protocol/perf";
import { GET } from "./route";

const AT = 1_796_871_151_007;

/** 비서 서버가 보내는 모양(프로그램 이름은 흔한 것으로 지어냄) */
const HQ_BODY = {
  protocol: "starship/1",
  at: AT,
  now: {
    at: AT - 30_000,
    stale: false,
    cpuTotal: 312,
    cores: 10,
    apps: [{ n: "node", cpu: 120 }, { n: "" }],
    top: [],
  },
  reports: [
    { id: "r1", label: "맥 성능 기록", path: "~/reports/system-report.html" },
  ],
};

let hq: (url: string) => Response;
const seen: string[] = [];
let n = 0;

async function read() {
  const res = await GET();
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  seen.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    seen.push(url);
    return hq(url);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GET /api/v1/perf — 데모 모드", () => {
  beforeEach(() => vi.stubEnv("STARSHIP_SERVER_URL", ""));

  it("지어낸 숫자를 주고 비서에 묻지 않는다", async () => {
    const { status, body } = await read();
    expect(status).toBe(200);
    const view = readPerfResponse(body);
    expect(view.source).toBe("demo");
    expect(view.perf?.now?.cores).toBe(10);
    expect(view.perf?.reports.map((r) => r.id)).toEqual([
      "test-runs",
      "pr-board",
    ]);
    expect(seen).toEqual([]);
  });
});

describe("GET /api/v1/perf — 서버 연결 모드", () => {
  // 30초 함께 쓰기(createShared)가 앞 시험 결과를 돌려주지 않게 주소를 바꾼다
  beforeEach(() => {
    n += 1;
    vi.stubEnv("STARSHIP_SERVER_URL", `http://127.0.2.${n}:7787/starship`);
  });

  it("스냅숏과 같은 주소 아래 /v1/perf를 묻고, 틀린 프로그램만 빼서 준다", async () => {
    hq = () => Response.json(HQ_BODY);
    const { status, body } = await read();
    expect(status).toBe(200);
    expect(seen).toEqual([`http://127.0.2.${n}:7787/starship/v1/perf`]);
    const view = readPerfResponse(body);
    expect(view.source).toBe("remote");
    expect(view.perf?.now?.apps).toEqual([{ n: "node", cpu: 120 }]);
    expect(view.problems).toHaveLength(1);
    expect(view.problems[0]).toMatch(/^now\.apps\[1\]/);
  });

  it("30초 안에 다시 물으면 비서에 한 번만 묻는다", async () => {
    hq = () => Response.json(HQ_BODY);
    await read();
    await read();
    expect(seen).toHaveLength(1);
  });

  it("비서가 끝점을 모르면(404) perf 없이 status none", async () => {
    hq = () => new Response("not found", { status: 404 });
    const { status, body } = await read();
    expect(status).toBe(200);
    expect(body).toEqual({ source: "remote", status: "none", problems: [] });
  });

  it("비서가 실패하면 502와 이유", async () => {
    hq = () => new Response("boom", { status: 500 });
    const { status, body } = await read();
    expect(status).toBe(502);
    expect(body.error).toBe("비서 서버가 500로 답했어요");
  });

  it("시간을 넘기면 502와 시간 초과 이유", async () => {
    hq = () => {
      throw new DOMException("시간 초과", "TimeoutError");
    };
    const { status, body } = await read();
    expect(status).toBe(502);
    expect(body.error).toBe("비서 서버가 4초 안에 답하지 않았어요");
  });

  it("겉 모양이 틀리면 502", async () => {
    hq = () => Response.json({ reports: "없음" });
    const { status, body } = await read();
    expect(status).toBe(502);
    expect(body.error).toMatch(/^비서 서버의 맥 성능 형식이 달라요/);
  });
});
