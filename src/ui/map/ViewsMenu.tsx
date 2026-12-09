"use client";

// 선실 위쪽 줄 "대시보드" 단추와 목록(2026-12-03 사용자 요청). 세션이 책상 views에 적은 html을 골라 지도 자리(FilePane)에 띄운다.
// 새 서버 주소는 없다: 고르면 선실의 showFile(path)을 부르고, 파일은 /api/files 검사를 그대로 거친다(docs/desk.md "대시보드").
// 키보드: 단추에서 Enter·Space·아래 화살표로 열고, 목록에서 위·아래·Home·End로 옮기고, Enter로 열고, Esc로 닫는다.
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import type { DeskView } from "@/protocol/desk";
import { nextIndex, viewMenuItems } from "./viewMenu";

export function ViewsMenu({
  views,
  viewing,
  onPick,
  now,
  className = "",
}: {
  views: readonly DeskView[] | undefined;
  /** 지금 지도 자리에 띄운 파일 */
  viewing: string | null;
  onPick: (path: string) => void;
  now: number;
  className?: string;
}) {
  const items = viewMenuItems(views, now);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  /** 열 때 맡을 줄. null이면 맡기지 않는다(마우스로 열 때) */
  const [focusAt, setFocusAt] = useState<number | null>(null);

  useEffect(() => {
    if (open && focusAt !== null) rows.current[focusAt]?.focus();
  }, [open, focusAt]);

  // 바깥을 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (items.length === 0) return null;
  const staleCount = items.filter((i) => i.stale).length;

  const close = (refocus: boolean) => {
    setOpen(false);
    setFocusAt(null);
    if (refocus) button.current?.focus();
  };
  const pick = (path: string) => {
    close(true);
    onPick(path);
  };
  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setFocusAt(e.key === "ArrowDown" ? 0 : items.length - 1);
    } else if (e.key === "Escape" && open) {
      // 띄운 파일의 Esc(FilePane, window에서 듣는다)보다 먼저 받아 목록만 닫는다
      e.preventDefault();
      close(true);
    }
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key === "Tab") {
      close(false);
      return;
    }
    const at = rows.current.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const next = nextIndex(e.key, at < 0 ? 0 : at, items.length);
    if (next === null) return;
    e.preventDefault();
    setFocusAt(next);
    rows.current[next]?.focus();
  };

  return (
    <div ref={box} data-views-menu className={`relative shrink-0 ${className}`}>
      <button
        ref={button}
        type="button"
        data-views-button
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(e) => {
          if (open) close(false);
          else {
            setOpen(true);
            // 키보드(Enter·Space)로 누르면 detail이 0이다. 그때는 첫 줄로 옮기고, 마우스면 맡기지 않는다
            setFocusAt(e.detail === 0 ? 0 : null);
          }
        }}
        onKeyDown={onButtonKey}
        className="flex items-center gap-1.5 rounded bg-white/[0.08] px-2.5 py-1 text-[12.5px] text-white/85 hover:bg-white/[0.14] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#7ce0ff]"
      >
        대시보드
        <span className="rounded-full bg-white/[0.12] px-1.5 text-[11px] tabular-nums text-white/75">
          {items.length}
        </span>
        {staleCount > 0 && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-[#ffd84a]"
            title={`오래된 대시보드 ${staleCount}`}
          />
        )}
        <span aria-hidden className="text-[10px] text-white/50">
          ▾
        </span>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="대시보드"
          data-views-list
          tabIndex={-1}
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-md border border-white/[0.12] bg-hull-900 py-1 shadow-xl"
        >
          {items.map((v, i) => (
            <button
              key={v.id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-view-item={v.id}
              aria-current={viewing === v.path ? "true" : undefined}
              onClick={() => pick(v.path)}
              title={v.path}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] outline-none hover:bg-white/[0.07] focus:bg-white/[0.1] ${
                viewing === v.path ? "text-[#7ce0ff]" : "text-white/85"
              }`}
            >
              <span className="min-w-0 flex-1 truncate">{v.label}</span>
              {v.made && (
                <span className="shrink-0 text-[11px] text-white/50">
                  {v.made}
                </span>
              )}
              {v.stale && (
                <span
                  data-view-stale
                  className="shrink-0 rounded bg-[#ffcf5c]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#ffd84a]"
                  title="만든 지 6시간이 넘었어요"
                >
                  오래됨
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
