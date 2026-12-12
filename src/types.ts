export interface AppSettings {
  familyName: string;
  cityName: string;
  latitude: number;
  longitude: number;
  tempUnit: "fahrenheit" | "celsius";
  googleClientId: string;
  googleClientSecret: string;
  enabledCalendarIds: string[];
  slideshowIntervalSec: number;
  idleScreensaverMin: number;
  nightDimStart: string;
  nightDimEnd: string;
}

export interface AuthStatus {
  connected: boolean;
  hasRefreshToken: boolean;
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
