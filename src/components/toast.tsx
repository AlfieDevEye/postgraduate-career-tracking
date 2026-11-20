"use client";

import { useEffect, useRef } from "react";

type ToastTone = "success" | "error" | "warning" | "info";

const toneStyles: Record<ToastTone, { border: string; text: string; role: "status" | "alert" }> = {
  success: { border: "border-emerald-300", text: "text-emerald-900", role: "status" },
  error: { border: "border-red-300", text: "text-red-800", role: "alert" },
  warning: { border: "border-amber-300", text: "text-amber-950", role: "status" },
  info: { border: "border-blue-300", text: "text-blue-900", role: "status" },
};

export function Toast({
  message,
  onClose,
  duration = 5000,
  tone = "success",
}: {
  message: string;
  onClose: () => void;
  duration?: number;
  tone?: ToastTone;
}) {
  const closeRef = useRef(onClose);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deadlineRef = useRef(0);
  const remainingRef = useRef(duration);
  const pausedRef = useRef(false);

  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!message) return;
    remainingRef.current = duration;
    pausedRef.current = false;

    const startTimer = () => {
      deadlineRef.current = Date.now() + remainingRef.current;
      timerRef.current = setTimeout(() => closeRef.current(), remainingRef.current);
    };
    startTimer();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
  }, [message, duration]);

  function pauseTimer() {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
      remainingRef.current = Math.max(0, deadlineRef.current - Date.now());
    }
    pausedRef.current = true;
  }

  function resumeTimer() {
    if (pausedRef.current && message) {
      deadlineRef.current = Date.now() + remainingRef.current;
      timerRef.current = setTimeout(() => closeRef.current(), remainingRef.current);
    }
    pausedRef.current = false;
  }

  if (!message) return null;
  const style = toneStyles[tone];

  return <div
    role={style.role}
    aria-live={tone === "error" ? "assertive" : "polite"}
    aria-atomic="true"
    onMouseEnter={pauseTimer}
    onMouseLeave={resumeTimer}
    onFocus={pauseTimer}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) resumeTimer();
    }}
    className={`fixed right-4 top-4 z-[1000] flex max-w-sm items-start gap-3 rounded-xl border ${style.border} bg-card px-4 py-3 text-sm font-medium ${style.text} shadow-xl sm:right-6 sm:top-6`}
  >
    <span>{message}</span>
    <button type="button" onClick={onClose} className="-mr-1 rounded px-1 opacity-75 hover:opacity-100" aria-label="Dismiss message">
      <span aria-hidden="true">&times;</span>
    </button>
  </div>;
}
