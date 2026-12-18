import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar as CalendarIcon,
  CheckSquare,
  Image as ImageIcon,
  Moon,
  RefreshCw,
  Settings,
  Sparkles,
  Star,
  Sun,
  Timer as TimerIcon,
} from "lucide-react";
import { api } from "./api";
import { AssistantDrawer } from "./components/AssistantDrawer";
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
  AssistantAction,
  AuthStatus,
  CachedPhoto,
  CalendarEvent,
  ChoresProgress,
  ICloudStatus,
  KitchenTimer,
  ThemeId,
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
  enabledIcloudCalendarIds: [],
  icalFeeds: [],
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
  geminiApiKey: "",
  aiVoiceEnabled: true,
  wakeWordEnabled: true,
  wakeWord: "Hey Darvis",
  geminiModel: "gemini-3.5-flash-lite",
};

function formatLocalTzOffset(d: Date): string {
  const mins = -d.getTimezoneOffset();
  const sign = mins >= 0 ? "+" : "-";
  const abs = Math.abs(mins);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

function extractWakeCommand(transcript: string, wakeWord: string): string | null {
  const norm = transcript.toLowerCase().trim();
  const cleanWake = wakeWord.toLowerCase().trim() || "hey darvis";
  const parts = cleanWake.split(/\s+/);
  const namePart = parts[parts.length - 1] || "darvis";

  // Broad phonetic matching for "Darvis" (speech recognition often transcribes Jarvis/Davis/Darvish/Darvus/Darkus)
  const namePattern =
    namePart === "darvis"
      ? "(?:darvis|dharvis|darvish|darvesh|darvus|darkus|davis|jarvis|dorvis|travis)"
      : namePart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const exactIdx = norm.indexOf(cleanWake);
  if (exactIdx >= 0) {
    return transcript.slice(exactIdx + cleanWake.length).trim();
  }
  const re = new RegExp(`(?:hey|ok|okay|hi|yo|a)\\s+${namePattern}[,.!?\\s]*(.*)$`, "i");
  const match = transcript.match(re);
  if (match) {
    return (match[1] || "").trim();
  }
  // Also allow standalone exact "darvis" if user skips "hey"
  const standalone = transcript.match(new RegExp(`\\b${namePart}[,.!?\\s]*(.*)$`, "i"));
  if (standalone) {
    return (standalone[1] || "").trim();
  }
  return null;
}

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
  const [icloudStatus, setIcloudStatus] = useState<ICloudStatus>({
    connected: false,
    appleId: null,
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
  const [showAssistant, setShowAssistant] = useState(false);
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(null);
  const [assistantAutoVoice, setAssistantAutoVoice] = useState(false);
  const [wakeListening, setWakeListening] = useState(false);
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

  const loadAll = useCallback(
    async (activeSettings: AppSettings, isConnected: boolean, isIcloudConnected: boolean) => {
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

      const hasCalendarSource =
        isConnected ||
        isIcloudConnected ||
        (activeSettings.icalFeeds ?? []).some((f) => f.enabled && f.url.trim().length > 0);

      if (hasCalendarSource) {
        setCalLoading(true);
        setCalError(null);
        api
          .fetchCalendarEvents(30)
          .then(setEvents)
          .catch((e) => setCalError(String(e)))
          .finally(() => setCalLoading(false));
      } else {
        setEvents([]);
        setCalError(null);
      }
    },
    []
  );

  // Initial load
  useEffect(() => {
    (async () => {
      try {
        const [loadedSettings, status, icStatus] = await Promise.all([
          api.getSettings(),
          api.getGoogleAuthStatus(),
          api.getICloudStatus(),
        ]);
        setSettings(loadedSettings);
        setAuthStatus(status);
        setIcloudStatus(icStatus);
        await loadAll(loadedSettings, status.connected, icStatus.connected);
      } catch {
        // Fallback when previewed in plain browser without Tauri runtime
      }
    })();
  }, [loadAll]);

  const hasCalendarSource = useMemo(
    () =>
      authStatus.connected ||
      icloudStatus.connected ||
      (settings.icalFeeds ?? []).some((f) => f.enabled && f.url.trim().length > 0),
    [authStatus.connected, icloudStatus.connected, settings.icalFeeds]
  );

  // Periodic background refresh (Calendar every 2 min, Weather every 15 min, plus on window focus)
  useEffect(() => {
    const refreshCal = () => {
      if (hasCalendarSource) {
        api
          .fetchCalendarEvents(30)
          .then(setEvents)
          .catch(() => {});
      }
    };

    const calId = window.setInterval(refreshCal, 2 * 60 * 1000);
    const weatherId = window.setInterval(() => {
      api
        .fetchWeather(settings.latitude, settings.longitude, settings.tempUnit)
        .then(setWeather)
        .catch(() => {});
    }, 15 * 60 * 1000);

    window.addEventListener("focus", refreshCal);
    return () => {
      window.clearInterval(calId);
      window.clearInterval(weatherId);
      window.removeEventListener("focus", refreshCal);
    };
  }, [hasCalendarSource, settings.latitude, settings.longitude, settings.tempUnit]);

  // Idle screensaver
  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (settings.idleScreensaverMin <= 0 || photos.length === 0) return;
    idleTimerRef.current = window.setTimeout(() => {
      if (!showSettings && !showPicker && !showTimers && !showAssistant && !fullscreenWidget) {
        setFullscreenPhotos(true);
      }
    }, settings.idleScreensaverMin * 60 * 1000);
  }, [
    settings.idleScreensaverMin,
    photos.length,
    showSettings,
    showPicker,
    showTimers,
    showAssistant,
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
    await loadAll(settings, st.connected, icloudStatus.connected);
  };

  const handleICloudChanged = async () => {
    const ic = await api.getICloudStatus();
    setIcloudStatus(ic);
    await loadAll(settings, authStatus.connected, ic.connected);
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

  // Build concise live context for Gemini Assistant
  const assistantContext = useMemo(() => {
    const tzOffset = formatLocalTzOffset(now);
    const lines: string[] = [
      `Current local date/time: ${now.toLocaleString()} (ISO date: ${dateKey}, timezone offset: ${tzOffset})`,
      `Family: ${settings.familyName}`,
      `City: ${settings.cityName}`,
    ];
    if (weather) {
      lines.push(
        `Weather now: ${Math.round(weather.currentTemp)}${weather.unitSymbol} (feels ${Math.round(
          weather.feelsLike
        )}${weather.unitSymbol}), humidity ${weather.humidity}%, ${
          weatherCodeToMeta(weather.weatherCode, weather.isDay).label
        }`
      );
      const todayDaily = weather.daily[0];
      if (todayDaily) {
        lines.push(
          `Today's forecast: high ${Math.round(todayDaily.tempMax)}°, low ${Math.round(
            todayDaily.tempMin
          )}°, rain chance ${todayDaily.precipProbMax}%`
        );
      }
    }
    if (events.length > 0) {
      lines.push("Upcoming calendar events:");
      events.slice(0, 10).forEach((ev) => {
        lines.push(`- ${ev.title} (${ev.allDay ? ev.start : new Date(ev.start).toLocaleString()}) [${ev.calendarName}]`);
      });
    } else {
      lines.push("Upcoming calendar events: none loaded.");
    }
    if (timers.length > 0) {
      lines.push(
        `Active timers: ${timers
          .map((t) => `${t.label} (${t.done ? "DONE" : formatCountdown(t.remainingSec)})`)
          .join(", ")}`
      );
    }
    if ((settings.kids ?? []).length > 0) {
      const todayDone = choresProgress.completedByDate[dateKey] ?? {};
      lines.push(
        `Kids chores today: ${(settings.kids ?? [])
          .map((k) => `${k.name}: ${(todayDone[k.id] ?? []).length}/${(settings.chores ?? []).length} done`)
          .join("; ")}`
      );
    }
    return lines.join("\n");
  }, [now, settings, weather, events, timers, choresProgress, dateKey]);

  const handleExecuteAssistantActions = async (actions: AssistantAction[]): Promise<string[]> => {
    const notes: string[] = [];
    for (const act of actions) {
      if (act.type === "start_timer" && act.minutes && act.minutes > 0) {
        const label = act.label?.trim() || `${act.minutes}m Timer`;
        handleAddTimer(label, Math.round(act.minutes * 60));
        notes.push(`Started ${act.minutes}m ${label} timer`);
      } else if (act.type === "add_event" && act.title?.trim() && act.start?.trim()) {
        if (authStatus.connected) {
          try {
            const created = await api.createCalendarEvent({
              title: act.title.trim(),
              start: act.start.trim(),
              end: act.end ?? null,
              allDay: act.allDay ?? null,
              location: act.location ?? null,
              calendarName: act.calendarName || "Family",
            });
            notes.push(`Added "${created.title}" to ${created.calendarName} calendar`);
            api
              .fetchCalendarEvents(30)
              .then(setEvents)
              .catch(() => {});
          } catch (err) {
            notes.push(String(err));
          }
        }
      } else if (act.type === "add_task" && act.title?.trim()) {
        if (authStatus.connected) {
          try {
            const lists = await api.listGoogleTaskLists();
            if (lists.length > 0) {
              await api.createGoogleTask(lists[0].id, act.title.trim(), act.notes ?? undefined);
              notes.push(`Added "${act.title.trim()}" to ${lists[0].title}`);
            }
          } catch {
            notes.push(`Could not add task (enable Google Tasks)`);
          }
        }
      } else if (act.type === "set_theme" && act.theme) {
        const next: AppSettings = { ...settings, theme: act.theme as ThemeId };
        setSettings(next);
        await api.updateSettings(next).catch(() => {});
        notes.push(`Switched theme to ${act.theme}`);
      } else if (act.type === "open_tab" && act.tab) {
        if (act.tab === "photos") {
          setShowAssistant(false);
          setFullscreenPhotos(true);
          notes.push("Opened fullscreen photos");
        } else if (act.tab === "calendar" || act.tab === "tasks" || act.tab === "chores") {
          setLeftTab(act.tab);
          notes.push(`Switched to ${act.tab}`);
        }
      }
    }
    return notes;
  };

  const doneTimer = timers.find((t) => t.done);
  const soonestTimer = timers
    .filter((t) => !t.done && t.remainingSec > 0)
    .sort((a, b) => a.remainingSec - b.remainingSec)[0];

  // Hands-free wake-word listener ("Hey Darvis") using WebKit Speech Recognition
  useEffect(() => {
    const enabled =
      (settings.wakeWordEnabled ?? true) &&
      Boolean(settings.geminiApiKey?.trim()) &&
      !showAssistant &&
      !showSettings &&
      !nightDimActive;

    if (!enabled) {
      setWakeListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) return;

    let stopped = false;
    let isRunning = false;
    let restartTimer: number | null = null;
    let debounceTimer: number | null = null;
    const wakePhrase = settings.wakeWord || "Hey Darvis";

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let rec: any = null;

    const triggerWake = (cmd: string) => {
      if (stopped) return;
      stopped = true;
      isRunning = false;
      if (debounceTimer) window.clearTimeout(debounceTimer);
      try {
        rec?.stop();
      } catch {
        // ignore
      }
      setWakeListening(false);
      setFullscreenPhotos(false);
      setAssistantInitialPrompt(cmd.length > 0 ? cmd : null);
      setAssistantAutoVoice(cmd.length === 0);
      setShowAssistant(true);
    };

    const startRec = () => {
      if (stopped || isRunning) return;
      try {
        rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        rec.onstart = () => {
          isRunning = true;
          setWakeListening(true);
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rec.onresult = (event: any) => {
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const text = res[0]?.transcript || "";
            const cmd = extractWakeCommand(text, wakePhrase);
            if (cmd !== null) {
              if (debounceTimer) window.clearTimeout(debounceTimer);
              if (res.isFinal || cmd.length === 0) {
                // Brief 700ms window to let trailing words arrive if user kept speaking
                debounceTimer = window.setTimeout(() => triggerWake(cmd), cmd.length > 0 ? 150 : 700);
              } else {
                debounceTimer = window.setTimeout(() => triggerWake(cmd), 950);
              }
            }
          }
        };
        rec.onerror = () => {
          isRunning = false;
          setWakeListening(false);
        };
        rec.onend = () => {
          isRunning = false;
          setWakeListening(false);
          if (!stopped) {
            restartTimer = window.setTimeout(startRec, 600);
          }
        };
        rec.start();
      } catch {
        isRunning = false;
        setWakeListening(false);
      }
    };

    startRec();
    // Watchdog: restart recognition if WebKit silently dropped it, or after user's first tap
    const watchdog = window.setInterval(() => {
      if (!stopped && !isRunning) startRec();
    }, 12000);
    const onFirstTap = () => {
      if (!stopped && !isRunning) startRec();
    };
    window.addEventListener("pointerdown", onFirstTap);

    return () => {
      stopped = true;
      isRunning = false;
      setWakeListening(false);
      window.clearInterval(watchdog);
      window.removeEventListener("pointerdown", onFirstTap);
      if (restartTimer) window.clearTimeout(restartTimer);
      if (debounceTimer) window.clearTimeout(debounceTimer);
      try {
        rec?.stop();
      } catch {
        // ignore
      }
    };
  }, [
    settings.wakeWordEnabled,
    settings.wakeWord,
    settings.geminiApiKey,
    showAssistant,
    showSettings,
    nightDimActive,
  ]);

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
          {/* AI Voice Assistant Button */}
          <button
            onClick={() => {
              setAssistantInitialPrompt(null);
              setAssistantAutoVoice(false);
              setShowAssistant(true);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-3 rounded-2xl glass-active-violet text-violet-100 font-semibold text-sm active:scale-95 transition"
            title={`Say "${settings.wakeWord || "Hey Darvis"}" or tap`}
          >
            <Sparkles className="w-5 h-5 text-violet-200" />
            <span className="hidden sm:inline">
              {(settings.wakeWord || "Hey Darvis").replace(/^hey\s+/i, "")}
            </span>
            {wakeListening && (
              <span
                className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                title="Listening for wake word"
              />
            )}
          </button>

          {/* Live Kitchen Timer Pill / Button */}
          <button
            onClick={() => setShowTimers(true)}
            className={`inline-flex items-center gap-2 px-3.5 py-3 rounded-2xl font-semibold text-sm active:scale-95 transition ${
              doneTimer
                ? "glass-active-amber text-slate-950 animate-pulse"
                : soonestTimer
                ? "glass-pill text-amber-200 border-amber-300/40"
                : "glass-pill text-slate-100"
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
            className="p-3 rounded-2xl glass-pill text-amber-200 active:scale-95 transition"
            title="Fullscreen Photo Frame"
          >
            <ImageIcon className="w-5 h-5" />
          </button>
          <button
            onClick={() => setManualNightDim((prev) => (prev === true ? false : true))}
            className="p-3 rounded-2xl glass-pill text-slate-100 active:scale-95 transition"
            title="Night Dim Mode"
          >
            {nightDimActive ? (
              <Sun className="w-5 h-5 text-amber-300" />
            ) : (
              <Moon className="w-5 h-5" />
            )}
          </button>
          <button
            onClick={() => loadAll(settings, authStatus.connected, icloudStatus.connected)}
            className="p-3 rounded-2xl glass-pill text-slate-100 active:scale-95 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-5 h-5 ${calLoading || weatherLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={() => setShowSettings(true)}
            className="p-3 rounded-2xl glass-pill text-slate-100 active:scale-95 transition"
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
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl glass-panel shrink-0">
            <button
              onClick={() => setLeftTab("calendar")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "calendar"
                  ? "glass-active-sky text-slate-950"
                  : "text-white/70 hover:text-white"
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Calendar
            </button>
            <button
              onClick={() => setLeftTab("tasks")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "tasks"
                  ? "glass-active-emerald text-slate-950"
                  : "text-white/70 hover:text-white"
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Tasks
            </button>
            <button
              onClick={() => setLeftTab("chores")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition ${
                leftTab === "chores"
                  ? "glass-active-amber text-slate-950"
                  : "text-white/70 hover:text-white"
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
                connected={hasCalendarSource}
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
          connected={hasCalendarSource}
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
      {showAssistant && (
        <AssistantDrawer
          assistantName={(settings.wakeWord || "Hey Darvis").replace(/^hey\s+/i, "") || "Darvis"}
          hasApiKey={Boolean(settings.geminiApiKey?.trim())}
          voiceEnabled={settings.aiVoiceEnabled ?? true}
          contextSummary={assistantContext}
          initialPrompt={assistantInitialPrompt}
          autoStartVoice={assistantAutoVoice}
          onExecuteActions={handleExecuteAssistantActions}
          onOpenSettings={() => {
            setShowAssistant(false);
            setShowSettings(true);
          }}
          onClose={() => {
            setShowAssistant(false);
            setAssistantInitialPrompt(null);
            setAssistantAutoVoice(false);
          }}
        />
      )}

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
          icloudStatus={icloudStatus}
          photoCount={photos.length}
          onClose={() => setShowSettings(false)}
          onSaved={(saved) => {
            setSettings(saved);
            loadAll(saved, authStatus.connected, icloudStatus.connected);
          }}
          onAuthChanged={handleAuthChanged}
          onICloudChanged={handleICloudChanged}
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
