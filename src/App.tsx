import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image as ImageIcon, Moon, RefreshCw, Settings, Sun } from "lucide-react";
import { api } from "./api";
import { CalendarPanel } from "./components/CalendarPanel";
import { PhotoFrame } from "./components/PhotoFrame";
import { PhotoPickerModal } from "./components/PhotoPickerModal";
import { SettingsModal } from "./components/SettingsModal";
import { WeatherStrip } from "./components/WeatherStrip";
import type { AppSettings, AuthStatus, CachedPhoto, CalendarEvent, WeatherReport } from "./types";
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
};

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

  const [showSettings, setShowSettings] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [fullscreenPhotos, setFullscreenPhotos] = useState(false);
  const [fullscreenCalendar, setFullscreenCalendar] = useState(false);
  const [manualNightDim, setManualNightDim] = useState<boolean | null>(null);

  const idleTimerRef = useRef<number | null>(null);

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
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

  // Periodic background refresh (Calendar every 5 min, Weather every 15 min)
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
      if (!showSettings && !showPicker) {
        setFullscreenPhotos(true);
      }
    }, settings.idleScreensaverMin * 60 * 1000);
  }, [settings.idleScreensaverMin, photos.length, showSettings, showPicker]);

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

  return (
    <div className="h-screen w-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 flex flex-col p-4 sm:p-5 gap-4 overflow-hidden">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 px-2">
        <div className="flex items-baseline gap-4 min-w-0">
          <div className="text-4xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">
            {timeString}
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-medium text-slate-200 truncate">
              {dateString}
            </div>
            <div className="text-xs font-semibold uppercase tracking-widest text-amber-400/90">
              {settings.familyName}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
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
            {nightDimActive ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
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

      {/* Main 2-Column Kitchen Grid (configurable split, default 1/3 Calendar · 2/3 Photos) */}
      <main className="flex-1 min-h-0 flex flex-col md:flex-row gap-4">
        <div
          className="min-h-0 h-full min-w-0"
          style={{
            flex: `${100 - Math.min(75, Math.max(30, settings.photoFrameWidthPct ?? 66))} 1 0%`,
          }}
        >
          <CalendarPanel
            events={events}
            connected={authStatus.connected}
            loading={calLoading}
            error={calError}
            onOpenSettings={() => setShowSettings(true)}
            onToggleFullscreen={() => setFullscreenCalendar(true)}
          />
        </div>

        <div
          className="min-h-0 h-full min-w-0 flex flex-col gap-4"
          style={{
            flex: `${Math.min(75, Math.max(30, settings.photoFrameWidthPct ?? 66))} 1 0%`,
          }}
        >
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

      {/* Fullscreen Calendar */}
      {fullscreenCalendar && (
        <CalendarPanel
          fullscreen
          events={events}
          connected={authStatus.connected}
          loading={calLoading}
          error={calError}
          onOpenSettings={() => {
            setFullscreenCalendar(false);
            setShowSettings(true);
          }}
          onToggleFullscreen={() => setFullscreenCalendar(false)}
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
