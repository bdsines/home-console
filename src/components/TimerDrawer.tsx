import { useState } from "react";
import { Pause, Play, Plus, RotateCcw, Timer as TimerIcon, Trash2, X } from "lucide-react";
import type { KitchenTimer } from "../types";

interface Props {
  timers: KitchenTimer[];
  onAddTimer: (label: string, seconds: number) => void;
  onToggleTimer: (id: string) => void;
  onAddMinute: (id: string) => void;
  onResetTimer: (id: string) => void;
  onDeleteTimer: (id: string) => void;
  onClose: () => void;
}

const PRESETS = [
  { label: "1 min", sec: 60 },
  { label: "3 min", sec: 180 },
  { label: "5 min", sec: 300 },
  { label: "10 min", sec: 600 },
  { label: "15 min", sec: 900 },
  { label: "20 min", sec: 1200 },
  { label: "30 min", sec: 1800 },
];

export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function playTimerChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const notes = [880, 1108.73, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.48);
    });
  } catch {
    // Ignore if audio context is blocked
  }
}

export function TimerDrawer({
  timers,
  onAddTimer,
  onToggleTimer,
  onAddMinute,
  onResetTimer,
  onDeleteTimer,
  onClose,
}: Props) {
  const [label, setLabel] = useState("");
  const [minutes, setMinutes] = useState("10");

  const handleCustomAdd = () => {
    const m = Math.max(1, Math.min(240, Number(minutes) || 5));
    onAddTimer(label.trim() || `${m}m Timer`, m * 60);
    setLabel("");
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] flex flex-col bg-slate-900 border border-slate-700/80 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              <TimerIcon className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-bold text-slate-100">Kitchen Timers</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2.5 rounded-2xl bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Quick Presets */}
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Quick Start
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.sec}
                  onClick={() => onAddTimer(label.trim() || p.label, p.sec)}
                  className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-amber-400 hover:text-slate-950 text-slate-100 font-semibold text-sm transition active:scale-95"
                >
                  + {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Custom Timer */}
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label (e.g., Pasta, Oven, Laundry)"
              className="flex-1 min-w-[160px] px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
            />
            <input
              type="number"
              min={1}
              max={240}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="w-24 px-3 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm text-center"
            />
            <button
              onClick={handleCustomAdd}
              className="inline-flex items-center gap-1.5 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm active:scale-95"
            >
              <Plus className="w-4 h-4" /> Start
            </button>
          </div>

          {/* Active Timers */}
          {timers.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No active timers — tap a preset above to start one.
            </div>
          ) : (
            <div className="space-y-3">
              {timers.map((t) => {
                const pct = t.totalSec > 0 ? Math.max(0, (t.remainingSec / t.totalSec) * 100) : 0;
                return (
                  <div
                    key={t.id}
                    className={`p-4 rounded-2xl border ${
                      t.done
                        ? "bg-amber-500/20 border-amber-400 animate-pulse"
                        : "bg-slate-950/70 border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-200 truncate">
                          {t.label}
                        </div>
                        <div
                          className={`text-3xl font-bold tabular-nums mt-0.5 ${
                            t.done ? "text-amber-300" : "text-white"
                          }`}
                        >
                          {t.done ? "DONE!" : formatCountdown(t.remainingSec)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!t.done && (
                          <button
                            onClick={() => onToggleTimer(t.id)}
                            className="p-3 rounded-2xl bg-amber-400 text-slate-950 active:scale-95"
                            title={t.running ? "Pause" : "Resume"}
                          >
                            {t.running ? (
                              <Pause className="w-5 h-5" />
                            ) : (
                              <Play className="w-5 h-5" />
                            )}
                          </button>
                        )}
                        <button
                          onClick={() => onAddMinute(t.id)}
                          className="px-3 py-2.5 rounded-2xl bg-slate-800 text-slate-200 text-xs font-semibold active:scale-95"
                        >
                          +1m
                        </button>
                        <button
                          onClick={() => onResetTimer(t.id)}
                          className="p-2.5 rounded-2xl bg-slate-800 text-slate-300 active:scale-95"
                          title="Reset"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onDeleteTimer(t.id)}
                          className="p-2.5 rounded-2xl bg-slate-800 text-rose-300 active:scale-95"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden mt-3">
                      <div
                        className="h-full bg-amber-400 transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
