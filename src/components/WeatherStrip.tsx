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
      <div className="bg-slate-900/75 border border-slate-800/80 rounded-3xl p-4 flex items-center justify-center text-sm text-slate-400">
        {loading ? "Loading weather…" : "Weather unavailable"}
      </div>
    );
  }

  const currentMeta = weatherCodeToMeta(weather.weatherCode, weather.isDay);

  return (
    <>
      <button
        onClick={() => setExpanded(true)}
        className="w-full text-left bg-slate-900/75 hover:bg-slate-900 border border-slate-800/80 rounded-3xl p-4 transition active:scale-[0.99]"
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <span className="text-3xl leading-none">{currentMeta.emoji}</span>
            <div>
              <div className="text-2xl font-bold leading-none text-slate-100">
                {Math.round(weather.currentTemp)}
                {weather.unitSymbol}
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {cityName} · {currentMeta.label}
              </div>
            </div>
          </div>
          <div className="text-right text-xs text-slate-400 space-y-0.5">
            <div>
              Feels {Math.round(weather.feelsLike)}
              {weather.unitSymbol}
            </div>
            <div className="inline-flex items-center gap-2 justify-end">
              <span className="inline-flex items-center gap-0.5">
                <Droplets className="w-3 h-3 text-sky-400" />
                {weather.humidity}%
              </span>
              <span className="inline-flex items-center gap-0.5">
                <Wind className="w-3 h-3 text-slate-400" />
                {Math.round(weather.windSpeed)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1.5 pt-2.5 border-t border-slate-800/70">
          {weather.daily.map((d, idx) => {
            const meta = weatherCodeToMeta(d.weatherCode, true);
            return (
              <div
                key={d.date}
                className="flex flex-col items-center py-1.5 px-1 rounded-2xl bg-slate-950/50"
              >
                <span className="text-[11px] font-medium text-slate-400">
                  {shortDay(d.date, idx)}
                </span>
                <span className="text-lg my-0.5">{meta.emoji}</span>
                <span className="text-xs font-semibold text-slate-100">
                  {Math.round(d.tempMax)}°{" "}
                  <span className="text-slate-500 font-normal">{Math.round(d.tempMin)}°</span>
                </span>
                {d.precipProbMax > 15 && (
                  <span className="text-[10px] text-sky-400 font-medium">{d.precipProbMax}%</span>
                )}
              </div>
            );
          })}
        </div>
      </button>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-6"
          onClick={() => setExpanded(false)}
        >
          <div
            className="w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-3xl p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <div>
                <h3 className="text-2xl font-bold text-slate-100">{cityName}</h3>
                <p className="text-sm text-slate-400">
                  {currentMeta.label} · Feels like {Math.round(weather.feelsLike)}
                  {weather.unitSymbol}
                </p>
              </div>
              <button
                onClick={() => setExpanded(false)}
                className="p-3 rounded-2xl bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Next 12 Hours
            </h4>
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-2">
              {weather.hourly.slice(0, 12).map((h) => {
                const hour = new Date(h.time).toLocaleTimeString(undefined, { hour: "numeric" });
                const meta = weatherCodeToMeta(h.weatherCode, true);
                return (
                  <div
                    key={h.time}
                    className="min-w-[74px] flex flex-col items-center p-3 rounded-2xl bg-slate-950/70 border border-slate-800"
                  >
                    <span className="text-xs text-slate-400">{hour}</span>
                    <span className="text-2xl my-1.5">{meta.emoji}</span>
                    <span className="text-sm font-bold text-slate-100">
                      {Math.round(h.temperature)}°
                    </span>
                    <span className="text-[11px] text-sky-400 mt-0.5">{h.precipProb}%</span>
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
