import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  CheckSquare,
  Image as ImageIcon,
  Moon,
  RefreshCw,
  Settings,
  Star,
  Sun,
  Timer as TimerIcon,
} from "lucide-react";
import { api } from "./api";
import { CalendarPanel } from "./components/CalendarPanel";
import { ChoresPanel } from "./components/ChoresPanel";
import { PhotoFrame } from "./components/PhotoFrame";
import { PhotoPickerModal } from "./components/PhotoPickerModal";
import { SettingsModal } from "./components/SettingsModal";
import { TasksPanel } from "./components/TasksPanel";
import { ThemeAmbient } from "./components/ThemeAmbient";
import { formatCountdown, playTimerChime, TimerDrawer } from "./components/TimerDrawer";
import { WeatherStrip } from "./components/WeatherStrip";
import type {
  AppSettings,
  AuthStatus,
  CachedPhoto,
  CalendarEvent,
  ChoresProgress,
  KitchenTimer,
  WeatherReport,
} from "./types";
import { resolveTheme } from "./utils/themes";
import { weatherCodeToMeta } from "./utils/weatherIcons";

const DEFAULT_SETTINGS: AppSettings = {
  familyName: "Our Family",
  cityName: "Chicago, IL",
  latitude: 41.8781,
  longitude: -87.6298,
  tempUnit: "fahrenheit",
  enabledCalendarIds: [],
  slideshowIntervalSec: 15,
  idleScreensaverMin: 5,
  nightDimStart: "22:30",
  nightDimEnd: "06:30",
  photoFrameWidthPct: 66,
  kids: [
    { id: "kid-1", name: "Kid 1", color: "#38bdf8" },
    { id: "kid-2", name: "Kid 2", color: "#f472b6" },
  ],
  chores: [
    { id: "chore-1", title: "Brush teeth", routine: "Morning", stars: 1 },
    { id: "chore-2", title: "Make bed", routine: "Morning", stars: 1 },
    { id: "chore-3", title: "Put dishes away", routine: "After School", stars: 2 },
    { id: "chore-4", title: "Read 15 minutes", routine: "Bedtime", stars: 2 },
  ],
  theme: "default",
};

function todayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function isWithinNightWindow(now: Date, startHHMM: string, endHHMM: string): boolean {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start <= end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

export function App() {
  const [now, setNow] = useState(() => new Date());
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    connected: false,
    hasRefreshToken: false,
  });
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherReport | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [photos, setPhotos] = useState<CachedPhoto[]>([]);
  const [choresProgress, setChoresProgress] = useState<ChoresProgress>({ completedByDate: {} });

  // Left-panel active widget tab
  const [leftTab, setLeftTab] = useState<"calendar" | "tasks" | "chores">("calendar");

  // Fullscreen & modal states
  const [showSettings, setShowSettings] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showTimers, setShowTimers] = useState(false);
  const [fullscreenPhotos, setFullscreenPhotos] = useState(false);
  const [fullscreenWidget, setFullscreenWidget] = useState<"calendar" | "tasks" | "chores" | null>(
    null
  );
  const [manualNightDim, setManualNightDim] = useState<boolean | null>(null);

  // Kitchen Multi-Timer state
  const [timers, setTimers] = useState<KitchenTimer[]>([]);

  const idleTimerRef = useRef<number | null>(null);

  // Live clock + 1-second timer tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
      setTimers((prev) => {
        if (!prev.some((t) => t.running && !t.done)) return prev;
        let justFinished = false;
        const next = prev.map((t) => {
          if (!t.running || t.done) return t;
          if (t.remainingSec <= 1) {
            justFinished = true;
            return { ...t, remainingSec: 0, running: false, done: true };
          }
          return { ...t, remainingSec: t.remainingSec - 1 };
        });
        if (justFinished) playTimerChime();
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadAll = useCallback(async (activeSettings: AppSettings, isConnected: boolean) => {
    setWeatherLoading(true);
    api
      .fetchWeather(activeSettings.latitude, activeSettings.longitude, activeSettings.tempUnit)
      .then(setWeather)
      .catch(() => {})
      .finally(() => setWeatherLoading(false));

    api
      .listCachedPhotos()
      .then(setPhotos)
      .catch(() => {});

    api
      .getChoresProgress()
      .then(setChoresProgress)
      .catch(() => {});

    if (isConnected) {
      setCalLoading(true);
      setCalError(null);
      api
        .fetchCalendarEvents(14)
        .then(setEvents)
        .catch((e) => setCalError(String(e)))
        .finally(() => setCalLoading(false));
    } else {
      setEvents([]);
    }
  }, []);

  // Initial load
  useEffect(() => {
    (async () => {
      try {
        const [loadedSettings, status] = await Promise.all([
          api.getSettings(),
          api.getGoogleAuthStatus(),
        ]);
        setSettings(loadedSettings);
        setAuthStatus(status);
        await loadAll(loadedSettings, status.connected);
      } catch {
        // Fallback when previewed in plain browser without Tauri runtime
      }
    })();
  }, [loadAll]);

  // Periodic background refresh
  useEffect(() => {
    const calId = window.setInterval(() => {
      if (authStatus.connected) {
        api
          .fetchCalendarEvents(14)
          .then(setEvents)
          .catch(() => {});
      }
    }, 5 * 60 * 1000);

    const weatherId = window.setInterval(() => {
      api
        .fetchWeather(settings.latitude, settings.longitude, settings.tempUnit)
        .then(setWeather)
        .catch(() => {});
    }, 15 * 60 * 1000);

    return () => {
      window.clearInterval(calId);
      window.clearInterval(weatherId);
    };
  }, [authStatus.connected, settings.latitude, settings.longitude, settings.tempUnit]);

  // Idle screensaver
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (settings.idleScreensaverMin <= 0 || photos.length === 0) return;
    idleTimerRef.current = window.setTimeout(() => {
      if (!showSettings && !showPicker && !showTimers && !fullscreenWidget) {
        setFullscreenPhotos(true);
      }
    }, settings.idleScreensaverMin * 60 * 1000);
  }, [
    settings.idleScreensaverMin,
    photos.length,
    showSettings,
    showPicker,
    showTimers,
    fullscreenWidget,
  ]);

  useEffect(() => {
    resetIdleTimer();
    const handler = () => resetIdleTimer();
    window.addEventListener("pointerdown", handler);
    return () => {
      window.removeEventListener("pointerdown", handler);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer]);

  const nightDimActive = useMemo(() => {
    if (manualNightDim !== null) return manualNightDim;
    return isWithinNightWindow(now, settings.nightDimStart, settings.nightDimEnd);
  }, [manualNightDim, now, settings.nightDimStart, settings.nightDimEnd]);

  const timeString = now.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const dateString = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const dateKey = todayKey(now);

  const weatherSummary = weather
    ? `${weatherCodeToMeta(weather.weatherCode, weather.isDay).emoji} ${Math.round(
        weather.currentTemp
      )}${weather.unitSymbol}`
    : undefined;

  const nextEventSummary = events[0]
    ? `${events[0].title}${
        events[0].allDay
          ? " (All day)"
          : ` · ${new Date(events[0].start).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            })}`
      }`
    : undefined;

  const handleAuthChanged = async () => {
    const st = await api.getGoogleAuthStatus();
    setAuthStatus(st);
    await loadAll(settings, st.connected);
  };

  const handleToggleChore = async (kidId: string, choreId: string) => {
    try {
      const updated = await api.toggleChoreCompletion(dateKey, kidId, choreId);
      setChoresProgress(updated);
    } catch {
      // ignore
    }
  };

  // Timer handlers
  const handleAddTimer = (label: string, seconds: number) => {
    setTimers((prev) => [
      {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        totalSec: seconds,
        remainingSec: seconds,
        running: true,
        done: false,
      },
      ...prev,
    ]);
  };

  const handleToggleTimer = (id: string) => {
    setTimers((prev) => prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t)));
  };

  const handleAddMinute = (id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, remainingSec: t.remainingSec + 60, totalSec: t.totalSec + 60, done: false }
          : t
      )
    );
  };

  const handleResetTimer = (id: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, remainingSec: t.totalSec, running: false, done: false } : t
      )
    );
  };

  const handleDeleteTimer = (id: string) => {
    setTimers((prev) => prev.filter((t) => t.id !== id));
  };

  const doneTimer = timers.find((t) => t.done);
  const soonestTimer = timers
    .filter((t) => !t.done && t.remainingSec > 0)
    .sort((a, b) => a.remainingSec - b.remainingSec)[0];

  const photoPct = Math.min(75, Math.max(30, settings.photoFrameWidthPct ?? 66));
  const activeTheme = useMemo(() => resolveTheme(settings.theme, now), [settings.theme, now]);

  return (
    <div
      className="relative h-screen w-screen text-slate-100 flex flex-col p-4 sm:p-5 gap-4 overflow-hidden transition-colors duration-700"
      style={{ background: activeTheme.bgStyle }}
    >
      {!nightDimActive && !fullscreenPhotos && <ThemeAmbient theme={activeTheme} />}

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-2">
        <div className="flex items-baseline gap-4 min-w-0">
          <div className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">
            {timeString}
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-medium text-slate-200 truncate">
              {dateString}
            </div>
            <div
              className={`text-xs font-semibold uppercase tracking-widest flex items-center gap-1.5 ${activeTheme.accentText}`}
            >
              <span>{settings.familyName}</span>
              {activeTheme.greeting && (
                <span className="normal-case tracking-normal font-medium opacity-90">
                  · {activeTheme.emoji} {activeTheme.greeting}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Live Kitchen Timer Pill / Button */}
          <button
            onClick={() => setShowTimers(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-3 rounded-2xl border font-semibold text-sm active:scale-95 transition ${
              doneTimer
                ? "bg-amber-400 text-slate-950 border-amber-300 animate-pulse"
                : soonestTimer
                ? "bg-amber-500/20 text-amber-300 border-amber-400/50"
                : "bg-slate-900/90 hover:bg-slate-800 border-slate-800 text-slate-200"
            }`}
            title="Kitchen Timers"
          >
            <TimerIcon className="w-5 h-5" />
            {doneTimer ? (
              <span>{doneTimer.label} DONE!</span>
            ) : soonestTimer ? (
              <span className="tabular-nums">{formatCountdown(soonestTimer.remainingSec)}</span>
            ) : null}
          </button>

          <button
            onClick={() => setFullscreenPhotos(true)}
            className="p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-amber-300 active:scale-95 transition"
            title="Fullscreen Photo Frame"
          >
            <ImageIcon className="w-5 h-5" />
          </button>
          <button
            onClick={() => setManualNightDim((prev) => (prev === true ? false : true))}
            className="p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 active:scale-95 transition"
            title="Night Dim Mode"
          >
            {nightDimActive ? (
              <Sun className="w-5 h-5 text-amber-400" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </button>
          <button
            onClick={() => loadAll(settings, authStatus.connected)}
            className="p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 active:scale-95 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-5 h-5 ${calLoading || weatherLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="p-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-200 active:scale-95 transition"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main 2-Column Kitchen Grid (default 1/3 Tabbed Widgets · 2/3 Photos + Compact Weather) */}
      <main
        className="relative z-10 flex-1 min-h-0 grid gap-4"
        style={{
          gridTemplateColumns: `minmax(0, ${100 - photoPct}fr) minmax(0, ${photoPct}fr)`,
        }}
      >
        <div className="min-h-0 h-full min-w-0 flex flex-col gap-2.5">
          {/* Compact 3-widget switcher */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-900/80 border border-slate-800/80 shrink-0">
            <button
              onClick={() => setLeftTab("calendar")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "calendar"
                  ? "bg-sky-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendar
            </button>
            <button
              onClick={() => setLeftTab("tasks")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "tasks"
                  ? "bg-emerald-500 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Tasks
            </button>
            <button
              onClick={() => setLeftTab("chores")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "chores"
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              Chores
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {leftTab === "calendar" && (
              <CalendarPanel
                events={events}
                connected={authStatus.connected}
                loading={calLoading}
                error={calError}
                onOpenSettings={() => setShowSettings(true)}
                onToggleFullscreen={() => setFullscreenWidget("calendar")}
              />
            )}
            {leftTab === "tasks" && (
              <TasksPanel
                connected={authStatus.connected}
                onOpenSettings={() => setShowSettings(true)}
                onToggleFullscreen={() => setFullscreenWidget("tasks")}
              />
            )}
            {leftTab === "chores" && (
              <ChoresPanel
                kids={settings.kids ?? []}
                chores={settings.chores ?? []}
                progress={choresProgress}
                dateKey={dateKey}
                onToggleChore={handleToggleChore}
                onOpenSettings={() => setShowSettings(true)}
                onToggleFullscreen={() => setFullscreenWidget("chores")}
              />
            )}
          </div>
        </div>

        <div className="min-h-0 h-full min-w-0 flex flex-col gap-2.5">
          <PhotoFrame
            photos={photos}
            intervalSec={settings.slideshowIntervalSec}
            connected={authStatus.connected}
            onOpenPicker={() =>
              authStatus.connected ? setShowPicker(true) : setShowSettings(true)
            }
            onEnterFullscreen={() => setFullscreenPhotos(true)}
          />
          <WeatherStrip weather={weather} cityName={settings.cityName} loading={weatherLoading} />
        </div>
      </main>

      {/* Fullscreen Widgets */}
      {fullscreenWidget === "calendar" && (
        <CalendarPanel
          fullscreen
          events={events}
          connected={authStatus.connected}
          loading={calLoading}
          error={calError}
          onOpenSettings={() => {
            setFullscreenWidget(null);
            setShowSettings(true);
          }}
          onToggleFullscreen={() => setFullscreenWidget(null)}
        />
      )}

      {fullscreenWidget === "tasks" && (
        <TasksPanel
          fullscreen
          connected={authStatus.connected}
          onOpenSettings={() => {
            setFullscreenWidget(null);
            setShowSettings(true);
          }}
          onToggleFullscreen={() => setFullscreenWidget(null)}
        />
      )}

      {fullscreenWidget === "chores" && (
        <ChoresPanel
          fullscreen
          kids={settings.kids ?? []}
          chores={settings.chores ?? []}
          progress={choresProgress}
          dateKey={dateKey}
          onToggleChore={handleToggleChore}
          onOpenSettings={() => {
            setFullscreenWidget(null);
            setShowSettings(true);
          }}
          onToggleFullscreen={() => setFullscreenWidget(null)}
        />
      )}

      {/* Fullscreen Photo Frame / Screensaver */}
      {fullscreenPhotos && (
        <PhotoFrame
          fullscreen
          photos={photos}
          intervalSec={settings.slideshowIntervalSec}
          connected={authStatus.connected}
          onOpenPicker={() => setShowPicker(true)}
          onEnterFullscreen={() => {}}
          onExitFullscreen={() => setFullscreenPhotos(false)}
          overlayClock={timeString}
          overlayWeather={weatherSummary}
          overlayNextEvent={nextEventSummary}
        />
      )}

      {/* Night Dim Overlay */}
      {nightDimActive && (
        <div
          onClick={() => setManualNightDim(false)}
          className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center cursor-pointer"
        >
          <div className="text-7xl font-light tracking-tight text-slate-600 tabular-nums">
            {timeString}
          </div>
          <div className="text-sm text-slate-700 mt-3">{dateString}</div>
          <div className="text-xs text-slate-800 mt-8">Tap anywhere to wake</div>
        </div>
      )}

      {/* Modals */}
      {showTimers && (
        <TimerDrawer
          timers={timers}
          onAddTimer={handleAddTimer}
          onToggleTimer={handleToggleTimer}
          onAddMinute={handleAddMinute}
          onResetTimer={handleResetTimer}
          onDeleteTimer={handleDeleteTimer}
          onClose={() => setShowTimers(false)}
        />
      )}

      {showPicker && (
        <PhotoPickerModal
          onClose={() => setShowPicker(false)}
          onImported={setPhotos}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          authStatus={authStatus}
          photoCount={photos.length}
          onClose={() => setShowSettings(false)}
          onSaved={(saved) => {
            setSettings(saved);
            loadAll(saved, authStatus.connected);
          }}
          onAuthChanged={handleAuthChanged}
          onOpenPhotoPicker={() => {
            setShowSettings(false);
            setShowPicker(true);
          }}
          onPhotosCleared={() => setPhotos([])}
        />
      )}
    </div>
  );
}
export default App;
