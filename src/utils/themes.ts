import type { ThemeId } from "../types";

export type ConcreteThemeId = Exclude<ThemeId, "auto">;

export interface ThemeConfig {
  id: ConcreteThemeId;
  name: string;
  emoji: string;
  greeting?: string;
  swatch: string; // CSS gradient for Settings preview pill
  bgStyle: string; // Full-screen background CSS gradient
  topGlow?: string; // Subtle top-edge ambient glow color
  orbPrimary: string; // Ambient liquid light orb color 1
  orbSecondary: string; // Ambient liquid light orb color 2
  accentText: string; // Tailwind text color for family subtitle/badge
  ambient: "none" | "snow" | "sparkles" | "leaves" | "sun" | "kites" | "marigold";
}

export const THEMES: Record<ConcreteThemeId, ThemeConfig> = {
  default: {
    id: "default",
    name: "Liquid Glass",
    emoji: "🫧",
    swatch: "linear-gradient(135deg, #0ea5e9 0%, #3b82f6 50%, #6366f1 100%)",
    bgStyle:
      "radial-gradient(circle at 14% 16%, rgba(56, 189, 248, 0.32), transparent 44%), radial-gradient(circle at 86% 18%, rgba(139, 92, 246, 0.28), transparent 46%), radial-gradient(circle at 60% 88%, rgba(14, 165, 233, 0.24), transparent 48%), linear-gradient(145deg, #071226 0%, #0d1b36 48%, #091124 100%)",
    topGlow: "rgba(125, 211, 252, 0.32)",
    orbPrimary: "rgba(56, 189, 248, 0.34)",
    orbSecondary: "rgba(167, 139, 250, 0.28)",
    accentText: "text-sky-300",
    ambient: "none",
  },
  christmas: {
    id: "christmas",
    name: "Christmas",
    emoji: "🎄",
    greeting: "Happy Holidays",
    swatch: "linear-gradient(135deg, #15803d 0%, #b91c1c 55%, #f59e0b 100%)",
    bgStyle:
      "radial-gradient(circle at 12% 18%, rgba(220, 38, 38, 0.36), transparent 46%), radial-gradient(circle at 88% 14%, rgba(251, 191, 36, 0.26), transparent 42%), radial-gradient(circle at 80% 88%, rgba(185, 28, 28, 0.30), transparent 48%), linear-gradient(145deg, #063b2a 0%, #0d2b22 45%, #450a14 100%)",
    topGlow: "rgba(251, 191, 36, 0.35)",
    orbPrimary: "rgba(220, 38, 38, 0.30)",
    orbSecondary: "rgba(16, 185, 129, 0.26)",
    accentText: "text-amber-300",
    ambient: "snow",
  },
  diwali: {
    id: "diwali",
    name: "Diwali",
    emoji: "🪔",
    greeting: "Happy Diwali",
    swatch: "linear-gradient(135deg, #312e81, #92400e)",
    bgStyle:
      "radial-gradient(circle at 18% 20%, rgba(251, 191, 36, 0.30), transparent 44%), radial-gradient(circle at 84% 78%, rgba(236, 72, 153, 0.26), transparent 46%), linear-gradient(145deg, #1e1b4b 0%, #3b1340 52%, #451a03 100%)",
    topGlow: "rgba(251, 191, 36, 0.34)",
    orbPrimary: "rgba(251, 191, 36, 0.30)",
    orbSecondary: "rgba(192, 132, 252, 0.26)",
    accentText: "text-amber-300",
    ambient: "sparkles",
  },
  fall: {
    id: "fall",
    name: "Fall",
    emoji: "🍂",
    greeting: "Happy Fall",
    swatch: "linear-gradient(135deg, #431407, #9a3412)",
    bgStyle:
      "radial-gradient(circle at 18% 18%, rgba(249, 115, 22, 0.28), transparent 45%), radial-gradient(circle at 82% 82%, rgba(217, 119, 6, 0.25), transparent 46%), linear-gradient(145deg, #1c1008 0%, #33160a 52%, #1f120a 100%)",
    topGlow: "rgba(249, 115, 22, 0.25)",
    orbPrimary: "rgba(249, 115, 22, 0.28)",
    orbSecondary: "rgba(245, 158, 11, 0.22)",
    accentText: "text-orange-300",
    ambient: "leaves",
  },
  winter: {
    id: "winter",
    name: "Winter",
    emoji: "❄️",
    greeting: "Winter",
    swatch: "linear-gradient(135deg, #0c4a6e, #1e293b)",
    bgStyle:
      "radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.32), transparent 46%), radial-gradient(circle at 82% 80%, rgba(129, 140, 248, 0.26), transparent 48%), linear-gradient(145deg, #071929 0%, #0f2942 50%, #081524 100%)",
    topGlow: "rgba(56, 189, 248, 0.28)",
    orbPrimary: "rgba(56, 189, 248, 0.30)",
    orbSecondary: "rgba(186, 230, 253, 0.22)",
    accentText: "text-sky-300",
    ambient: "snow",
  },
  summer: {
    id: "summer",
    name: "Summer",
    emoji: "☀️",
    greeting: "Summer",
    swatch: "linear-gradient(135deg, #0f766e, #d97706)",
    bgStyle:
      "radial-gradient(circle at 85% 15%, rgba(250, 204, 21, 0.30), transparent 44%), radial-gradient(circle at 18% 82%, rgba(20, 184, 166, 0.32), transparent 46%), linear-gradient(145deg, #042f2e 0%, #0c3b47 55%, #2b2109 100%)",
    topGlow: "rgba(250, 204, 21, 0.28)",
    orbPrimary: "rgba(45, 212, 191, 0.30)",
    orbSecondary: "rgba(250, 204, 21, 0.26)",
    accentText: "text-yellow-300",
    ambient: "sun",
  },
  thanksgiving: {
    id: "thanksgiving",
    name: "Thanksgiving",
    emoji: "🦃",
    greeting: "Happy Thanksgiving",
    swatch: "linear-gradient(135deg, #78350f, #7c2d12)",
    bgStyle:
      "radial-gradient(circle at 16% 20%, rgba(245, 158, 11, 0.30), transparent 45%), radial-gradient(circle at 84% 80%, rgba(194, 65, 12, 0.28), transparent 46%), linear-gradient(145deg, #271306 0%, #421c08 50%, #261209 100%)",
    topGlow: "rgba(245, 158, 11, 0.28)",
    orbPrimary: "rgba(245, 158, 11, 0.28)",
    orbSecondary: "rgba(234, 88, 12, 0.24)",
    accentText: "text-amber-300",
    ambient: "leaves",
  },
  dasara: {
    id: "dasara",
    name: "Dasara",
    emoji: "🌺",
    greeting: "Happy Dasara",
    swatch: "linear-gradient(135deg, #581c87, #ea580c)",
    bgStyle:
      "radial-gradient(circle at 18% 20%, rgba(251, 146, 60, 0.30), transparent 44%), radial-gradient(circle at 82% 78%, rgba(192, 38, 211, 0.28), transparent 46%), linear-gradient(145deg, #240d3b 0%, #43143d 52%, #4a1d06 100%)",
    topGlow: "rgba(251, 146, 60, 0.32)",
    orbPrimary: "rgba(251, 146, 60, 0.28)",
    orbSecondary: "rgba(192, 132, 252, 0.26)",
    accentText: "text-orange-300",
    ambient: "marigold",
  },
  sankranti: {
    id: "sankranti",
    name: "Sankranti",
    emoji: "🪁",
    greeting: "Happy Sankranti",
    swatch: "linear-gradient(135deg, #0369a1, #f59e0b)",
    bgStyle:
      "radial-gradient(circle at 16% 18%, rgba(56, 189, 248, 0.32), transparent 45%), radial-gradient(circle at 84% 82%, rgba(251, 191, 36, 0.28), transparent 46%), linear-gradient(145deg, #0b2948 0%, #1d3557 48%, #452807 100%)",
    topGlow: "rgba(251, 191, 36, 0.30)",
    orbPrimary: "rgba(56, 189, 248, 0.30)",
    orbSecondary: "rgba(251, 191, 36, 0.26)",
    accentText: "text-amber-300",
    ambient: "kites",
  },
};

