import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { api } from "../api";
import { QRCodeSVG } from "qrcode.react";
import type { CachedPhoto, PickerSession } from "../types";

interface Props {
  onClose: () => void;
  onImported: (photos: CachedPhoto[]) => void;
}

export function PhotoPickerModal({ onClose, onImported }: Props) {
  const [session, setSession] = useState<PickerSession | null>(null);
  const [status, setStatus] = useState<"creating" | "waiting" | "importing" | "done" | "error">(
    "creating"
  );
  const [error, setError] = useState<string | null>(null);
  const [pollNote, setPollNote] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState(0);

  const onImportedRef = useRef(onImported);
  onImportedRef.current = onImported;
  const importingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api
      .createPhotoPickerSession()
      .then((s) => {
        if (cancelled) return;
        setSession(s);
        setStatus("waiting");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err));
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const checkAndImport = useCallback(async (sessionId: string, manual = false) => {
    if (importingRef.current) return;
    try {
      const updated = await api.pollPhotoPickerSession(sessionId);
      setPollNote(null);
      if (updated.mediaItemsSet || manual) {
        if (!updated.mediaItemsSet && manual) {
          setPollNote("Google hasn't marked selection as finished yet — tap Done in Google Photos first.");
          return;
        }
        importingRef.current = true;
        setStatus("importing");
        try {
          const photos = await api.importPickedPhotos(sessionId);
          setImportedCount(photos.length);
          setStatus("done");
          onImportedRef.current(photos);
        } catch (err) {
          importingRef.current = false;
          setError(String(err));
          setStatus("error");
        }
      }
    } catch (err) {
      if (manual) {
        setPollNote(String(err));
      }
    }
  }, []);

  const sessionId = session?.id;
  useEffect(() => {
    if (status !== "waiting" || !sessionId) return;

    const timer = window.setInterval(() => {
      void checkAndImport(sessionId, false);
    }, 3000);

    return () => {
      window.clearInterval(timer);
    };
  }, [status, sessionId, checkAndImport]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-slate-900 border border-slate-700/80 rounded-3xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-slate-100">Pick Family Photos</h3>
          <button
            onClick={onClose}
            className="p-2.5 rounded-2xl bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {status === "creating" && (
          <div className="py-12 flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <p className="text-sm">Starting Google Photos Picker session…</p>
          </div>
        )}

        {status === "error" && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm">
            {error}
          </div>
        )}

        {status === "waiting" && session && (
          <div className="flex flex-col items-center text-center gap-4">
            <p className="text-sm text-slate-300">
              Scan this QR code with your phone to pick photos from Google Photos, or open directly on this iPad.
            </p>
            <div className="p-4 bg-white rounded-3xl shadow-lg">
              <QRCodeSVG value={session.pickerUri} size={220} />
            </div>
            <div className="flex items-center gap-2 text-xs text-amber-300">
              <Loader2 className="w-4 h-4 animate-spin" />
              Waiting for you to tap Done in Google Photos…
            </div>
            {pollNote && (
              <p className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/25 px-3 py-2 rounded-xl">
                {pollNote}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => void checkAndImport(session.id, true)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-semibold transition active:scale-95"
              >
                <RefreshCw className="w-4 h-4" />
                I&apos;m Done — Import Now
              </button>
              <button
                onClick={() => api.openExternalUrl(session.pickerUri)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition"
              >
                <ExternalLink className="w-4 h-4" />
                Open on iPad
              </button>
            </div>
          </div>
        )}

        {status === "importing" && (
          <div className="py-12 flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <p className="text-sm">Downloading &amp; caching your selected photos locally…</p>
          </div>
        )}

        {status === "done" && (
          <div className="py-10 flex flex-col items-center gap-3 text-center">
            <CheckCircle2 className="w-12 h-12 text-emerald-400" />
            <h4 className="text-lg font-semibold text-slate-100">Photos Cached!</h4>
            <p className="text-sm text-slate-400">
              {importedCount} total family photos ready for offline slideshows.
            </p>
            <button
              onClick={onClose}
              className="mt-2 px-6 py-3 rounded-2xl bg-emerald-500 text-slate-950 font-semibold text-sm"
            >
              Back to Dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
