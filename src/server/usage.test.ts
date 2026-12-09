import type { ChildProcess } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UsageBucket } from "@/usage/model";
import {
  type ChildScan,
  createServerUsage,
  createUsageState,
  loadCache,
  projectPaths,
  refreshUsage,
  saveCache,
  scanInChild,
  scanLogs,
  summaryOf,
  type UsageState,
} from "./usage";

const PROJECT = "-home-me-personal-projects-starship";

/** 실제 기록과 같은 모양의 assistant 줄 */
function line(
  id: string,
  output: number,
  more: { sidechain?: boolean; cwd?: string; text?: string; at?: string } = {},
) {
  // 실제 기록과 같은 차례: message(model·id·content·usage) 다음에 맨 위 type·timestamp·cwd·sessionId
  return `${JSON.stringify({
    parentUuid: "p",
    isSidechain: more.sidechain ?? false,
    message: {
      model: "claude-opus-5-5",
      id,
      type: "message",
      role: "assistant",
      content: [{ type: "text", text: more.text ?? "고쳤어요" }],
      usage: {
        input_tokens: 3,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 1000,
        output_tokens: output,
      },
    },
    type: "assistant",
    timestamp: more.at ?? new Date().toISOString(),
    cwd: more.cwd ?? "/home/me/personal/projects/starship",
    sessionId: "sess-1",
  })}\n`;
}

const userLine = `${JSON.stringify({ type: "user", sessionId: "sess-1", message: { content: "usage 보여줘" } })}\n`;

/** 모든 칸을 더한 값(읽기 상태의 Map이든 서버 요약의 배열이든) */
function sum(s: Pick<UsageState, "buckets"> | { buckets: UsageBucket[] }) {
  let requests = 0;
  let output = 0;
  for (const b of s.buckets.values()) {
    requests += b.requests;
    output += b.output;
  }
  return { requests, output };
}

describe("기록 훑기", () => {
  let root: string;
  let projects: string;
  let log: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "starship-usage-"));
    projects = join(root, "projects");
    await mkdir(join(projects, PROJECT, "sess-1", "subagents"), {
      recursive: true,
    });
    log = join(projects, PROJECT, "sess-1.jsonl");
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("같은 요청의 여러 줄은 마지막 줄 하나로 센다", async () => {
    await writeFile(
      log,
      userLine + line("m1", 10) + line("m1", 40) + line("m2", 5),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 2, output: 45 });
  });

  it("요청의 다음 줄이 다음 훑기에 와도 바꿔 끼운다", async () => {
    await writeFile(log, line("m1", 10));
    const s = createUsageState();
    await scanLogs(s, projects);
    await appendFile(log, line("m1", 40));
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 1, output: 40 });
  });

  it("반쯤 쓰인 줄은 남겨 두었다가 다 쓰이면 읽는다", async () => {
    const whole = line("m3", 77);
    await writeFile(log, line("m1", 1) + whole.slice(0, 30));
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 1, output: 1 });
    await appendFile(log, whole.slice(30));
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 2, output: 78 });
  });

  it("1MB 조각을 넘는 긴 줄도 읽는다", async () => {
    const big = line("m4", 4, { text: "x".repeat(1_500_000) });
    await writeFile(log, line("m1", 1) + big + line("m5", 5));
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 3, output: 10 });
  });

  it("기록 파일을 다른 폴더로 손으로 복사해도 두 번 세지 않는다", async () => {
    await writeFile(log, line("m1", 10) + line("m2", 20));
    const other = join(projects, "-home-me-renamed");
    await mkdir(other, { recursive: true });
    // 폴더 이사: 기록(m1, m2)을 새 폴더로 복사하고 거기서 이어 열어 새 요청(m3)을 잇는다. 사이에 요청이 많아 recent에서 빠졌어도 같다.
    await writeFile(
      join(other, "sess-2.jsonl"),
      line("m1", 10) + line("m2", 20) + line("m3", 30),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    s.recent.clear();
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 3, output: 60 });
  });

  it('"usage":{ 표지가 1MB 조각 경계에 걸쳐도 읽는다', async () => {
    const probe = line("m6", 6, { text: "" });
    // 표지가 1MB 경계보다 3바이트 앞에서 시작하게 본문 길이를 맞춘다.
    const n = 1024 * 1024 - 3 - probe.indexOf('"usage":{');
    await writeFile(
      log,
      line("m6", 6, { text: "x".repeat(n) }) + line("m7", 7),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 2, output: 13 });
  });

  it("두 번째 훑기는 늘어난 부분만 읽는다", async () => {
    await writeFile(log, line("m1", 1));
    const s = createUsageState();
    await scanLogs(s, projects);
    const first = s.readBytes;
    await scanLogs(s, projects);
    expect(s.readBytes).toBe(0);
    const more = line("m2", 2);
    await appendFile(log, more);
    await scanLogs(s, projects);
    expect(s.readBytes).toBe(Buffer.byteLength(more));
    expect(first).toBeGreaterThan(0);
  });

  it("서브에이전트 기록은 같은 프로젝트·부모 세션으로 묶고, 작업 폴더는 본 세션 것만 센다", async () => {
    await writeFile(log, line("m1", 1));
    await writeFile(
      join(projects, PROJECT, "sess-1", "subagents", "agent-a.jsonl"),
      line("s1", 9, {
        sidechain: true,
        cwd: "/home/me/personal/projects/starship/.claude/worktrees/agent-a",
      }),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    const buckets = [...s.buckets.values()];
    expect(buckets).toHaveLength(1);
    expect(buckets[0]).toMatchObject({
      project: PROJECT,
      session: "sess-1",
      requests: 2,
      output: 10,
    });
    expect([...(s.cwds.get(PROJECT)?.keys() ?? [])]).toEqual([
      "/home/me/personal/projects/starship",
    ]);
  });

  it("폴더 이름을 바꾸면 옛 이름의 줄이 더 많아도 가장 최근 작업 폴더로 본다", async () => {
    const old = "/home/me/personal/projects/mighty/mighty";
    const now = "/home/me/personal/projects/game/game";
    const day = new Date(Date.now() - 86_400_000).toISOString();
    await writeFile(
      log,
      line("o1", 1, { cwd: old, at: day }) +
        line("o2", 1, { cwd: old, at: day }) +
        line("o3", 1, { cwd: old, at: day }) +
        line("n1", 1, { cwd: now }),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(projectPaths(s.cwds)[PROJECT]).toBe(now);
  });

  it("본 세션이 작업 트리 안에서 일한 줄은 그 저장소 폴더로 센다", async () => {
    const repo = "/home/me/personal/projects/game/game";
    await writeFile(
      log,
      line("m1", 1, {
        cwd: repo,
        at: new Date(Date.now() - 60_000).toISOString(),
      }) + line("m2", 1, { cwd: `${repo}/.claude/worktrees/hq` }),
    );
    const s = createUsageState();
    await scanLogs(s, projects);
    expect(projectPaths(s.cwds)[PROJECT]).toBe(repo);
  });

  it("남긴 상태를 다시 읽으면 처음부터 읽지 않고, 이어서 온 줄도 바꿔 끼운다", async () => {
    await writeFile(log, line("m1", 1));
    const cache = join(root, "state", "usage-cache.json");
    await scanLogs(createUsageState(), projects, cache);
    const t = createUsageState();
    await loadCache(t, cache);
    expect(sum(t)).toEqual({ requests: 1, output: 1 });
    await appendFile(log, line("m1", 3));
    await scanLogs(t, projects, cache);
    expect(sum(t)).toEqual({ requests: 1, output: 3 });
  });

  it("파일이 짧아지면(다시 쓰였으면) 그 파일만 처음부터 읽는다", async () => {
    await writeFile(log, line("m1", 1) + line("m2", 2));
    const s = createUsageState();
    await scanLogs(s, projects);
    await writeFile(log, line("m9", 9));
    await scanLogs(s, projects);
    expect(sum(s)).toEqual({ requests: 3, output: 12 });
  });
});

