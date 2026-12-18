import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppSettings,
  AssistantReply,
  AuthStatus,
  CachedPhoto,
  CalendarEvent,
  CalendarInfo,
  ChoresProgress,
  CitySearchResult,
  ICloudStatus,
  IcalFeedPreview,
  OAuthStartResult,
  PickerSession,
  TaskItem,
  TaskListInfo,
  WeatherReport,
} from "./types";

export const api = {
  getSettings: () => invoke<AppSettings>("get_settings"),
  updateSettings: (settings: AppSettings) =>
    invoke<AppSettings>("update_settings", { settings }),

  getGoogleAuthStatus: () => invoke<AuthStatus>("get_google_auth_status"),
  startGoogleOAuth: () => invoke<OAuthStartResult>("start_google_oauth"),
  completeGoogleOAuthManual: (codeOrUrl: string) =>
    invoke<AuthStatus>("complete_google_oauth_manual", { codeOrUrl }),
  disconnectGoogle: () => invoke<void>("disconnect_google"),

  listGoogleCalendars: () => invoke<CalendarInfo[]>("list_google_calendars"),
  testIcalFeed: (url: string) => invoke<IcalFeedPreview>("test_ical_feed", { url }),
  getICloudStatus: () => invoke<ICloudStatus>("get_icloud_status"),
  connectICloud: (appleId: string, appPassword: string) =>
    invoke<CalendarInfo[]>("connect_icloud", { appleId, appPassword }),
  disconnectICloud: () => invoke<void>("disconnect_icloud"),
  listICloudCalendars: () => invoke<CalendarInfo[]>("list_icloud_calendars"),
  fetchCalendarEvents: (daysAhead = 30) =>
    invoke<CalendarEvent[]>("fetch_calendar_events", { daysAhead }),
  createCalendarEvent: (params: {
    title: string;
    start: string;
    end?: string | null;
    allDay?: boolean | null;
    location?: string | null;
    calendarName?: string | null;
  }) =>
    invoke<CalendarEvent>("create_calendar_event", {
      title: params.title,
      start: params.start,
      end: params.end ?? null,
      allDay: params.allDay ?? null,
      location: params.location ?? null,
      calendarName: params.calendarName ?? "Family",
    }),

  listGoogleTaskLists: () => invoke<TaskListInfo[]>("list_google_task_lists"),
  fetchGoogleTasks: (taskListId: string) =>
    invoke<TaskItem[]>("fetch_google_tasks", { taskListId }),
  createGoogleTask: (taskListId: string, title: string, notes?: string) =>
    invoke<TaskItem>("create_google_task", { taskListId, title, notes: notes ?? null }),
  toggleGoogleTask: (taskListId: string, taskId: string, completed: boolean) =>
    invoke<TaskItem>("toggle_google_task", { taskListId, taskId, completed }),
  deleteGoogleTask: (taskListId: string, taskId: string) =>
    invoke<void>("delete_google_task", { taskListId, taskId }),

  getChoresProgress: () => invoke<ChoresProgress>("get_chores_progress"),
  toggleChoreCompletion: (dateKey: string, kidId: string, choreId: string) =>
    invoke<ChoresProgress>("toggle_chore_completion", { dateKey, kidId, choreId }),

  createPhotoPickerSession: () =>
    invoke<PickerSession>("create_photo_picker_session"),
  pollPhotoPickerSession: (sessionId: string) =>
    invoke<PickerSession>("poll_photo_picker_session", { sessionId }),
  importPickedPhotos: (sessionId: string) =>
    invoke<CachedPhoto[]>("import_picked_photos", { sessionId }),
  listCachedPhotos: () => invoke<CachedPhoto[]>("list_cached_photos"),
  getPhotoDataUrl: (filename: string) =>
    invoke<string>("get_photo_data_url", { filename }),
  deleteCachedPhoto: (id: string) =>
    invoke<CachedPhoto[]>("delete_cached_photo", { id }),
  clearCachedPhotos: () => invoke<void>("clear_cached_photos"),

  searchCities: (query: string) =>
    invoke<CitySearchResult[]>("search_cities", { query }),
  fetchWeather: (latitude: number, longitude: number, unit: string) =>
    invoke<WeatherReport>("fetch_weather", { latitude, longitude, unit }),

  askAssistant: (params: {
    prompt?: string;
    audioBase64?: string;
    audioMime?: string;
    contextSummary: string;
    wantVoice?: boolean;
  }) =>
    invoke<AssistantReply>("ask_assistant", {
      prompt: params.prompt ?? null,
      audioBase64: params.audioBase64 ?? null,
      audioMime: params.audioMime ?? null,
      contextSummary: params.contextSummary,
      wantVoice: params.wantVoice ?? null,
    }),

  openExternalUrl: async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank");
    }
  },
};
