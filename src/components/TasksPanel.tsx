import { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckSquare,
  List,
  Maximize2,
  Minimize2,
  Plus,
  Settings,
  StickyNote,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import type { TaskItem, TaskListInfo } from "../types";

interface Props {
  connected: boolean;
  onOpenSettings: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const STICKY_COLORS = [
  "bg-amber-300/95 text-slate-950 border-amber-400",
  "bg-sky-300/95 text-slate-950 border-sky-400",
  "bg-emerald-300/95 text-slate-950 border-emerald-400",
  "bg-rose-300/95 text-slate-950 border-rose-400",
  "bg-violet-300/95 text-slate-950 border-violet-400",
];

export function TasksPanel({
  connected,
  onOpenSettings,
  fullscreen = false,
  onToggleFullscreen,
}: Props) {
  const [view, setView] = useState<"list" | "sticky">("list");
  const [lists, setLists] = useState<TaskListInfo[]>([]);
  const [activeListId, setActiveListId] = useState<string>("");
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);

  const loadTasks = useCallback(async (listId: string) => {
    if (!listId) return;
    setLoading(true);
    setError(null);
    try {
      const items = await api.fetchGoogleTasks(listId);
      setTasks(items);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!connected) {
      setLists([]);
      setTasks([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .listGoogleTaskLists()
      .then((res) => {
        if (cancelled) return;
        setLists(res);
        if (res.length > 0) {
          const first = res[0].id;
          setActiveListId((prev) => prev || first);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [connected]);

  useEffect(() => {
    if (connected && activeListId) {
      void loadTasks(activeListId);
    }
  }, [connected, activeListId, loadTasks]);

  const handleAdd = async () => {
    if (!activeListId || !newTitle.trim()) return;
    try {
      const created = await api.createGoogleTask(
        activeListId,
        newTitle.trim(),
        newNotes.trim() || undefined
      );
      setTasks((prev) => [created, ...prev]);
      setNewTitle("");
      setNewNotes("");
    } catch (e) {
      setError(String(e));
    }
  };

  const handleToggle = async (item: TaskItem) => {
    if (!activeListId) return;
    const nextCompleted = !item.completed;
    setTasks((prev) =>
      prev.map((t) => (t.id === item.id ? { ...t, completed: nextCompleted } : t))
    );
    try {
      await api.toggleGoogleTask(activeListId, item.id, nextCompleted);
    } catch (e) {
      setError(String(e));
      void loadTasks(activeListId);
    }
  };

  const handleDelete = async (taskId: string) => {
    if (!activeListId) return;
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    try {
      await api.deleteGoogleTask(activeListId, taskId);
    } catch (e) {
      setError(String(e));
      void loadTasks(activeListId);
    }
  };

  const visibleTasks = showCompleted ? tasks : tasks.filter((t) => !t.completed);
  const completedCount = tasks.filter((t) => t.completed).length;

  const content = (
    <section className="flex flex-col h-full bg-slate-900/75 border border-slate-800/80 rounded-3xl overflow-hidden backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
            <CheckSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-slate-100 truncate">
              Tasks &amp; Notes
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {loading ? "Syncing Google Tasks…" : `${tasks.length - completedCount} open`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-0.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setView("list")}
              className={`p-1.5 rounded-lg transition ${
                view === "list"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="List View"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setView("sticky")}
              className={`p-1.5 rounded-lg transition ${
                view === "sticky"
                  ? "bg-amber-400 text-slate-950"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="Sticky Notes View"
            >
              <StickyNote className="w-4 h-4" />
            </button>
          </div>

          {onToggleFullscreen && (
            <button
              onClick={onToggleFullscreen}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition active:scale-95"
              title={fullscreen ? "Minimize Tasks" : "Expand Tasks"}
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {/* Google Task List Selector Pills */}
      {connected && lists.length > 1 && (
        <div className="flex gap-1.5 px-4 pt-3 overflow-x-auto no-scrollbar shrink-0">
          {lists.map((l) => (
            <button
              key={l.id}
              onClick={() => setActiveListId(l.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                activeListId === l.id
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-slate-950/60 text-slate-400 border border-slate-800"
              }`}
            >
              {l.title}
            </button>
          ))}
        </div>
      )}

      {/* Quick Add */}
      {connected && activeListId && !error && (
        <div className="px-4 pt-3 space-y-1.5 shrink-0">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleAdd()}
              placeholder={view === "sticky" ? "Add a sticky note…" : "Add task or grocery item…"}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 text-sm focus:outline-none focus:border-emerald-500"
            />
            <button
              onClick={() => void handleAdd()}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm active:scale-95"
              aria-label="Add task"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {view === "sticky" && newTitle.trim().length > 0 && (
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleAdd()}
              placeholder="Optional note details…"
              className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-xs focus:outline-none focus:border-amber-400"
            />
          )}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto no-scrollbar p-4">
        {!connected ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-3">
            <p className="text-sm text-slate-400">
              Sign in with Google in Settings to sync your Google Tasks &amp; Sticky Notes.
            </p>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              <Settings className="w-4 h-4" /> Open Settings
            </button>
          </div>
        ) : error ? (
          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs leading-relaxed">
            {error}
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-500 text-sm">
            All caught up! Add an item above.
          </div>
        ) : view === "list" ? (
          <div className="space-y-2">
            {visibleTasks.map((t) => (
              <div
                key={t.id}
                className="flex items-start gap-3 p-3 rounded-2xl bg-slate-950/60 border border-slate-800/70"
              >
                <button
                  onClick={() => void handleToggle(t)}
                  className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition active:scale-90 ${
                    t.completed
                      ? "bg-emerald-500 border-emerald-400 text-slate-950"
                      : "border-slate-600 hover:border-emerald-400"
                  }`}
                >
                  {t.completed && <Check className="w-4 h-4 stroke-[3]" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-sm font-medium leading-snug ${
                      t.completed ? "line-through text-slate-500" : "text-slate-100"
                    }`}
                  >
                    {t.title}
                  </div>
                  {t.notes && (
                    <div className="text-xs text-slate-400 mt-0.5 line-clamp-2">{t.notes}</div>
                  )}
                </div>
                <button
                  onClick={() => void handleDelete(t.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 active:scale-90"
                  aria-label="Delete task"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              fullscreen ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-2"
            }`}
          >
            {visibleTasks.map((t, idx) => {
              const colorClass = STICKY_COLORS[idx % STICKY_COLORS.length];
              return (
                <div
                  key={t.id}
                  onClick={() => void handleToggle(t)}
                  className={`relative p-3.5 rounded-2xl border shadow-md cursor-pointer transition active:scale-95 flex flex-col justify-between min-h-[110px] ${colorClass} ${
                    t.completed ? "opacity-50" : ""
                  }`}
                >
                  <div>
                    <div
                      className={`text-sm font-bold leading-snug pr-5 ${
                        t.completed ? "line-through" : ""
                      }`}
                    >
                      {t.title}
                    </div>
                    {t.notes && (
                      <p className="text-xs opacity-85 mt-1.5 leading-snug line-clamp-3">
                        {t.notes}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(t.id);
                    }}
                    className="absolute top-2 right-2 p-1 rounded-lg bg-black/10 hover:bg-black/20"
                    aria-label="Delete sticky note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer toggle for completed items */}
      {connected && completedCount > 0 && (
        <div className="px-4 py-2.5 border-t border-slate-800/70 flex justify-end">
          <button
            onClick={() => setShowCompleted((s) => !s)}
            className="text-xs font-medium text-slate-400 hover:text-slate-200"
          >
            {showCompleted ? "Hide" : "Show"} completed ({completedCount})
          </button>
        </div>
      )}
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