/** 자식 프로세스 흉내: 같은 코드로 읽어 상태 파일을 쓴다(scripts/usage-scan.mjs가 하는 일) */
const childLikeScript: ChildScan = async (dir, cacheFile) => {
  const c = createUsageState();
  await loadCache(c, cacheFile);
  await scanLogs(c, dir);
  if (c.readBytes > 0) await saveCache(c, cacheFile);
  return summaryOf(c);
};

describe("기록 읽기를 자식 프로세스에 맡기기", () => {
  let root: string;
  let projects: string;
  let log: string;
  let cache: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "starship-usage-child-"));
    projects = join(root, "projects");
    await mkdir(join(projects, PROJECT), { recursive: true });
    log = join(projects, PROJECT, "sess-1.jsonl");
    cache = join(root, "state", "usage-cache.json");
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("서버는 자식이 준 요약만 쥐고 기록을 직접 읽지 않는다", async () => {
    await writeFile(log, line("m1", 10));
    const s = createServerUsage();
    await refreshUsage(s, projects, cache, async (dir, file) => {
      const got = await childLikeScript(dir, file);
      // 자식이 끝난 뒤 늘어난 줄은 서버가 읽지 않았다면 합계에 없어야 한다.
      await appendFile(log, line("m2", 20));
      return got;
    });
    expect(sum(s)).toEqual({ requests: 1, output: 10 });
    expect(s.files).toBe(1);
    expect(s.readBytes).toBe(Buffer.byteLength(line("m1", 10)));
    expect(s.paths[PROJECT]).toBe("/home/me/personal/projects/starship");
  });

  it("갱신마다 자식이 상태 파일에서 이어 늘어난 부분만 읽는다", async () => {
    await writeFile(log, line("m1", 10));
    const runChild = vi.fn(childLikeScript);
    const s = createServerUsage();
    await refreshUsage(s, projects, cache, runChild);
    const more = line("m2", 20);
    await appendFile(log, more);
    await refreshUsage(s, projects, cache, runChild);
    expect(runChild).toHaveBeenCalledTimes(2);
    expect(sum(s)).toEqual({ requests: 2, output: 30 });
    expect(s.readBytes).toBe(Buffer.byteLength(more));
  });

  it("자식이 실패하면 서버 안에서 읽어 같은 합계를 내고 상태 파일도 남긴다", async () => {
    await writeFile(log, line("m1", 10) + line("m2", 20));
    const s = createServerUsage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await refreshUsage(s, projects, cache, async () => {
      throw new Error("자식 프로세스가 코드 1로 끝났어요");
    });
    warn.mockRestore();
    expect(sum(s)).toEqual({ requests: 2, output: 30 });
    const t = createUsageState();
    expect(await loadCache(t, cache)).toBe(true);
    expect(sum(t)).toEqual({ requests: 2, output: 30 });
  });

  it("자식이 실패해도 서버는 앞서 자식이 남긴 상태 파일에서 이어 읽는다", async () => {
    await writeFile(log, line("m1", 10));
    const s = createServerUsage();
    await refreshUsage(s, projects, cache, childLikeScript);
    const more = line("m2", 20);
    await appendFile(log, more);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await refreshUsage(s, projects, cache, async () => {
      throw new Error("자식 프로세스가 600초 안에 끝나지 않아 멈췄어요");
    });
    warn.mockRestore();
    expect(sum(s)).toEqual({ requests: 2, output: 30 });
    expect(s.readBytes).toBe(Buffer.byteLength(more));
  });

  it("실제 자식 스크립트가 TS 원본으로 기록을 읽어 상태 파일을 쓰고 요약을 돌려준다", async () => {
    await writeFile(log, line("m1", 10) + line("m2", 5));
    const got = await scanInChild(projects, cache);
    expect(got.readBytes).toBe(
      Buffer.byteLength(line("m1", 10) + line("m2", 5)),
    );
    expect(got.files).toBe(1);
    expect(sum(got)).toEqual({ requests: 2, output: 15 });
    const t = createUsageState();
    expect(await loadCache(t, cache)).toBe(true);
    expect(sum(t)).toEqual({ requests: 2, output: 15 });
  });
});

