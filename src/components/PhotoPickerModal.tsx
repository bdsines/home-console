import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "../api";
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
  const [importedCount, setImportedCount] = useState(0);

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

  useEffect(() => {
    if (status !== "waiting" || !session) return;
    let cancelled = false;

    const timer = window.setInterval(async () => {
      try {
        const updated = await api.pollPhotoPickerSession(session.id);
        if (cancelled) return;
        if (updated.mediaItemsSet) {
          window.clearInterval(timer);
          setStatus("importing");
          const photos = await api.importPickedPhotos(session.id);
          if (cancelled) return;
          setImportedCount(photos.length);
          setStatus("done");
          onImported(photos);
        }
      } catch {
        // Keep polling on transient hiccups
      }
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [status, session, onImported]);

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
            <button
              onClick={() => api.openExternalUrl(session.pickerUri)}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-sm font-medium transition"
            >
              <ExternalLink className="w-4 h-4" />
              Open Picker on this iPad
            </button>
          </div>
        )}

        {status === "importing" && (
          <div className="py-12 flex flex-col items-center gap-3 text-slate-300">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <p className="text-sm">Downloading & caching your selected photos locally…</p>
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
