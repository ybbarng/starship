// 맥 성능의 출처. 데모 모드는 지어낸 숫자(src/demo/perf.ts), 서버 연결 모드는 비서 서버의 {base}/v1/perf만 쓴다.
// 스냅숏(src/server/source.ts)과 같은 길: STARSHIP_SERVER_URL 아래로 서버 간 요청, 시간 제한, 함께 쓰기.
// 화면을 열거나 새로 고쳐도 이 서버는 ps·top 같은 프로세스를 띄우지 않는다. 값은 비서가 이미 남긴 기록에서만 온다.
// 설명: docs/perf.md.
import { demoPerf } from "@/demo/perf";
import { type PerfView, parsePerf } from "@/protocol/perf";
import { sourceInfo } from "./source";
import { createShared, fetchUpstream } from "./upstream";

/**
 * 비서는 60초 동안 같은 답을 준다. 탭 여러 개나 새로 고침이 몰려도 비서에는 30초에 한 번만 묻는다.
 * 실패한 결과는 남기지 않는다(createShared).
 */
export const PERF_SHARE_MS = 30_000;
const shared = createShared(PERF_SHARE_MS);

export function perfUrl(base: string): string {
  return `${base}/v1/perf`;
}

/** GET /api/v1/perf 의 본문. 비서가 실패하거나 겉이 틀리면 던진다(라우트가 502로 바꾼다). */
export async function getPerf(now = Date.now()): Promise<PerfView> {
  const info = sourceInfo();
  if (info.mode === "demo") {
    const parsed = parsePerf(demoPerf(now));
    if (!parsed.ok) throw new Error(parsed.problems.join("; "));
    return {
      source: "demo",
      status: "ok",
      perf: parsed.perf,
      problems: parsed.problems,
    };
  }
  const url = perfUrl(info.base);
  return shared.get(url, async (): Promise<PerfView> => {
    const res = await fetchUpstream(url);
    if (res.status === 404)
      return { source: "remote", status: "none", problems: [] };
    if (!res.ok) throw new Error(`비서 서버가 ${res.status}로 답했어요`);
    const parsed = parsePerf(await res.json().catch(() => null));
    if (!parsed.ok)
      throw new Error(
        `비서 서버의 맥 성능 형식이 달라요 · ${parsed.problems.join("; ")}`,
      );
    return {
      source: "remote",
      status: "ok",
      perf: parsed.perf,
      problems: parsed.problems,
    };
  });
}