/** 띄운 척하는 자식 프로세스: 출력과 끝남을 시험이 정한다 */
function fakeChild() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(() => true),
  });
  const start = () => child as unknown as ChildProcess;
  return { child, start };
}

describe("자식 프로세스 다루기", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("마지막 줄의 요약을 돌려준다", async () => {
    const { child, start } = fakeChild();
    const got = scanInChild("/logs", "/state/usage-cache.json", { start });
    const summary = {
      readBytes: 4096,
      files: 3,
      buckets: [],
      recent: [],
      cwds: [[PROJECT, [["/home/me/personal/projects/starship", 1]]]],
    };
    // 큰 요약은 여러 조각으로 온다.
    const text = JSON.stringify(summary);
    child.stdout.write(`읽는 중\n${text.slice(0, 20)}`);
    child.stdout.end(`${text.slice(20)}\n`);
    await once(child.stdout, "end");
    child.emit("close", 0, null);
    await expect(got).resolves.toEqual(summary);
  });

  it("0이 아닌 코드로 끝나면 stderr 끝을 담아 거절한다", async () => {
    const { child, start } = fakeChild();
    const got = scanInChild("/logs", "/state/usage-cache.json", { start });
    child.stderr.end("ENOSPC: no space left on device\n");
    await once(child.stderr, "end");
    child.emit("close", 1, null);
    await expect(got).rejects.toThrow(
      "자식 프로세스가 코드 1로 끝났어요: ENOSPC: no space left on device",
    );
  });

  it("출력 형식이 다르면 거절한다", async () => {
    const { child, start } = fakeChild();
    const got = scanInChild("/logs", "/state/usage-cache.json", { start });
    child.stdout.end('{"readBytes":4096}\n');
    await once(child.stdout, "end");
    child.emit("close", 0, null);
    await expect(got).rejects.toThrow("자식 프로세스 출력 형식이 달라요");
  });

  it("시간 안에 끝나지 않으면 SIGKILL로 죽이고 거절한다", async () => {
    vi.useFakeTimers();
    const { child, start } = fakeChild();
    const got = scanInChild("/logs", "/state/usage-cache.json", {
      start,
      timeoutMs: 3000,
    });
    const rejected = expect(got).rejects.toThrow(
      "자식 프로세스가 3초 안에 끝나지 않아 멈췄어요",
    );
    vi.advanceTimersByTime(2999);
    expect(child.kill).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(child.kill).toHaveBeenCalledWith("SIGKILL");
    await rejected;
  });

  it("자식을 띄우지 못하면(error) 그 오류로 거절한다", async () => {
    const { child, start } = fakeChild();
    const got = scanInChild("/logs", "/state/usage-cache.json", { start });
    child.emit("error", new Error("spawn node ENOENT"));
    await expect(got).rejects.toThrow("spawn node ENOENT");
  });
});
