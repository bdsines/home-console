import { useState } from "react";
import { Droplets, Wind, X } from "lucide-react";
import type { WeatherReport } from "../types";
import { weatherCodeToMeta } from "../utils/weatherIcons";

interface Props {
  weather: WeatherReport | null;
  cityName: string;
  loading: boolean;
}

function shortDay(isoDate: string, idx: number): string {
  if (idx === 0) return "Today";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short" });
}

export function WeatherStrip({ weather, cityName, loading }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (!weather) {
    return (
      <div className="glass-panel rounded-2xl px-4 py-2.5 flex items-center justify-center text-xs text-white/70 shrink-0">
        {loading ? "Loading weather…" : "Weather unavailable"}
      </div>
    );
  }

  const currentMeta = weatherCodeToMeta(weather.weatherCode, weather.isDay);

  return (
    <>
      {/* Sleek single-row compact bar to maximize vertical space for Photos */}
      <button
        onClick={() => setExpanded(true)}
        className="w-full shrink-0 text-left glass-panel hover:brightness-110 rounded-2xl px-3.5 py-2 transition active:scale-[0.99] flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-2xl leading-none">{currentMeta.emoji}</span>
          <div className="leading-tight">
            <div className="text-xl font-bold text-white tabular-nums">
              {Math.round(weather.currentTemp)}
              {weather.unitSymbol}
            </div>
            <div className="text-[11px] text-white/65 truncate max-w-[140px]">
              {cityName} · {currentMeta.label}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {weather.daily.map((d, idx) => {
            const meta = weatherCodeToMeta(d.weatherCode, true);
            return (
              <div
                key={d.date}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl glass-card shrink-0"
              >
                <span className="text-[11px] font-medium text-white/65">
                  {shortDay(d.date, idx)}
                </span>
                <span className="text-sm leading-none">{meta.emoji}</span>
                <span className="text-xs font-semibold text-white tabular-nums">
                  {Math.round(d.tempMax)}°
                  <span className="text-white/50 font-normal">/{Math.round(d.tempMin)}°</span>
                </span>
                {d.precipProbMax > 15 && (
                  <span className="text-[10px] text-sky-300 font-medium">{d.precipProbMax}%</span>
                )}
              </div>
            );
          })}
        </div>
      </button>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xl flex items-center justify-center p-6"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-2xl glass-modal rounded-3xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-2xl font-bold text-white">{cityName}</h3>
                <p className="text-sm text-white/70 flex items-center gap-3 mt-0.5">
                  <span>
                    {currentMeta.label} · Feels {Math.round(weather.feelsLike)}
                    {weather.unitSymbol}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-sky-300" />
                    {weather.humidity}%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5 text-white/65" />
                    {Math.round(weather.windSpeed)}
                  </span>
                </p>
              </div>
              <button
                onClick={() => setExpanded(false)}
                className="p-3 rounded-2xl glass-pill text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h4 className="text-xs font-semibold uppercase tracking-wider text-white/60 mb-3">
              Next 12 Hours
            </h4>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2">
              {weather.hourly.slice(0, 12).map((h) => {
                const hour = new Date(h.time).toLocaleTimeString(undefined, { hour: "numeric" });
                const meta = weatherCodeToMeta(h.weatherCode, true);
                return (
                  <div
                    key={h.time}
                    className="min-w-[74px] flex flex-col items-center p-3 rounded-2xl glass-card"
                  >
                    <span className="text-xs text-white/65">{hour}</span>
                    <span className="text-2xl my-1.5">{meta.emoji}</span>
                    <span className="text-sm font-bold text-white">
                      {Math.round(h.temperature)}°
                    </span>
                    <span className="text-[11px] text-sky-300 mt-0.5">{h.precipProb}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
