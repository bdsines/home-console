import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  AppSettings,
  AuthStatus,
  CachedPhoto,
  CalendarEvent,
  CalendarInfo,
  CitySearchResult,
  OAuthStartResult,
  PickerSession,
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
  fetchCalendarEvents: (daysAhead = 14) =>
    invoke<CalendarEvent[]>("fetch_calendar_events", { daysAhead }),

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

  openExternalUrl: async (url: string) => {
    try {
      await openUrl(url);
    } catch {
      window.open(url, "_blank");
    }
  },
};
