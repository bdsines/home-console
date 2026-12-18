import type { ThemeConfig } from "../utils/themes";

interface Props {
  theme: ThemeConfig;
}

const PARTICLES = [
  { left: "6%", delay: "0s", dur: "14s", size: "text-xs" },
  { left: "18%", delay: "3s", dur: "18s", size: "text-sm" },
  { left: "31%", delay: "6s", dur: "15s", size: "text-xs" },
  { left: "46%", delay: "1.5s", dur: "20s", size: "text-sm" },
  { left: "62%", delay: "4.5s", dur: "16s", size: "text-xs" },
  { left: "77%", delay: "2s", dur: "19s", size: "text-sm" },
  { left: "91%", delay: "7s", dur: "15s", size: "text-xs" },
];

export function ThemeAmbient({ theme }: Props) {
  const glyph =
    theme.ambient === "snow"
      ? "❄"
      : theme.ambient === "sparkles"
      ? "✦"
      : theme.ambient === "leaves"
      ? "🍂"
      : theme.ambient === "kites"
      ? "🪁"
      : theme.ambient === "marigold"
      ? "✿"
      : null;

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Liquid Glass drifting light orbs behind translucent panels */}
      <div
        className="liquid-orb-1 absolute -top-24 -left-20 w-[420px] h-[420px] rounded-full blur-3xl opacity-75"
        style={{
          background: `radial-gradient(circle, ${theme.orbPrimary}, transparent 68%)`,
        }}
      />
      <div
        className="liquid-orb-2 absolute -bottom-28 -right-20 w-[460px] h-[460px] rounded-full blur-3xl opacity-70"
        style={{
          background: `radial-gradient(circle, ${theme.orbSecondary}, transparent 68%)`,
        }}
      />

      {/* Subtle top-edge ambient glow */}
      {theme.topGlow && (
        <div
          className="absolute -top-24 inset-x-0 h-56 blur-3xl opacity-80"
          style={{
            background: `radial-gradient(ellipse at 50% 0%, ${theme.topGlow}, transparent 70%)`,
          }}
        />
      )}

      {/* Festive holiday string lights along top edge for Christmas */}
      {theme.id === "christmas" && (
        <div className="absolute top-0 inset-x-0 flex justify-around px-6 pt-1 opacity-75">
          {[
            "bg-red-500 shadow-red-500/80",
            "bg-amber-300 shadow-amber-300/80",
            "bg-emerald-400 shadow-emerald-400/80",
            "bg-sky-300 shadow-sky-300/80",
            "bg-rose-500 shadow-rose-500/80",
            "bg-yellow-300 shadow-yellow-300/80",
            "bg-emerald-400 shadow-emerald-400/80",
            "bg-red-500 shadow-red-500/80",
            "bg-amber-300 shadow-amber-300/80",
            "bg-sky-300 shadow-sky-300/80",
            "bg-rose-500 shadow-rose-500/80",
            "bg-emerald-400 shadow-emerald-400/80",
          ].map((cls, i) => (
            <span
              key={i}
              className={`w-2 h-2 rounded-full shadow-[0_0_12px_3px] ${cls}`}
            />
          ))}
        </div>
      )}

      {/* Subtle summer sun glow */}
      {theme.ambient === "sun" && (
        <div
          className="absolute -top-20 -right-20 w-80 h-80 rounded-full blur-3xl opacity-35"
          style={{
            background: "radial-gradient(circle, rgba(250,204,21,0.55), transparent 70%)",
          }}
        />
      )}

      {/* Gentle low-opacity CSS-only drifting accents */}
      {glyph &&
        PARTICLES.map((p, i) => (
          <span
            key={i}
            className={`absolute -top-6 select-none opacity-25 ${p.size} ${
              theme.ambient === "sparkles" || theme.ambient === "marigold"
                ? "text-amber-300"
                : theme.ambient === "snow"
                ? "text-sky-100"
                : ""
            } theme-drift`}
            style={{
              left: p.left,
              animationDelay: p.delay,
              animationDuration: p.dur,
            }}
          >
            {glyph}
          </span>
        ))}
    </div>
  );
}
