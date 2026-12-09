// 사용량 기록 읽기를 서버 밖 별도 node 프로세스에서 한다(src/server/usage.ts scanInChild가 띄운다).
// 수 GB를 읽거나 상태 파일을 JSON으로 읽으면 V8이 힙을 넓히고 끝나도 OS에 돌려주지 않는다.
// 이 프로세스가 끝나면 그 메모리가 돌아간다.
// 사용: node scripts/usage-scan.mjs <기록 폴더> <상태 파일>
// 상태 파일을 읽어 늘어난 부분만 읽고, 새로 읽은 것이 있으면 상태 파일에 쓰고,
// 마지막 줄에 화면에 쓸 요약(UsageSummary: 합계 칸·최근 요청·작업 폴더)을 JSON 한 줄로 찍는다.
// TS 원본(src/server/usage.ts)을 node의 타입 지우기로 바로 돌린다. 번들러를 거치지 않아 빌드본에서도 경로가 그대로다.
// node가 모르는 `@/` 경로와 확장자 없는 상대 경로만 여기서 .ts 파일로 풀어 준다.
import { statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));

/** 확장자가 없으면 .ts·.tsx·/index.ts 차례로 찾는다 */
function tsFile(path) {
  for (const p of [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`])
    if (statSync(p, { throwIfNoEntry: false })?.isFile()) return p;
  return undefined;
}

registerHooks({
  resolve(specifier, context, next) {
    let path;
    if (specifier.startsWith("@/")) path = tsFile(SRC + specifier.slice(2));
    else if (
      specifier.startsWith(".") &&
      context.parentURL?.startsWith("file:") &&
      !/\.[cm]?[jt]sx?$/.test(specifier)
    )
      path = tsFile(fileURLToPath(new URL(specifier, context.parentURL)));
    if (path) return next(pathToFileURL(path).href, context);
    return next(specifier, context);
  },
});

const [dir, cacheFile] = process.argv.slice(2);
if (!dir || !cacheFile) {
  console.error("사용: node scripts/usage-scan.mjs <기록 폴더> <상태 파일>");
  process.exit(2);
}
const { createUsageState, loadCache, saveCache, scanLogs, summaryOf } =
  await import(pathToFileURL(`${SRC}server/usage.ts`).href);
const s = createUsageState();
await loadCache(s, cacheFile);
await scanLogs(s, dir);
// 저장 실패는 숨기지 않고 0 아닌 코드로 끝내 서버가 알게 한다.
if (s.readBytes > 0) await saveCache(s, cacheFile);
process.stdout.write(`${JSON.stringify(summaryOf(s))}\n`);
