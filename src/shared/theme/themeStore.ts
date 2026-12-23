import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface LchThemeTokens {
  /** 背景底色亮度 */
  baseL: number;
  /** 背景底色饱和度 (0 - 24) */
  baseC: number;
  /** 背景底色色相 (0 - 360) */
  baseH: number;
  /** 强调/AI 主色亮度 */
  accentL: number;
  /** 强调/AI 主色饱和度 (18 - 72) */
  accentC: number;
  /** 强调/AI 主色色相 (0 - 360) */
  accentH: number;
  /** 面板层级对比度 (20 - 50) */
  contrast: number;
  textBrightness?: number;
}

export interface ThemePreset {
  id: string;
  name: string;
  subtitle?: string;
  tokens: LchThemeTokens;
}

export const DEFAULT_THEME_PRESETS: ThemePreset[] = [
  {
    id: 'indigo-night',
    name: '靛蓝夜幕',
    subtitle: '深靛底色 · 冷蓝强调',
    tokens: {
      baseL: 2.5,
      baseC: 2.5,
      baseH: 270,
      accentL: 66,
      accentC: 46,
      accentH: 274,
      contrast: 26,
    },
  },
  {
    id: 'midnight-cobalt',
    name: '浅色',
    subtitle: '浅灰蓝底色 · 靛蓝强调',
    tokens: {
      baseL: 96,
      baseC: 3,
      baseH: 260,
      accentL: 42,
      accentC: 50,
      accentH: 274,
      contrast: 36,
    },
  },
];

let transitionTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 将 LCH 种子参数派生为全站 12 个语义 CSS 变量并写入 :root
 * @param smooth 为 true 时开启 380ms Linear 同款平滑色彩过渡（切预设）；拖动滑块时为 false 保持零延迟跟手
 */
export function applyLchThemeToRoot(tokens: LchThemeTokens, smooth = false): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (smooth) {
    root.dataset.themeTransition = 'on';
  } else {
    delete root.dataset.themeTransition;
    if (transitionTimer) {
      clearTimeout(transitionTimer);
      transitionTimer = null;
    }
  }

  const { baseL, baseC, baseH, accentL, accentC, accentH, contrast } = tokens;
  const brightness = tokens.textBrightness ?? 0;
  const light = baseL >= 50;
  root.classList.toggle('dark', !light);
  root.style.colorScheme = light ? 'light' : 'dark';
  const step = contrast / 10; // 约 2.0 ~ 5.0 亮度阶梯

  const lch = (l: number, c: number, h: number) =>
    `lch(${Math.min(100, Math.max(0, l)).toFixed(2)}% ${Math.max(0, c).toFixed(2)} ${Math.round(h)})`;

  root.style.setProperty('--background', lch(baseL, baseC, baseH));
  root.style.setProperty('--card', light ? lch(baseL + step * 1.15, baseC * 0.15, baseH) : lch(baseL + step * 1.5, baseC * 1.05, baseH));
  root.style.setProperty('--popover', lch(baseL + (light ? -step : step) * 1.9, baseC * 1.1, baseH));
  root.style.setProperty('--muted', lch(baseL + (light ? -step : step) * 1.65, baseC * 1.05, baseH));
  root.style.setProperty('--secondary', lch(baseL + (light ? -step : step) * 2.5, baseC * 1.15, baseH));
  root.style.setProperty('--accent', lch(baseL + (light ? -step : step) * 3.4, baseC * 1.2, baseH));
  root.style.setProperty('--border', lch(baseL + (light ? -step : step) * 3.1, baseC * 1.25, baseH));
  root.style.setProperty('--input', lch(baseL + (light ? -step : step) * 4.1, baseC * 1.3, baseH));
  root.style.setProperty('--ring', lch(accentL * 0.82, accentC * 0.7, accentH));
  root.style.setProperty('--foreground', lch((light ? 15 : 93.5) + brightness, Math.min(4, baseC * 0.3), baseH));
  root.style.setProperty('--muted-foreground', lch((light ? 40 : 61) + brightness * 0.5, Math.min(10, baseC * 0.65), baseH));
  root.style.setProperty('--ai', lch(accentL, accentC, accentH));

  for (const variable of ['card', 'popover', 'secondary', 'accent']) {
    root.style.setProperty(`--${variable}-foreground`, 'var(--foreground)');
  }
  root.style.setProperty('--primary', 'var(--foreground)');
  root.style.setProperty('--primary-foreground', 'var(--background)');
  root.style.setProperty('--ai-foreground', 'var(--background)');

  if (smooth) {
    if (transitionTimer) clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => {
      delete root.dataset.themeTransition;
      transitionTimer = null;
    }, 550);
  }
}

