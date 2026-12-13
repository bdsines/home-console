import { useEffect, useState } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, ImagePlus, Maximize2 } from "lucide-react";
import { api } from "../api";
import type { CachedPhoto } from "../types";

interface Props {
  photos: CachedPhoto[];
  intervalSec: number;
  connected: boolean;
  onOpenPicker: () => void;
  onEnterFullscreen: () => void;
  fullscreen?: boolean;
  onExitFullscreen?: () => void;
  overlayClock?: string;
  overlayWeather?: string;
  overlayNextEvent?: string;
}

export function PhotoFrame({
  photos,
  intervalSec,
  connected,
  onOpenPicker,
  onEnterFullscreen,
  fullscreen = false,
  onExitFullscreen,
  overlayClock,
  overlayWeather,
  overlayNextEvent,
}: Props) {
  const [index, setIndex] = useState(0);
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    if (photos.length === 0) {
      setDataUrl(null);
      return;
    }
    const safeIdx = index % photos.length;
    let cancelled = false;
    api
      .getPhotoDataUrl(photos[safeIdx].filename)
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [photos, index]);

  useEffect(() => {
    if (photos.length <= 1) return;
    const ms = Math.max(5, intervalSec) * 1000;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % photos.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [photos.length, intervalSec]);

  const currentPhoto = photos.length > 0 ? photos[index % photos.length] : null;
  const dateLabel = currentPhoto?.createdTime
    ? new Date(currentPhoto.createdTime).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  if (fullscreen) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black flex items-center justify-center cursor-pointer"
        onClick={onExitFullscreen}
      >
        {dataUrl ? (
          <>
            <img
              src={dataUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110"
            />
            <img
              src={dataUrl}
              alt="Family memory"
              className="relative z-10 max-w-full max-h-full object-contain transition-opacity duration-700"
            />
          </>
        ) : (
          <div className="text-slate-400 text-lg">No photos cached yet — tap anywhere to return</div>
        )}

        <div className="absolute inset-x-0 bottom-0 z-20 p-6 sm:p-8 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex items-end justify-between gap-6">
          <div className="min-w-0 space-y-3">
            {overlayClock && (
              <div className="text-6xl font-bold tracking-tight text-white drop-shadow-lg tabular-nums">
                {overlayClock}
              </div>
            )}
            {overlayNextEvent && (
              <div className="inline-flex items-center gap-3 px-4 py-3 rounded-2xl bg-slate-950/80 border border-amber-400/50 backdrop-blur-md shadow-2xl max-w-xl">
                <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
                  <CalendarClock className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                    Up Next
                  </div>
                  <div className="text-lg sm:text-xl font-semibold text-white leading-snug truncate">
                    {overlayNextEvent}
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="text-right shrink-0">
            {overlayWeather && (
              <div className="text-3xl font-semibold text-white drop-shadow-lg">
                {overlayWeather}
              </div>
            )}
            {dateLabel && <div className="text-xs text-white/75 mt-1">{dateLabel}</div>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className="relative flex-1 min-h-0 bg-slate-900/75 border border-slate-800/80 rounded-3xl overflow-hidden flex flex-col">
      {photos.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-3">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/25 text-amber-400 flex items-center justify-center">
            <ImagePlus className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-100">Family Photo Frame</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-xs">
              {connected
                ? "Pick family photos from Google Photos — they'll be cached right on the iPad for instant offline slideshows."
                : "Connect your Google account in Settings, then pick photos from Google Photos."}
            </p>
          </div>
          <button
            onClick={onOpenPicker}
            className="mt-1 inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm transition active:scale-95"
          >
            <ImagePlus className="w-4 h-4" />
            Pick Photos
          </button>
        </div>
      ) : (
        <div className="relative flex-1 bg-slate-950 overflow-hidden group">
          {dataUrl && (
            <>
              <img
                src={dataUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover blur-xl opacity-30 scale-110"
              />
              <img
                src={dataUrl}
                alt="Family photo"
                onClick={onEnterFullscreen}
                className="relative z-10 w-full h-full object-contain cursor-pointer transition-opacity duration-700"
              />
            </>
          )}

          {/* Top-right floating controls */}
          <div className="absolute top-3 right-3 z-20 flex items-center gap-2">
            <button
              onClick={onOpenPicker}
              className="p-2.5 rounded-2xl bg-slate-950/70 hover:bg-slate-900 text-amber-300 border border-white/10 backdrop-blur-md active:scale-95"
              title="Add photos from Google Photos"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
            <button
              onClick={onEnterFullscreen}
              className="p-2.5 rounded-2xl bg-slate-950/70 hover:bg-slate-900 text-white border border-white/10 backdrop-blur-md active:scale-95"
              title="Fullscreen Photo Frame"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          {/* Left / Right tap navigation */}
          {photos.length > 1 && (
            <>
              <button
                onClick={() => setIndex((i) => (i - 1 + photos.length) % photos.length)}
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/55 text-white/80 hover:text-white border border-white/10 backdrop-blur-sm active:scale-90"
                aria-label="Previous photo"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                onClick={() => setIndex((i) => (i + 1) % photos.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-slate-950/55 text-white/80 hover:text-white border border-white/10 backdrop-blur-sm active:scale-90"
                aria-label="Next photo"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Bottom caption */}
          <div className="absolute inset-x-0 bottom-0 z-20 px-4 py-2.5 bg-gradient-to-t from-black/75 to-transparent flex items-center justify-between text-xs text-white/85">
            <span>{dateLabel ?? "Family Memory"}</span>
            <span className="text-white/60">
              {(index % photos.length) + 1} / {photos.length}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
