import { useMemo } from "react";
import { Check, Maximize2, Minimize2, Settings, Star } from "lucide-react";
import type { ChoreItem, ChoresProgress, KidProfile } from "../types";

interface Props {
  kids: KidProfile[];
  chores: ChoreItem[];
  progress: ChoresProgress;
  dateKey: string;
  onToggleChore: (kidId: string, choreId: string) => void;
  onOpenSettings: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

export function ChoresPanel({
  kids,
  chores,
  progress,
  dateKey,
  onToggleChore,
  onOpenSettings,
  fullscreen = false,
  onToggleFullscreen,
}: Props) {
  const todayMap = progress.completedByDate[dateKey] ?? {};

  const maxStars = useMemo(
    () => chores.reduce((sum, c) => sum + Math.max(1, c.stars), 0),
    [chores]
  );

  const content = (
    <section className="flex flex-col h-full bg-slate-900/75 border border-slate-800/80 rounded-3xl overflow-hidden backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <Star className="w-4 h-4 fill-amber-400" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-100 truncate">
              Kids Chores
            </h2>
            <p className="text-[11px] text-slate-400 truncate">Daily checklist · resets at midnight</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onOpenSettings}
            className="px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs font-medium"
          >
            Edit
          </button>
          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition active:scale-95"
              title={fullscreen ? "Minimize Chores" : "Expand Chores"}
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar p-4">
        {kids.length === 0 || chores.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-3 px-4">
            <p className="text-sm text-slate-400">
              Add your kids&apos; names and daily chores in Settings › Kids &amp; Chores.
            </p>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-400 text-slate-950 font-semibold text-sm"
            >
              <Settings className="w-4 h-4" /> Configure Kids &amp; Chores
            </button>
          </div>
        ) : (
          <div
            className={`grid gap-4 ${
              fullscreen
                ? kids.length >= 3
                  ? "grid-cols-1 md:grid-cols-3"
                  : "grid-cols-1 md:grid-cols-2"
                : "grid-cols-1"
            }`}
          >
            {kids.map((kid) => {
              const doneIds = todayMap[kid.id] ?? [];
              const earnedStars = chores
                .filter((c) => doneIds.includes(c.id))
                .reduce((sum, c) => sum + Math.max(1, c.stars), 0);
              const pct = maxStars > 0 ? Math.round((earnedStars / maxStars) * 100) : 0;

              return (
                <div
                  key={kid.id}
                  className="rounded-2xl bg-slate-950/65 border border-slate-800/80 p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-full flex items-center justify-center text-slate-950 font-bold text-sm shrink-0"
                        style={{ backgroundColor: kid.color || "#38bdf8" }}
                      >
                        {kid.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="text-base font-bold text-slate-100 truncate">
                        {kid.name}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 text-xs font-bold shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      {earnedStars} / {maxStars}
                    </span>
                  </div>

                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full transition-all duration-300 rounded-full"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: kid.color || "#38bdf8",
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    {chores.map((chore) => {
                      const done = doneIds.includes(chore.id);
                      return (
                        <button
                          key={chore.id}
                          onClick={() => onToggleChore(kid.id, chore.id)}
                          className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition active:scale-[0.98] ${
                            done
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                              : "bg-slate-900/80 border-slate-800 text-slate-200 hover:border-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                done
                                  ? "bg-emerald-500 border-emerald-400 text-slate-950"
                                  : "border-slate-600"
                              }`}
                            >
                              {done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium truncate ${
                                  done ? "line-through opacity-80" : ""
                                }`}
                              >
                                {chore.title}
                              </div>
                              <div className="text-[10px] text-slate-400">{chore.routine}</div>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-amber-300 shrink-0">
                            +{chore.stars}⭐
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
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