interface ThemeState {
  activePresetId: string;
  presets: ThemePreset[];
  tokens: LchThemeTokens;

  selectPreset: (presetId: string) => void;
  addPreset: (name: string) => void;
  deleteActivePreset: () => void;
  updateTokens: (patch: Partial<LchThemeTokens>) => void;
  resetActivePreset: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      activePresetId: DEFAULT_THEME_PRESETS[1].id,
      presets: DEFAULT_THEME_PRESETS,
      tokens: DEFAULT_THEME_PRESETS[1].tokens,

      selectPreset: (presetId) => {
        const preset = get().presets.find((p) => p.id === presetId);
        if (!preset) return;
        set({ activePresetId: preset.id, tokens: { ...preset.tokens } });
        applyLchThemeToRoot(preset.tokens);
      },

      addPreset: (name) => {
        const label = name.trim();
        if (!label) return;
        const { presets, tokens } = get();
        const preset: ThemePreset = {
          id: `theme-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          name: label,
          tokens: { ...tokens },
        };
        set({ presets: [...presets, preset], activePresetId: preset.id });
      },

      deleteActivePreset: () => {
        const { activePresetId, presets } = get();
        const index = presets.findIndex((preset) => preset.id === activePresetId);
        if (index < 0) return;
        const next = presets.filter((preset) => preset.id !== activePresetId);
        const fallback = next[index] ?? next[index - 1];
        const tokens = { ...(fallback?.tokens ?? DEFAULT_THEME_PRESETS[1].tokens) };
        set({ presets: next, activePresetId: fallback?.id ?? 'custom', tokens });
        applyLchThemeToRoot(tokens, true);
      },

      updateTokens: (patch) => {
        const next = { ...get().tokens, ...patch };
        set({ tokens: next });
        applyLchThemeToRoot(next, false);
      },

      resetActivePreset: () => {
        const { activePresetId, presets } = get();
        const target = presets.find((p) => p.id === activePresetId) ?? presets[0];
        const tokens = { ...(target?.tokens ?? DEFAULT_THEME_PRESETS[0].tokens) };
        set({ activePresetId: target?.id ?? 'custom', tokens });
        applyLchThemeToRoot(tokens, true);
      },
    }),
    {
      name: 'ai-futures-lch-theme-v1',
      version: 4,
      migrate: (stored, version) => {
        const previous = stored as Partial<ThemeState> | undefined;
        if (!previous || version > 4) return undefined;
        const [dark, light] = DEFAULT_THEME_PRESETS;
        const oldDark = { ...dark.tokens, contrast: 39, baseC: version === 2 ? dark.tokens.baseC : 9.5 };
        const useNewDark = previous.activePresetId === dark.id &&
          (Object.keys(oldDark) as (keyof typeof oldDark)[]).every(key => previous.tokens?.[key] === oldDark[key]);
        if (version === 1 || version === 2) {
          return {
            activePresetId: useNewDark ? light.id : previous.activePresetId,
            presets: previous.presets?.map(item => item.id === dark.id ? dark : item) ?? DEFAULT_THEME_PRESETS,
            tokens: useNewDark ? light.tokens : previous.tokens ?? dark.tokens,
          };
        }
        // v4 起默认浅色：从未改过主题（仍为默认深色参数）的用户切换到浅色，自定义参数保留
        const sameAsDark = previous.activePresetId === dark.id &&
          (Object.keys(dark.tokens) as (keyof typeof dark.tokens)[]).every(key => previous.tokens?.[key] === dark.tokens[key]);
        const builtInIds = [dark.id, light.id, 'linear-obsidian'];
        const custom = (previous.presets ?? []).filter(preset => !builtInIds.includes(preset.id));
        const presets = [...DEFAULT_THEME_PRESETS, ...custom];

        if (previous.activePresetId === light.id) {
          return { presets, activePresetId: light.id, tokens: light.tokens };
        }
        if (useNewDark || sameAsDark || !previous.activePresetId || previous.activePresetId === 'linear-obsidian') {
          return { presets, activePresetId: light.id, tokens: light.tokens };
        }
        return { activePresetId: previous.activePresetId, tokens: previous.tokens ?? light.tokens, presets };
      },
      partialize: ({ activePresetId, presets, tokens }) => ({ activePresetId, presets, tokens }),
      onRehydrateStorage: () => (state) => {
        if (state?.tokens) {
          applyLchThemeToRoot(state.tokens, false);
        }
      },
    }
  )
);