export const THEME_OPTIONS: { id: ThemeId; name: string; emoji: string; swatch: string }[] = [
  {
    id: "auto",
    name: "Auto (Seasonal)",
    emoji: "🗓️",
    swatch: "linear-gradient(135deg, #0ea5e9, #f59e0b, #ec4899)",
  },
  ...Object.values(THEMES).map((t) => ({
    id: t.id as ThemeId,
    name: t.name,
    emoji: t.emoji,
    swatch: t.swatch,
  })),
];

// Approximate lunar festival dates (month is 1-based) for Auto mode
const DASARA_DATES: Record<number, [number, number]> = {
  2026: [10, 20],
  2027: [10, 10],
  2028: [9, 28],
  2029: [10, 17],
  2030: [10, 6],
  2031: [10, 25],
  2032: [10, 13],
  2033: [10, 3],
  2034: [10, 22],
  2035: [10, 11],
};

const DIWALI_DATES: Record<number, [number, number]> = {
  2026: [11, 8],
  2027: [10, 29],
  2028: [10, 17],
  2029: [11, 5],
  2030: [10, 26],
  2031: [11, 14],
  2032: [11, 2],
  2033: [10, 22],
  2034: [11, 10],
  2035: [10, 30],
};

function isNearDate(now: Date, month: number, day: number, daysBefore: number, daysAfter: number): boolean {
  const target = new Date(now.getFullYear(), month - 1, day).getTime();
  const cur = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = (cur - target) / (1000 * 60 * 60 * 24);
  return diffDays >= -daysBefore && diffDays <= daysAfter;
}

function getThanksgivingDay(year: number): number {
  // 4th Thursday of November
  const firstNov = new Date(year, 10, 1).getDay();
  const firstThu = 1 + ((4 - firstNov + 7) % 7);
  return firstThu + 21;
}

export function resolveTheme(themeId: ThemeId | string | undefined, now: Date): ThemeConfig {
  if (themeId && themeId !== "auto" && themeId in THEMES) {
    return THEMES[themeId as ConcreteThemeId];
  }
  if (!themeId || themeId === "default") {
    return THEMES.default;
  }

  // Auto mode: check festivals first, then seasons
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();

  if (m === 1 && d >= 11 && d <= 17) return THEMES.sankranti;
  if (DASARA_DATES[y] && isNearDate(now, DASARA_DATES[y][0], DASARA_DATES[y][1], 4, 2)) {
    return THEMES.dasara;
  }
  if (DIWALI_DATES[y] && isNearDate(now, DIWALI_DATES[y][0], DIWALI_DATES[y][1], 3, 2)) {
    return THEMES.diwali;
  }
  if (isNearDate(now, 11, getThanksgivingDay(y), 4, 2)) {
    return THEMES.thanksgiving;
  }
  if (m === 12 && d <= 26) return THEMES.christmas;

  // Seasons
  if (m === 12 || m === 1 || m === 2) return THEMES.winter;
  if (m >= 6 && m <= 8) return THEMES.summer;
  if (m >= 9 && m <= 11) return THEMES.fall;

  return THEMES.default;
}
