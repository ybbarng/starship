# 맥 성능 (`/perf`)

이 맥이 지금 무거운지, 무엇이 무겁게 하는지, 요즘 늘 그런지를 한 화면에서 본다. 거기서 비서가 만든 성능 리포트를 하나씩 연다(2026-12-10 사용자 요청).

- 입구: 조종석 오른쪽 아래 "보안 구역" 단추 밑의 "맥 성능" 단추.
- 화면을 열 때 묻는 것과 답하는 자리:
  1. 지금 맥이 무거운가 → 맨 위 한 줄(괜찮음·조금 바쁨·무거움과 까닭).
  2. 무엇이 무겁게 하나 → CPU 게이지, 메모리 압축·스왑 막대, 디스크 여유, 지난 1분 송수신, 많이 쓰는 프로그램·프로세스 막대.
  3. 요즘 늘 그런가 → 24시간·7일을 나란한 막대로 견주는 요약.
- 코드: 형식 [`src/protocol/perf.ts`](../src/protocol/perf.ts), 표시 계산 [`src/perf/view.ts`](../src/perf/view.ts), 서버 [`src/server/perf.ts`](../src/server/perf.ts)·[`src/app/api/v1/perf/route.ts`](../src/app/api/v1/perf/route.ts), 화면 [`src/ui/perf/PerfPage.tsx`](../src/ui/perf/PerfPage.tsx), 데모 [`src/demo/perf.ts`](../src/demo/perf.ts). 시험은 각 파일 옆 `*.test.ts`.

## 데이터

값은 비서 서버가 1분마다 남기는 기록에서만 온다. Starship은 받아 옮기고 다시 검사할 뿐이다.

| 무엇 | 어디서 |
|---|---|
| 본부 끝점 | `GET {STARSHIP_SERVER_URL}/v1/perf`. 스냅숏과 같은 길(서버 간 요청, 4초 제한, `src/server/upstream.ts`)로 부른다 |
| Starship 끝점 | `GET /api/v1/perf` → `{ source: "demo"|"remote", status: "ok"|"none", perf?, problems }` |
| 데모 | `STARSHIP_SERVER_URL`이 없을 때만 지어낸 숫자와 `public/demo-files`의 예시 html 두 장. 서버 모드와 섞지 않는다 |

본부 응답 모양(`starship/1`):

```jsonc
{
  "protocol": "starship/1",
  "at": 1796871151007,            // 응답 시각(Unix 밀리초)
  "now": {                        // 선택. 지난 1분 기록 하나
    "at": 1796871121000, "stale": false,
    "load1": 7.9, "cpuTotal": 442.2, "cores": 12,   // CPU는 코어 하나가 100
    "apps": [{ "n": "node", "cpu": 197.8 }],        // 많이 쓴 순, 0은 뺌
    "top": [{ "n": "node", "cpu": 197.8 }],         // 프로세스 5개
    "mem": { "freeMb": 443, "compressedMb": 7082, "swapMb": 4507 },
    "diskFreeGb": 53,
    "net": { "rxBytes": 641979, "txBytes": 1208785 } // 지난 1분
  },
  "last24h": { "hours": 25, "cpuAvg": 320.7, "cpuMax": 1112.8, "loadMax": 52.5,
               "compMaxGb": 12.3, "swapMaxGb": 6.4, "diskMinGb": 6, "linkBadMin": 1, "drops": 0 },
  "last7d":  { "...": "같은 칸" },
  "reports": [{ "id": "system-report", "label": "맥 성능 기록", "path": "~/…/system-report.html", "generatedAt": "2026-12-10T02:40:15Z" }]
}
```

## 꼭 지킬 규칙과 보장 방법

