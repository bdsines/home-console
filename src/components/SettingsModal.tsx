import { useEffect, useState } from "react";
import { Check, LogOut, Plus, Search, Trash2, X } from "lucide-react";
import { api } from "../api";
import type { AppSettings, AuthStatus, CalendarInfo, CitySearchResult } from "../types";
import { THEME_OPTIONS } from "../utils/themes";

const KID_COLORS = ["#38bdf8", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb7185"];
const ROUTINES = ["Morning", "After School", "Bedtime", "Anytime"];

interface Props {
  settings: AppSettings;
  authStatus: AuthStatus;
  photoCount: number;
  onClose: () => void;
  onSaved: (settings: AppSettings) => void;
  onAuthChanged: () => void;
  onOpenPhotoPicker: () => void;
  onPhotosCleared: () => void;
}

export function SettingsModal({
  settings,
  authStatus,
  photoCount,
  onClose,
  onSaved,
  onAuthChanged,
  onOpenPhotoPicker,
  onPhotosCleared,
}: Props) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [tab, setTab] = useState<"google" | "ai" | "chores" | "weather" | "display">("google");
  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [oauthMessage, setOauthMessage] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [cityResults, setCityResults] = useState<CitySearchResult[]>([]);
  const [newKidName, setNewKidName] = useState("");
  const [newChoreTitle, setNewChoreTitle] = useState("");
  const [newChoreRoutine, setNewChoreRoutine] = useState("Morning");
  const [newChoreStars, setNewChoreStars] = useState(1);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (authStatus.connected) {
      api
        .listGoogleCalendars()
        .then(setCalendars)
        .catch(() => {});
    }
  }, [authStatus.connected]);

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    const normalized: AppSettings = {
      ...draft,
      photoFrameWidthPct: Math.round(Math.min(75, Math.max(30, draft.photoFrameWidthPct ?? 66))),
    };
    try {
      const saved = await api.updateSettings(normalized);
      onSaved(saved);
      onClose();
    } catch (e) {
      setSaveError(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleStartOAuth = async () => {
    setOauthMessage(null);
    try {
      const res = await api.startGoogleOAuth();
      await api.openExternalUrl(res.authUrl);
      setOauthMessage(
        "Opened Google Sign-In. After approving, return here (or paste the redirected localhost URL below if Safari didn't auto-complete)."
      );
      // Poll briefly for automatic loopback completion
      const poll = window.setInterval(async () => {
        const st = await api.getGoogleAuthStatus();
        if (st.connected) {
          window.clearInterval(poll);
          setOauthMessage("Connected to Google!");
          onAuthChanged();
        }
      }, 2000);
      window.setTimeout(() => window.clearInterval(poll), 120000);
    } catch (e) {
      setOauthMessage(String(e));
    }
  };

  const handleManualComplete = async () => {
    if (!manualCode.trim()) return;
    try {
      await api.completeGoogleOAuthManual(manualCode.trim());
      setManualCode("");
      setOauthMessage("Connected to Google!");
      onAuthChanged();
    } catch (e) {
      setOauthMessage(String(e));
    }
  };

  const handleDisconnect = async () => {
    await api.disconnectGoogle();
    setCalendars([]);
    onAuthChanged();
  };

  const toggleCalendar = (id: string) => {
    setDraft((prev) => {
      const exists = prev.enabledCalendarIds.includes(id);
      const next = exists
        ? prev.enabledCalendarIds.filter((x) => x !== id)
        : [...prev.enabledCalendarIds, id];
      return { ...prev, enabledCalendarIds: next };
    });
  };

  const handleSearchCity = async () => {
    if (cityQuery.trim().length < 2) return;
    const res = await api.searchCities(cityQuery);
    setCityResults(res);
  };

  const handleClearPhotos = async () => {
    await api.clearCachedPhotos();
    onPhotosCleared();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-slate-900 border border-slate-700/80 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h2 className="text-xl font-bold text-slate-100">Family Console Settings</h2>
          <button
            onClick={onClose}
            className="p-2.5 rounded-2xl bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 px-6 pt-4">
          {(["google", "ai", "chores", "weather", "display"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-2.5 rounded-2xl text-sm font-semibold capitalize transition ${
                tab === t
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {t === "google"
                ? "Google"
                : t === "ai"
                ? "AI Assistant"
                : t === "chores"
                ? "Kids & Chores"
                : t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === "google" && (
            <>
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-sm text-slate-300">
                Sign in with your Google account to sync your family calendars and pick photos from Google Photos.
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!authStatus.connected ? (
                  <button
                    onClick={handleStartOAuth}
                    className="px-5 py-3 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition"
                  >
                    Sign in with Google
                  </button>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-500/15 text-emerald-300 text-sm font-medium border border-emerald-500/30">
                      <Check className="w-4 h-4" /> Connected to Google
                    </span>
                    <button
                      onClick={onOpenPhotoPicker}
                      className="px-4 py-2.5 rounded-2xl bg-amber-400 text-slate-950 font-semibold text-sm"
                    >
                      + Pick Google Photos ({photoCount} cached)
                    </button>
                    {photoCount > 0 && (
                      <button
                        onClick={handleClearPhotos}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-slate-800 text-rose-300 text-sm"
                      >
                        <Trash2 className="w-4 h-4" /> Clear Photos
                      </button>
                    )}
                    <button
                      onClick={handleDisconnect}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-slate-800 text-slate-300 text-sm"
                    >
                      <LogOut className="w-4 h-4" /> Sign out
                    </button>
                  </>
                )}
              </div>

              {oauthMessage && (
                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-2">
                  <p>{oauthMessage}</p>
                  {!authStatus.connected && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value)}
                        placeholder="Paste redirected URL or code here (fallback)"
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 text-xs"
                      />
                      <button
                        onClick={handleManualComplete}
                        className="px-3.5 py-2 rounded-xl bg-sky-500 text-slate-950 font-semibold text-xs"
                      >
                        Complete
                      </button>
                    </div>
                  )}
                </div>
              )}

              {calendars.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Visible Family Calendars (leave all unchecked to show all)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {calendars.map((c) => {
                      const active = draft.enabledCalendarIds.includes(c.id);
                      return (
                        <button
                          key={c.id}
                          onClick={() => toggleCalendar(c.id)}
                          className={`flex items-center gap-2.5 p-3 rounded-2xl border text-left text-sm transition ${
                            active
                              ? "bg-slate-800 border-sky-500/60 text-slate-100"
                              : "bg-slate-950/60 border-slate-800 text-slate-400"
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                            style={{ backgroundColor: c.backgroundColor }}
                          />
                          <span className="truncate flex-1">{c.summary}</span>
                          {active && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "ai" && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                Get a free Gemini API key (no credit card / billing required) at{" "}
                <strong className="text-violet-300">aistudio.google.com/apikey</strong>. Your key is
                saved privately on this iPad only and is never stored in code or the `.ipa`.
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Gemini API Key
                </label>
                <input
                  type="password"
                  value={draft.geminiApiKey ?? ""}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIzaSy..."
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm focus:outline-none focus:border-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Gemini Model
                </label>
                <select
                  value={draft.geminiModel || "gemini-3.5-flash-lite"}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm focus:outline-none focus:border-violet-500"
                >
                  <option value="gemini-3.5-flash-lite">
                    Gemini 3.5 Flash-Lite (Fastest · Recommended)
                  </option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite</option>
                  <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                  <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash-Lite</option>
                </select>
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-950/70 border border-slate-800">
                <div>
                  <div className="text-sm font-semibold text-slate-100">Spoken Voice Replies</div>
                  <div className="text-xs text-slate-400">
                    Read AI assistant answers aloud on the iPad
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, aiVoiceEnabled: !(draft.aiVoiceEnabled ?? true) })
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                    (draft.aiVoiceEnabled ?? true)
                      ? "bg-violet-500 text-white"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {(draft.aiVoiceEnabled ?? true) ? "ON" : "OFF"}
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-slate-100">
                      Hands-Free Wake Word
                    </div>
                    <div className="text-xs text-slate-400">
                      Say your wake phrase to activate the assistant automatically
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({ ...draft, wakeWordEnabled: !(draft.wakeWordEnabled ?? true) })
                    }
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                      (draft.wakeWordEnabled ?? true)
                        ? "bg-violet-500 text-white"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {(draft.wakeWordEnabled ?? true) ? "ON" : "OFF"}
                  </button>
                </div>
                <input
                  type="text"
                  value={draft.wakeWord ?? "Hey Darvis"}
                  onChange={(e) => setDraft({ ...draft, wakeWord: e.target.value })}
                  placeholder="Hey Darvis"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-100 text-sm focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
          )}

          {tab === "chores" && (
            <div className="space-y-6">
              {/* Kids Names */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Kids
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newKidName}
                    onChange={(e) => setNewKidName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newKidName.trim()) {
                        const kids = draft.kids ?? [];
                        setDraft({
                          ...draft,
                          kids: [
                            ...kids,
                            {
                              id: `kid-${Date.now()}`,
                              name: newKidName.trim(),
                              color: KID_COLORS[kids.length % KID_COLORS.length],
                            },
                          ],
                        });
                        setNewKidName("");
                      }
                    }}
                    placeholder="Add kid's name (e.g., Maya, Leo)"
                    className="flex-1 px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newKidName.trim()) return;
                      const kids = draft.kids ?? [];
                      setDraft({
                        ...draft,
                        kids: [
                          ...kids,
                          {
                            id: `kid-${Date.now()}`,
                            name: newKidName.trim(),
                            color: KID_COLORS[kids.length % KID_COLORS.length],
                          },
                        ],
                      });
                      setNewKidName("");
                    }}
                    className="px-4 py-3 rounded-2xl bg-amber-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>

                <div className="space-y-2">
                  {(draft.kids ?? []).map((kid) => (
                    <div
                      key={kid.id}
                      className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-slate-950/70 border border-slate-800"
                    >
                      <span
                        className="w-6 h-6 rounded-full shrink-0"
                        style={{ backgroundColor: kid.color }}
                      />
                      <input
                        type="text"
                        value={kid.name}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            kids: (draft.kids ?? []).map((k) =>
                              k.id === kid.id ? { ...k, name: e.target.value } : k
                            ),
                          })
                        }
                        className="flex-1 bg-transparent text-sm text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            kids: (draft.kids ?? []).filter((k) => k.id !== kid.id),
                          })
                        }
                        className="p-1.5 text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Daily Chores */}
              <div className="space-y-3 pt-4 border-t border-slate-800">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Daily Chores
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newChoreTitle}
                    onChange={(e) => setNewChoreTitle(e.target.value)}
                    placeholder="Chore name (e.g., Brush teeth, Pack backpack)"
                    className="flex-1 min-w-[180px] px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                  <select
                    value={newChoreRoutine}
                    onChange={(e) => setNewChoreRoutine(e.target.value)}
                    className="px-3 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-200 text-sm"
                  >
                    {ROUTINES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={newChoreStars}
                    onChange={(e) => setNewChoreStars(Number(e.target.value))}
                    className="px-3 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-amber-300 text-sm"
                  >
                    {[1, 2, 3].map((s) => (
                      <option key={s} value={s}>
                        {s}⭐
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newChoreTitle.trim()) return;
                      setDraft({
                        ...draft,
                        chores: [
                          ...(draft.chores ?? []),
                          {
                            id: `chore-${Date.now()}`,
                            title: newChoreTitle.trim(),
                            routine: newChoreRoutine,
                            stars: newChoreStars,
                          },
                        ],
                      });
                      setNewChoreTitle("");
                    }}
                    className="px-4 py-3 rounded-2xl bg-amber-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-1"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </div>

                <div className="space-y-1.5">
                  {(draft.chores ?? []).map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-950/70 border border-slate-800 text-sm"
                    >
                      <div className="min-w-0">
                        <span className="text-slate-100 font-medium">{c.title}</span>
                        <span className="ml-2 text-xs text-slate-400">
                          {c.routine} · +{c.stars}⭐
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            chores: (draft.chores ?? []).filter((x) => x.id !== c.id),
                          })
                        }
                        className="p-1.5 text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "weather" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Current Location: <span className="text-slate-100">{draft.cityName}</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearchCity()}
                    placeholder="Search city (e.g., Austin, Chicago, Seattle)"
                    className="flex-1 px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                  <button
                    onClick={handleSearchCity}
                    className="px-4 py-3 rounded-2xl bg-sky-500 text-slate-950 font-semibold text-sm inline-flex items-center gap-1.5"
                  >
                    <Search className="w-4 h-4" /> Search
                  </button>
                </div>
              </div>

              {cityResults.length > 0 && (
                <div className="space-y-1.5">
                  {cityResults.map((c) => {
                    const label = [c.name, c.admin1, c.country].filter(Boolean).join(", ");
                    return (
                      <button
                        key={`${c.latitude}-${c.longitude}`}
                        onClick={() => {
                          setDraft({
                            ...draft,
                            cityName: [c.name, c.admin1].filter(Boolean).join(", "),
                            latitude: c.latitude,
                            longitude: c.longitude,
                          });
                          setCityResults([]);
                          setCityQuery("");
                        }}
                        className="w-full text-left px-4 py-3 rounded-2xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-sm text-slate-200"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Temperature Units
                </label>
                <div className="flex gap-2">
                  {(["fahrenheit", "celsius"] as const).map((u) => (
                    <button
                      key={u}
                      onClick={() => setDraft({ ...draft, tempUnit: u })}
                      className={`px-5 py-3 rounded-2xl text-sm font-semibold ${
                        draft.tempUnit === u
                          ? "bg-sky-500 text-slate-950"
                          : "bg-slate-950 text-slate-300 border border-slate-800"
                      }`}
                    >
                      {u === "fahrenheit" ? "Fahrenheit (°F)" : "Celsius (°C)"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "display" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Family Name (Header)
                </label>
                <input
                  type="text"
                  value={draft.familyName}
                  onChange={(e) => setDraft({ ...draft, familyName: e.target.value })}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                />
              </div>

              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Screen Split (Calendar vs Photos)
                  </label>
                  <span className="text-xs font-semibold text-amber-300">
                    {100 - (draft.photoFrameWidthPct ?? 66)}% Cal · {draft.photoFrameWidthPct ?? 66}% Photos
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: "Photo Focus (2/3)", pct: 66 },
                    { label: "Balanced (1/2)", pct: 50 },
                    { label: "Calendar Focus", pct: 35 },
                  ].map((preset) => (
                    <button
                      key={preset.pct}
                      type="button"
                      onClick={() => setDraft({ ...draft, photoFrameWidthPct: preset.pct })}
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                        (draft.photoFrameWidthPct ?? 66) === preset.pct
                          ? "bg-amber-400 text-slate-950"
                          : "bg-slate-900 text-slate-300 border border-slate-800"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={30}
                  max={75}
                  step={1}
                  value={draft.photoFrameWidthPct ?? 66}
                  onChange={(e) =>
                    setDraft({ ...draft, photoFrameWidthPct: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </div>

              <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Seasonal &amp; Festive Theme
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {THEME_OPTIONS.map((t) => {
                    const active = (draft.theme ?? "default") === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDraft({ ...draft, theme: t.id })}
                        className={`flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border text-xs font-semibold transition active:scale-95 ${
                          active
                            ? "border-amber-400 bg-slate-800 text-white shadow-md"
                            : "border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700"
                        }`}
                      >
                        <span
                          className="w-full h-6 rounded-xl flex items-center justify-center text-sm shadow-inner"
                          style={{ background: t.swatch }}
                        >
                          {t.emoji}
                        </span>
                        <span className="truncate max-w-full">{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Photo Interval (seconds)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={300}
                    value={draft.slideshowIntervalSec}
                    onChange={(e) =>
                      setDraft({ ...draft, slideshowIntervalSec: Number(e.target.value) || 15 })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Idle Photo Screensaver (min, 0 = off)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={draft.idleScreensaverMin}
                    onChange={(e) =>
                      setDraft({ ...draft, idleScreensaverMin: Number(e.target.value) || 0 })
                    }
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Night Dim Start (24h)
                  </label>
                  <input
                    type="time"
                    value={draft.nightDimStart}
                    onChange={(e) => setDraft({ ...draft, nightDimStart: e.target.value })}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Night Dim End (24h)
                  </label>
                  <input
                    type="time"
                    value={draft.nightDimEnd}
                    onChange={(e) => setDraft({ ...draft, nightDimEnd: e.target.value })}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950 border border-slate-800 text-slate-100 text-sm"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 bg-slate-950/50">
          <div className="text-xs text-rose-300 truncate">{saveError ?? ""}</div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={onClose}
              className="px-5 py-3 rounded-2xl bg-slate-800 text-slate-200 font-medium text-sm"
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-3 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save Settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
