export interface KidProfile {
  id: string;
  name: string;
  color: string;
}

export interface ChoreItem {
  id: string;
  title: string;
  routine: string;
  stars: number;
}

export interface ChoresProgress {
  completedByDate: Record<string, Record<string, string[]>>;
}

export interface TaskListInfo {
  id: string;
  title: string;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string | null;
  completed: boolean;
  due?: string | null;
  updated?: string | null;
}

export interface KitchenTimer {
  id: string;
  label: string;
  totalSec: number;
  remainingSec: number;
  running: boolean;
  done: boolean;
}

export type ThemeId =
  | "auto"
  | "default"
  | "christmas"
  | "diwali"
  | "fall"
  | "winter"
  | "summer"
  | "thanksgiving"
  | "dasara"
  | "sankranti";

export interface AssistantAction {
  type: "start_timer" | "add_event" | "add_task" | "set_theme" | "open_tab" | string;
  label?: string | null;
  minutes?: number | null;
  title?: string | null;
  notes?: string | null;
  start?: string | null;
  end?: string | null;
  allDay?: boolean | null;
  location?: string | null;
  calendarName?: string | null;
  theme?: string | null;
  tab?: string | null;
}

export interface AssistantReply {
  reply: string;
  actions: AssistantAction[];
  audioDataUrl?: string | null;
}

export interface IcalFeed {
  id: string;
  name: string;
  url: string;
  color: string;
  enabled: boolean;
}

export interface IcalFeedPreview {
  normalizedUrl: string;
  calendarName?: string | null;
  upcomingCount: number;
}

export interface AppSettings {
  familyName: string;
  cityName: string;
  latitude: number;
  longitude: number;
  tempUnit: "fahrenheit" | "celsius";
  enabledCalendarIds: string[];
  enabledIcloudCalendarIds: string[];
  icalFeeds: IcalFeed[];
  slideshowIntervalSec: number;
  idleScreensaverMin: number;
  nightDimStart: string;
  nightDimEnd: string;
  photoFrameWidthPct: number;
  kids: KidProfile[];
  chores: ChoreItem[];
  theme: ThemeId;
  geminiApiKey: string;
  aiVoiceEnabled: boolean;
  wakeWordEnabled: boolean;
  wakeWord: string;
  geminiModel: string;
}

export interface AuthStatus {
  connected: boolean;
  hasRefreshToken: boolean;
}

export interface ICloudStatus {
  connected: boolean;
  appleId?: string | null;
}

export interface OAuthStartResult {
  authUrl: string;
  redirectUri: string;
}

export interface CalendarInfo {
  id: string;
  summary: string;
  backgroundColor: string;
  primary: boolean;
}

export interface CalendarEvent {
  id: string;
  calendarId: string;
  calendarName: string;
  color: string;
  title: string;
  location?: string | null;
  start: string;
  end: string;
  allDay: boolean;
}

export interface CachedPhoto {
  id: string;
  filename: string;
  createdTime?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface PickerSession {
  id: string;
  pickerUri: string;
  mediaItemsSet: boolean;
}

export interface CitySearchResult {
  name: string;
  admin1?: string | null;
  country?: string | null;
  latitude: number;
  longitude: number;
}

export interface HourlyPoint {
  time: string;
  temperature: number;
  precipProb: number;
  weatherCode: number;
}

export interface DailyPoint {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipProbMax: number;
}

export interface WeatherReport {
  currentTemp: number;
  feelsLike: number;
  weatherCode: number;
  isDay: boolean;
  humidity: number;
  windSpeed: number;
  unitSymbol: string;
  hourly: HourlyPoint[];
  daily: DailyPoint[];
}