| 규칙 | 보장 |
|---|---|
| 화면이 프로세스를 띄우지 않는다 | 예전에 대시보드가 프로세스를 몰아 띄워 맥 네트워크가 멈춘 일이 있었다. `/api/v1/perf`는 본부에 HTTP로 묻기만 한다. ps·top·nettop·git을 부르는 코드가 없다 |
| 1분보다 자주 부르지 않는다 | 비서가 60초 동안 같은 답을 준다. 화면 훅 `usePerf`는 60초마다 묻고(`refetchInterval`), 탭이 안 보이면 멈추고(`refetchIntervalInBackground: false`), 창으로 돌아와도 1분 안이면 다시 묻지 않는다(`staleTime`). 서버는 30초 동안 결과를 함께 써서(`createShared`) 탭 여러 개·새로 고침이 몰려도 본부에는 한 번만 묻는다 |
| "실시간"이 늦을 수 있다고 적는다 | 화면 머리에 "1분마다 새로 읽어요 · 실시간 값도 최대 1분 늦어요", 맨 위 줄 끝에 "n분 전 기록" |
| 멈춘 값을 괜찮다고 하지 않는다 | `now.stale`이 참이면(1분 기록이 3분보다 오래됨) 맨 위 줄이 "멈춘 값이에요"가 되고 숫자로 판단하지 않는다. 지금 값 칸은 흐리게, 기록 시각에 "멈춘 값" 표시. 본부가 `stale`을 빠뜨리면 `at`과 응답 시각 차이가 3분을 넘는지로 Starship이 판단한다 |
| 빠지거나 틀린 칸이 화면을 깨지 않는다 | 겉(`at`이 숫자, `reports`가 배열)만 엄격하다. 틀리면 502와 까닭. `now`가 틀리면 `now`만, 요약 하나가 틀리면 그 요약만, 프로그램·리포트는 틀린 항목만 빼고 까닭을 `problems`에 적는다(화면 아래 "형식이 틀려 뺀 것"). `now` 안의 칸은 `at` 말고 모두 선택이고, 없는 칸은 "값이 없어요"로 둔다. 같은 이름 프로그램·같은 id 리포트는 앞의 것만 남긴다. 초 단위 시각은 밀리초로 바꾼다 |
| 리포트도 파일 검사를 그대로 거친다 | 리포트 모양은 책상 대시보드(`DeskView`)와 같아 같은 스키마로 읽고(html·htm 경로만), 누르면 선실 대시보드와 같은 `FilePane`(가둔 iframe, `/api/files`의 허용 폴더·숨김·CSP 검사)으로 이 화면 자리에 띄운다([files.md](files.md) "지도 자리에 띄우기"). 띄운 리포트는 `?view=`에 적어 새로 고쳐도 남는다(`src/ui/files/viewParam.ts`를 선실과 함께 쓴다). 허용 폴더(`STARSHIP_FILE_ROOTS`) 밖 리포트는 열리지 않고 까닭이 iframe에 보인다 |

## 상태 기준

색과 글자(괜찮음·주의·무거움)를 함께 쓴다. 기준은 `src/perf/view.ts` 맨 위 상수다.

| 무엇 | 주의 | 무거움 |
|---|---|---|
| CPU 코어 대비(`cpuTotal ÷ cores`, 312% / 10코어 = 31%) | 60%부터 | 85%부터 |
| 스왑 | 2GB부터 | 8GB부터 |
| 디스크 여유 | 30GB 밑 | 10GB 밑 |

메모리 압축·load·송수신은 판단하지 않고 크기만 보인다. 압축 막대는 하루 최대 대비, 스왑 막대는 하루 최대(최소 8GB) 대비다. 24시간·7일 요약의 CPU는 코어 수를 알면 코어 대비 %로 적고 막대 끝을 100%로 둔다. 모르면 합(%)을 그대로 적는다.

## 요구사항이 바뀌면

- 기준을 바꾸기: `view.ts`의 상수와 `view.test.ts`의 경계 시험을 함께 고친다.
- 본부가 칸을 더하면: `PerfNowShape`·`PerfSummary`에 선택 칸으로 더하고 `summaryRows`의 정의 목록에 한 줄 더한다. 모르는 칸은 지금도 버린다.
- 더 자주 보고 싶으면: 비서가 60초마다 값을 새로 만드니 화면 간격만 줄여도 같은 값이다. 비서 쪽 간격부터 바꾼다.
