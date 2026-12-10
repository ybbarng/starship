// 지도 자리(FilePane)에 띄운 파일을 주소의 ?view=에 적는다. 선실과 맥 성능 화면이 함께 쓴다(docs/files.md "지도 자리에 띄우기").

/** 주소의 ?view=를 지금 띄운 파일과 맞춘다. 새로 고쳐도 같은 파일이 남고, 닫으면 지운다 */
export function syncViewParam(path: string | null) {
  try {
    const url = new URL(window.location.href);
    if (path) url.searchParams.set("view", path);
    else url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
  } catch {
    // 주소를 못 바꿔도 화면은 바뀐다
  }
}
