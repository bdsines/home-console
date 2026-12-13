import { useEffect, useRef, useState } from "react";
import {
  Loader2,
  Mic,
  Send,
  Settings,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "../api";
import type { AssistantAction } from "../types";

interface Message {
  id: string;
  role: "user" | "assistant";
  text: string;
  actionNotes?: string[];
}

interface Props {
  assistantName: string;
  hasApiKey: boolean;
  voiceEnabled: boolean;
  contextSummary: string;
  initialPrompt?: string | null;
  autoStartVoice?: boolean;
  onExecuteActions: (actions: AssistantAction[]) => Promise<string[]>;
  onOpenSettings: () => void;
  onClose: () => void;
}

const SUGGESTIONS = [
  "What's on our calendar today?",
  "Set a 10 min pasta timer",
  "Do we need jackets today?",
  "Quick 20-min family dinner idea",
];

function speakFallback(text: string) {
  try {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.0;
    utter.pitch = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => v.lang.startsWith("en") && /premium|enhanced|siri|zoe|ava|daniel/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith("en") && /samantha|allison|google/i.test(v.name)) ||
      voices.find((v) => v.lang.startsWith("en"));
    if (preferred) utter.voice = preferred;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore TTS failures
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function encodeWavBlob(chunks: Float32Array[], sampleRate: number): Blob {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  const buffer = new ArrayBuffer(44 + totalLen * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalLen * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalLen * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const s = Math.max(-1, Math.min(1, chunk[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export function AssistantDrawer({
  assistantName,
  hasApiKey,
  voiceEnabled,
  contextSummary,
  initialPrompt,
  autoStartVoice = false,
  onExecuteActions,
  onOpenSettings,
  onClose,
}: Props) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      text: `Hi! I'm ${assistantName}. Tap the mic or type to ask about your calendar, weather, timers, tasks, or anything in the kitchen.`,
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [muted, setMuted] = useState(!voiceEnabled);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const speechRecRef = useRef<any>(null);
  const speechSilenceTimerRef = useRef<number | null>(null);
  const wavCtxRef = useRef<AudioContext | null>(null);
  const wavChunksRef = useRef<Float32Array[]>([]);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoHandledRef = useRef(false);

  const stopPlayback = () => {
    try {
      window.speechSynthesis?.cancel();
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    } catch {
      // ignore
    }
  };

  const clearVad = () => {
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (speechSilenceTimerRef.current) {
      window.clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }
    if (vadCtxRef.current) {
      void vadCtxRef.current.close().catch(() => {});
      vadCtxRef.current = null;
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    return () => {
      stopPlayback();
      clearVad();
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      void wavCtxRef.current?.close();
    };
  }, []);

  const playReplyAudio = (replyText: string, audioDataUrl?: string | null) => {
    if (muted || !replyText) return;
    stopPlayback();
    if (audioDataUrl) {
      try {
        const audio = new Audio(audioDataUrl);
        audioPlayerRef.current = audio;
        audio.onerror = () => speakFallback(replyText);
        void audio.play().catch(() => speakFallback(replyText));
        return;
      } catch {
        // fall through
      }
    }
    speakFallback(replyText);
  };

  const sendToGemini = async (opts: {
    prompt?: string;
    audioBase64?: string;
    audioMime?: string;
    userBubbleText: string;
  }) => {
    setBusy(true);
    setVoiceStatus(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: opts.userBubbleText },
    ]);

    try {
      const res = await api.askAssistant({
        prompt: opts.prompt,
        audioBase64: opts.audioBase64,
        audioMime: opts.audioMime,
        contextSummary,
        wantVoice: !muted,
      });

      const actionNotes =
        res.actions.length > 0 ? await onExecuteActions(res.actions) : [];

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          actionNotes,
        },
      ]);

      playReplyAudio(res.reply, res.audioDataUrl);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: String(e),
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const handleSendText = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || busy) return;
    if (!override) setInput("");
    await sendToGemini({ prompt: text, userBubbleText: text });
  };

  // Automatic silence detector (VAD): stops recording ~1.4s after user finishes speaking
  const attachSilenceAutoStop = (stream: MediaStream, onDone: () => void) => {
    clearVad();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      vadCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);

      const data = new Float32Array(analyser.fftSize);
      const startedAt = Date.now();
      let hasSpoken = false;
      let lastSpeechAt = Date.now();

      vadTimerRef.current = window.setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) sumSq += data[i] * data[i];
        const rms = Math.sqrt(sumSq / data.length);
        const nowTs = Date.now();

        if (rms > 0.018) {
          hasSpoken = true;
          lastSpeechAt = nowTs;
        }

        // Auto-stop 1.4s after speech pauses, or after 6s of total silence
        if (hasSpoken && nowTs - lastSpeechAt >= 1400) {
          clearVad();
          onDone();
        } else if (!hasSpoken && nowTs - startedAt >= 6000) {
          clearVad();
          onDone();
        }
      }, 120);
    } catch {
      // If AnalyserNode fails, manual Stop still works
    }
  };

  const stopVoice = async () => {
    clearVad();
    setRecording(false);
    setVoiceStatus("Processing voice…");

    if (speechRecRef.current) {
      try {
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      return;
    }

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
      return;
    }

    if (wavCtxRef.current) {
      const sampleRate = wavCtxRef.current.sampleRate;
      await wavCtxRef.current.close().catch(() => {});
      wavCtxRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const wavBlob = encodeWavBlob(wavChunksRef.current, sampleRate);
      wavChunksRef.current = [];
      if (wavBlob.size < 1000) {
        setVoiceStatus("Didn't hear anything — tap the mic and speak.");
        return;
      }
      const b64 = await blobToBase64(wavBlob);
      await sendToGemini({
        audioBase64: b64,
        audioMime: "audio/wav",
        userBubbleText: "🎤 Voice request",
      });
    }
  };

  const startVoice = async () => {
    if (busy) return;
    setVoiceStatus(null);
    stopPlayback();

    // 1. Try native Web Speech API first (fast, live transcript, auto-submits after 1.4s pause)
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const rec: any = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = "en-US";
        let finalTranscript = "";
        let latestTranscript = "";
        let submitted = false;

        const finishSpeech = () => {
          if (submitted) return;
          submitted = true;
          clearVad();
          setRecording(false);
          try {
            rec.stop();
          } catch {
            // ignore
          }
          speechRecRef.current = null;
          const spoken = (finalTranscript || latestTranscript).trim();
          if (spoken) {
            void sendToGemini({ prompt: spoken, userBubbleText: `🎤 ${spoken}` });
          } else {
            setVoiceStatus("Didn't hear anything — tap the mic to try again.");
          }
        };

        rec.onstart = () => {
          setRecording(true);
          setVoiceStatus("Listening… just speak, I'll reply when you pause");
          speechSilenceTimerRef.current = window.setTimeout(finishSpeech, 6500);
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rec.onresult = (event: any) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const t = event.results[i][0]?.transcript || "";
            if (event.results[i].isFinal) finalTranscript += `${t} `;
            else interim += t;
          }
          latestTranscript = (finalTranscript + interim).trim();
          if (latestTranscript) {
            setVoiceStatus(`"${latestTranscript}"`);
            if (speechSilenceTimerRef.current) {
              window.clearTimeout(speechSilenceTimerRef.current);
            }
            speechSilenceTimerRef.current = window.setTimeout(finishSpeech, 1400);
          }
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rec.onerror = (ev: any) => {
          if (submitted) return;
          clearVad();
          setRecording(false);
          speechRecRef.current = null;
          setVoiceStatus(`Speech error (${ev?.error || "unavailable"}). Try typing below.`);
        };
        rec.onend = () => {
          if (!submitted) finishSpeech();
        };
        speechRecRef.current = rec;
        rec.start();
        return;
      } catch {
        // Fall through to MediaRecorder / WebAudio
      }
    }

    // 2. Fallback: MediaRecorder with automatic silence detection -> Gemini 2.5 Flash
    if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          clearVad();
          stream.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
          const actualMime = recorder.mimeType || mimeType || "audio/mp4";
          const blob = new Blob(chunksRef.current, { type: actualMime });
          if (blob.size < 400) {
            setVoiceStatus("Didn't hear anything — tap the mic and speak.");
            return;
          }
          const b64 = await blobToBase64(blob);
          await sendToGemini({
            audioBase64: b64,
            audioMime: actualMime.split(";")[0],
            userBubbleText: "🎤 Voice request",
          });
        };
        recorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        setVoiceStatus("Listening… just speak, I'll reply when you pause");
        attachSilenceAutoStop(stream, () => void stopVoice());
        return;
      } catch (err) {
        setVoiceStatus(`Mic permission needed (${String(err)}).`);
        return;
      }
    }

    // 3. Fallback: Web Audio API WAV recorder with automatic silence detection
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        wavCtxRef.current = ctx;
        wavChunksRef.current = [];
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (e) => {
          const data = e.inputBuffer.getChannelData(0);
          wavChunksRef.current.push(new Float32Array(data));
        };
        src.connect(proc);
        proc.connect(ctx.destination);
        setRecording(true);
        setVoiceStatus("Listening… just speak, I'll reply when you pause");
        attachSilenceAutoStop(stream, () => void stopVoice());
        return;
      } catch (err) {
        setVoiceStatus(`Mic unavailable (${String(err)}).`);
        return;
      }
    }

    setVoiceStatus(
      "Microphone API is blocked in this WebView — check System Settings › Privacy › Microphone, or type below."
    );
  };

  useEffect(() => {
    if (autoHandledRef.current || !hasApiKey) return;
    autoHandledRef.current = true;
    if (initialPrompt && initialPrompt.trim().length > 0) {
      void sendToGemini({
        prompt: initialPrompt.trim(),
        userBubbleText: `🎤 ${initialPrompt.trim()}`,
      });
    } else if (autoStartVoice) {
      void startVoice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasApiKey, initialPrompt, autoStartVoice]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-[84vh] flex flex-col bg-slate-900 border border-slate-700/80 rounded-3xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-violet-500/20 text-violet-300 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">{assistantName}</h2>
              <p className="text-[11px] text-slate-400">Powered by Gemini · Natural Voice &amp; Actions</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setMuted((m) => {
                  if (!m) stopPlayback();
                  return !m;
                });
              }}
              className="p-2.5 rounded-2xl bg-slate-800 text-slate-200 hover:bg-slate-700"
              title={muted ? "Unmute Voice Replies" : "Mute Voice Replies"}
            >
              {muted ? (
                <VolumeX className="w-5 h-5 text-slate-400" />
              ) : (
                <Volume2 className="w-5 h-5 text-violet-300" />
              )}
            </button>
            <button
              onClick={onClose}
              className="p-2.5 rounded-2xl bg-slate-800 text-slate-300 hover:bg-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Setup prompt if no Gemini key yet */}
        {!hasApiKey ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-4">
            <div className="w-16 h-16 rounded-3xl bg-violet-500/15 border border-violet-500/30 text-violet-300 flex items-center justify-center">
              <Sparkles className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-100">Add Your Free Gemini API Key</h3>
              <p className="text-sm text-slate-400 mt-1 max-w-md">
                Get a free Gemini API key at <strong>aistudio.google.com/apikey</strong> (no billing required) and paste it in <strong>Settings › AI Assistant</strong>. Your key stays stored only on this iPad.
              </p>
            </div>
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-violet-500 hover:bg-violet-400 text-white font-semibold text-sm"
            >
              <Settings className="w-4 h-4" /> Open AI Settings
            </button>
          </div>
        ) : (
          <>
            {/* Chat Transcript */}
            <div className="flex-1 overflow-y-auto no-scrollbar p-5 space-y-3">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[84%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-violet-500 text-white font-medium"
                        : "bg-slate-950/80 border border-slate-800 text-slate-100"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.actionNotes && m.actionNotes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {m.actionNotes.map((note, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold"
                          >
                            ✓ {note}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {busy && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-950/80 border border-slate-800 text-slate-300 text-sm">
                    <Loader2 className="w-4 h-4 animate-spin text-violet-400" />
                    Thinking…
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Quick Suggestions */}
            <div className="px-5 pb-2 flex gap-2 overflow-x-auto no-scrollbar">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => void handleSendText(s)}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs font-medium whitespace-nowrap shrink-0 transition"
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Voice + Text Controls */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/60 space-y-2">
              {voiceStatus && (
                <div className="text-center text-xs font-medium text-violet-300">{voiceStatus}</div>
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={recording ? () => void stopVoice() : () => void startVoice()}
                  disabled={busy}
                  className={`p-3.5 rounded-2xl font-semibold transition active:scale-95 shrink-0 ${
                    recording
                      ? "bg-rose-500 text-white animate-pulse"
                      : "bg-violet-500 hover:bg-violet-400 text-white"
                  }`}
                  title={recording ? "Stop Recording" : "Tap to Speak"}
                >
                  {recording ? <Square className="w-5 h-5 fill-white" /> : <Mic className="w-5 h-5" />}
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void handleSendText()}
                  placeholder={`Ask ${assistantName} anything or tap the mic…`}
                  className="flex-1 px-4 py-3 rounded-2xl bg-slate-900 border border-slate-800 text-slate-100 text-sm focus:outline-none focus:border-violet-500"
                />
                <button
                  onClick={() => void handleSendText()}
                  disabled={busy || !input.trim()}
                  className="p-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-100 disabled:opacity-40 active:scale-95 shrink-0"
                  aria-label="Send"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
