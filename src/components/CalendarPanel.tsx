import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, MapPin, Maximize2, Minimize2, Settings } from "lucide-react";
import type { CalendarEvent } from "../types";

interface Props {
  events: CalendarEvent[];
  connected: boolean;
  loading: boolean;
  error: string | null;
  onOpenSettings: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

function parseEventDate(start: string, allDay: boolean): Date {
  if (allDay) {
    const [y, m, d] = start.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(start);
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDayHeading(key: string): { primary: string; secondary: string; isToday: boolean } {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const now = new Date();
  const todayKey = dayKey(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowKey = dayKey(tomorrow);

  const weekday = date.toLocaleDateString(undefined, { weekday: "long" });
  const monthDay = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });

  if (key === todayKey) return { primary: "Today", secondary: `${weekday}, ${monthDay}`, isToday: true };
  if (key === tomorrowKey) return { primary: "Tomorrow", secondary: `${weekday}, ${monthDay}`, isToday: false };
  return { primary: weekday, secondary: monthDay, isToday: false };
}

function formatTimeRange(ev: CalendarEvent): string {
  if (ev.allDay) return "All day";
  const s = new Date(ev.start);
  const e = new Date(ev.end);
  const opts: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  return `${s.toLocaleTimeString(undefined, opts)} – ${e.toLocaleTimeString(undefined, opts)}`;
}

export function CalendarPanel({
  events,
  connected,
  loading,
  error,
  onOpenSettings,
  fullscreen = false,
  onToggleFullscreen,
}: Props) {
  const [view, setView] = useState<"agenda" | "week">("agenda");

  const grouped = useMemo(() => {
    const now = new Date();
    const today = dayKey(now);
    const map = new Map<string, CalendarEvent[]>();

    for (const ev of events) {
      const startDate = parseEventDate(ev.start, ev.allDay);
      const endDate = parseEventDate(ev.end, ev.allDay);

      // Google all-day event end dates are exclusive (e.g., 2026-12-14 -> 2026-12-15 is 1 day)
      const lastDate = new Date(endDate);
      if (ev.allDay) {
        lastDate.setDate(lastDate.getDate() - 1);
      }

      const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
      const endDay = new Date(lastDate.getFullYear(), lastDate.getMonth(), lastDate.getDate());
      const maxSpanDays = 30;
      let steps = 0;

      do {
        const k = dayKey(cursor);
        if (k >= today) {
          const list = map.get(k) ?? [];
          list.push(ev);
          map.set(k, list);
        }
        cursor.setDate(cursor.getDate() + 1);
        steps += 1;
      } while (cursor <= endDay && steps < maxSpanDays);
    }

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [events]);

  const weekDays = useMemo(() => {
    const days: { key: string; label: string; num: number; isToday: boolean; items: CalendarEvent[] }[] = [];
    const now = new Date();
    const map = new Map(grouped);
    for (let i = 0; i < 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const k = dayKey(d);
      days.push({
        key: k,
        label: d.toLocaleDateString(undefined, { weekday: "short" }),
        num: d.getDate(),
        isToday: i === 0,
        items: map.get(k) ?? [],
      });
    }
    return days;
  }, [grouped]);

  const content = (
    <section className="flex flex-col h-full bg-slate-900/75 border border-slate-800/80 rounded-3xl overflow-hidden backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
            <CalendarIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-100 truncate">
              Calendar
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {loading ? "Syncing…" : `${events.length} upcoming`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setView("agenda")}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                view === "agenda"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Agenda
            </button>
            <button
              onClick={() => setView("week")}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                view === "week"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              7d
            </button>
          </div>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition active:scale-95"
              title={fullscreen ? "Exit Fullscreen Calendar" : "Expand Calendar"}
            >
              {fullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar p-5">
        {!connected ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-4">
            <div className="w-16 h-16 rounded-3xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              <CalendarIcon className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-100">Connect Google Calendar</h3>
              <p className="text-sm text-slate-400 mt-1 max-w-sm">
                Sign in with your Gmail account in Settings to display all your family calendars with color-coded events.
              </p>
            </div>
            <button
              onClick={onOpenSettings}
              className="mt-2 inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition active:scale-95"
            >
              <Settings className="w-4 h-4" />
              Open Settings
            </button>
          </div>
        ) : error ? (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm">
            {error}
          </div>
        ) : view === "agenda" ? (
          grouped.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-400 text-base">
              Nothing scheduled for the next 14 days — enjoy the calm!
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map(([key, dayEvents]) => {
                const heading = formatDayHeading(key);
                return (
                  <div key={key}>
                    <div className="flex items-baseline gap-2.5 mb-2.5 px-1">
                      <span
                        className={`text-base font-bold tracking-tight ${
                          heading.isToday ? "text-amber-400" : "text-slate-200"
                        }`}
                      >
                        {heading.primary}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {heading.secondary} · {dayEvents.length}{" "}
                        {dayEvents.length === 1 ? "event" : "events"}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {dayEvents.map((ev, idx) => (
                        <div
                          key={`${ev.calendarId}-${ev.id}-${ev.start}-${idx}`}
                          className="flex items-stretch gap-3.5 p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/70"
                        >
                          <div
                            className="w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: ev.color || "#38bdf8" }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <h4 className="text-base font-semibold text-slate-100 leading-snug truncate">
                                {ev.title}
                              </h4>
                              <span className="text-xs font-medium text-slate-300 bg-slate-800/90 px-2.5 py-1 rounded-lg shrink-0">
                                {formatTimeRange(ev)}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-400">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: ev.color || "#38bdf8" }}
                                />
                                {ev.calendarName}
                              </span>
                              {ev.location && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                                  <span className="truncate">{ev.location}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="grid grid-cols-7 gap-2 h-full min-h-[360px]">
            {weekDays.map((d) => (
              <div
                key={d.key}
                className={`flex flex-col rounded-2xl p-2 border ${
                  d.isToday
                    ? "bg-amber-500/10 border-amber-400/40"
                    : "bg-slate-950/50 border-slate-800/60"
                }`}
              >
                <div className="text-center pb-2 mb-2 border-b border-slate-800/70">
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">{d.label}</div>
                  <div
                    className={`text-lg font-bold ${
                      d.isToday ? "text-amber-400" : "text-slate-100"
                    }`}
                  >
                    {d.num}
                  </div>
                </div>
                <div className="space-y-1.5 overflow-y-auto no-scrollbar flex-1">
                  {d.items.map((ev, idx) => (
                    <div
                      key={`${ev.calendarId}-${ev.id}-${ev.start}-${idx}`}
                      className="p-1.5 rounded-lg text-[11px] leading-tight text-slate-100"
                      style={{
                        backgroundColor: `${ev.color || "#38bdf8"}26`,
                        borderLeft: `3px solid ${ev.color || "#38bdf8"}`,
                      }}
                    >
                      <div className="font-semibold line-clamp-2">{ev.title}</div>
                      {!ev.allDay && (
                        <div className="text-[10px] text-slate-300 mt-0.5">
                          {new Date(ev.start).toLocaleTimeString(undefined, {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md p-4 sm:p-6">
        {content}
      </div>
    );
  }

  return content;
}
