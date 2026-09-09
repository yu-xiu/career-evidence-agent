import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { STATUS_LABELS, dayKey, groupByAppliedDate, todayKey } from "../lib/applied";
import type { JobApplication } from "../types";
import { Display, Mono } from "./Typography";

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function monthLabel(year: number, monthIndex: number) {
  return new Date(year, monthIndex, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function dayLabel(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

/**
 * How many applications went out on each day, sitting beside the page title.
 *
 * The grid counts by the applied date already on the rows, so editing a date on a card
 * moves the count. A day with applications opens the zoomed view below.
 */
export function AppliedCalendar({
  apps,
  onOpenApplication,
}: {
  apps: JobApplication[];
  /** Jump to that company's card below, opened. */
  onOpenApplication: (applicationId: string) => void;
}) {
  const byDay = useMemo(() => groupByAppliedDate(apps), [apps]);

  const now = new Date();
  const today = todayKey();
  const thisMonth = { year: now.getFullYear(), month: now.getMonth() };

  // This month is what someone expects to see first. Fall back to the newest application
  // so a tracker that has been quiet for a few weeks does not sit on an empty grid.
  const [cursor, setCursor] = useState(() => {
    const prefix = `${thisMonth.year}-${String(thisMonth.month + 1).padStart(2, "0")}`;
    const hasThisMonth = [...byDay.keys()].some((key) => key.startsWith(prefix));
    if (hasThisMonth) return thisMonth;
    const newest = [...byDay.keys()].sort().pop();
    if (!newest) return thisMonth;
    const [year, month] = newest.split("-").map(Number);
    return { year, month: month - 1 };
  });
  const [zoomed, setZoomed] = useState<string | null>(null);

  const cells = useMemo(() => {
    const firstWeekday = new Date(cursor.year, cursor.month, 1).getDay();
    const dayCount = new Date(cursor.year, cursor.month + 1, 0).getDate();
    const out: (number | null)[] = Array.from({ length: firstWeekday }, () => null);
    for (let day = 1; day <= dayCount; day += 1) out.push(day);
    while (out.length % 7 !== 0) out.push(null);
    return out;
  }, [cursor]);

  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
  const monthTotal = [...byDay.entries()]
    .filter(([key]) => key.startsWith(monthPrefix))
    .reduce((total, sameDay) => total + sameDay[1].length, 0);

  function shiftMonth(step: number) {
    setCursor((current) => {
      const next = new Date(current.year, current.month + step, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  return (
    <>
      <div className="figma-card p-4 w-full lg:w-[368px] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarDays size={14} className="text-primary shrink-0" />
            <Mono className="label-sm text-foreground truncate">
              {monthLabel(cursor.year, cursor.month)}
            </Mono>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="h-7 w-7 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="h-7 w-7 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              aria-label="Next month"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 mt-2">
          <Mono className="label-xs text-muted-foreground">
            {monthTotal} application{monthTotal === 1 ? "" : "s"}
          </Mono>
          <button
            type="button"
            onClick={() => setCursor(thisMonth)}
            className="label-xs text-muted-foreground hover:text-primary tracking-widest transition-colors"
            style={{ fontFamily: "var(--font-mono)" }}
          >
            TODAY
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 mt-3">
          {WEEKDAYS.map((name) => (
            <Mono key={name} className="label-xs text-muted-foreground text-center">
              {name.slice(0, 2)}
            </Mono>
          ))}

          {cells.map((day, index) => {
            if (day === null) return <div key={`pad-${index}`} className="h-11" />;

            const key = dayKey(cursor.year, cursor.month, day);
            const count = byDay.get(key)?.length ?? 0;
            const isToday = key === today;

            if (count === 0) {
              return (
                <div
                  key={key}
                  className={`h-11 rounded-md flex items-center justify-center ${
                    isToday ? "ring-1 ring-primary/40" : ""
                  }`}
                >
                  <Mono className="text-sm text-muted-foreground/50">{day}</Mono>
                </div>
              );
            }

            return (
              <button
                key={key}
                type="button"
                onClick={() => setZoomed(key)}
                aria-label={`${dayLabel(key)}, ${count} application${count === 1 ? "" : "s"}`}
                className={`h-11 rounded-md border border-border bg-muted/30 flex flex-col items-center justify-center hover:bg-muted/60 transition-colors ${
                  isToday ? "ring-1 ring-primary/50" : ""
                }`}
              >
                {/* The date leads and the count sits under it, smaller and in the green
                    the rest of the product uses for something that landed. */}
                <Mono className="text-sm text-foreground font-medium leading-none">{day}</Mono>
                <Mono
                  className="label-xs font-semibold leading-none mt-1"
                  style={{ color: "#059669" }}
                >
                  {count}
                </Mono>
              </button>
            );
          })}
        </div>
      </div>

      {zoomed && (
        <DayZoom
          day={zoomed}
          apps={byDay.get(zoomed) ?? []}
          onOpenApplication={(id) => {
            // The card is behind this dialog, so picking a company has to get out of the
            // way before the page scrolls to it.
            setZoomed(null);
            onOpenApplication(id);
          }}
          onClose={() => setZoomed(null)}
        />
      )}
    </>
  );
}

/** The zoomed day: which companies were applied to, and where each one stands now. */
function DayZoom({
  day,
  apps,
  onOpenApplication,
  onClose,
}: {
  day: string;
  apps: JobApplication[];
  onOpenApplication: (applicationId: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="absolute inset-0 bg-foreground/35 backdrop-blur-[2px]"
        aria-label="Close"
        onClick={onClose}
      />

      <div className="relative w-full max-w-[480px] min-w-0 max-h-[85vh] overflow-y-auto figma-card shadow-[0_16px_48px_rgba(26,31,54,0.14)]">
        <div className="px-5 sm:px-6 pt-6 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Mono className="label-xs text-primary tracking-widest block mb-2">
              {apps.length} APPLICATION{apps.length === 1 ? "" : "S"}
            </Mono>
            <Display id={titleId} className="text-xl font-bold block text-foreground">
              {dayLabel(day)}
            </Display>
          </div>
          <button
            type="button"
            ref={closeRef}
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground p-1.5 shrink-0"
            aria-label="Close day"
          >
            <X size={16} />
          </button>
        </div>

        <p className="px-5 sm:px-6 text-xs text-muted-foreground">
          Pick a company to open its card below, with the rounds and the practice saved for it.
        </p>

        <ul className="px-5 sm:px-6 pt-3 pb-5 space-y-2">
          {apps.map((app) => (
            <li
              key={app.id}
              className="border border-border rounded-lg bg-muted/15 hover:border-primary/40 hover:bg-primary/[0.04] transition-colors flex items-start gap-2 pr-3"
            >
              {/* The posting link is an anchor, so it cannot live inside this button. */}
              <button
                type="button"
                onClick={() => onOpenApplication(app.id)}
                className="group flex items-start gap-2 min-w-0 flex-1 text-left px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <Display className="text-sm font-bold text-foreground group-hover:text-primary transition-colors block break-words">
                    {app.company}
                  </Display>
                  <p className="text-xs text-muted-foreground mt-0.5 break-words">{app.title}</p>
                </span>
                <Mono className="label-xs text-primary tracking-wide shrink-0 mt-0.5">
                  {STATUS_LABELS[app.status].toUpperCase()}
                </Mono>
                <ChevronRight
                  size={14}
                  className="text-muted-foreground group-hover:text-primary transition-colors shrink-0 mt-0.5"
                />
              </button>
              {app.link && (
                <a
                  href={app.link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground hover:text-primary py-3"
                  aria-label={`Open the posting at ${app.company}`}
                >
                  <ExternalLink size={13} />
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
