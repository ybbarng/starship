import { PerfPage } from "@/ui/perf/PerfPage";

/** ?view=<경로>: 띄워 둔 성능 리포트. 새로 고쳐도 같은 리포트가 남는다(docs/perf.md) */
export default async function Perf({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { view } = await searchParams;
  return <PerfPage initialView={typeof view === "string" ? view : undefined} />;
}
