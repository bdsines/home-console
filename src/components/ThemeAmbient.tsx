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
  if (theme.ambient === "none" && !theme.topGlow) return null;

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
      {/* Subtle top-edge festive glow */}
      {theme.topGlow && (
        <div
          className="absolute -top-24 inset-x-0 h-56 blur-3xl opacity-80"
          style={{
            background: `radial-gradient(ellipse at 50% 0%, ${theme.topGlow}, transparent 70%)`,
          }}
        />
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
