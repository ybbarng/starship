// 맥 성능. 데모 모드는 지어낸 숫자, 서버 연결 모드는 비서 서버의 {base}/v1/perf를 중계한다(섞지 않는다).
// 비서가 끝점을 모르면(404) status: "none", 실패하면 502와 이유. 설명: docs/perf.md.
import { getPerf } from "@/server/perf";
import { READ_TIMEOUT_MS } from "@/server/upstream";

export const dynamic = "force-dynamic";

function reason(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError")
    return `비서 서버가 ${READ_TIMEOUT_MS / 1000}초 안에 답하지 않았어요`;
  if (error instanceof Error) return error.message;
  return String(error);
}

export async function GET() {
  try {
    return Response.json(await getPerf(), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return Response.json({ error: reason(error) }, { status: 502 });
  }
}
