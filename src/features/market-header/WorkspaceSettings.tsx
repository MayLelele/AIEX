import { useDialogDrag } from '@/shared/ui/useDialogDrag';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrainCircuit, Check, Plus, RotateCcw, Settings, SlidersHorizontal, Trash2, Wallet, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { useLocaleStore } from '@/shared/i18n/localeStore';
import { WORKSPACE_EXTRAS, type WorkspaceExtra, useLayoutStore } from '@/shared/layout/layoutStore';
import { springSnappy } from '@/shared/motion/presets';
import {
  type LchThemeTokens,
  useThemeStore,
} from '@/shared/theme/themeStore';
import { DeepSeekSettings } from '@/features/ai-copilot';
import { AccountSettings } from './AccountSettings';

const SETTINGS_SECTIONS = [
  { id: 'appearance', label: '常规', Icon: SlidersHorizontal },
  { id: 'deepseek', label: 'DeepSeek', Icon: BrainCircuit },
  { id: 'accounts', label: '账户', Icon: Wallet },
] as const;

const HUE_GRADIENT =
  'linear-gradient(to right, lch(66% 52 0), lch(66% 52 60), lch(66% 52 120), lch(66% 52 180), lch(66% 52 240), lch(66% 52 300), lch(66% 52 360))';

function LchSlider({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '',
  trackBackground,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  trackBackground?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-tabular font-medium text-foreground">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={trackBackground ? { background: trackBackground } : undefined}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-secondary accent-foreground"
      />
    </div>
  );
}

function presetPreviewColors(t: LchThemeTokens) {
  const step = (t.baseL >= 50 ? -1 : 1) * t.contrast / 10;
  return {
    bg: `lch(${t.baseL}% ${t.baseC} ${t.baseH})`,
    card: `lch(${t.baseL + step * 1.3}% ${t.baseC * 1.1} ${t.baseH})`,
    border: `lch(${t.baseL + step * 3.4}% ${t.baseC * 1.25} ${t.baseH})`,
    accent: `lch(${t.accentL}% ${t.accentC} ${t.accentH})`,
  };
}

export function WorkspaceSettings() {
  const dragHandle = useDialogDrag();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<(typeof SETTINGS_SECTIONS)[number]['id']>('appearance');
  const contentRef = useRef<HTMLDivElement>(null);
  const [themeName, setThemeName] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const addThemeButtonRef = useRef<HTMLButtonElement>(null);
  const language = useLocaleStore((s) => s.locale);
  const setLanguage = useLocaleStore((s) => s.setLocale);
  const workspaceExtras = useLayoutStore(s => s.workspaceExtras);
  const setWorkspaceExtra = useLayoutStore(s => s.setWorkspaceExtra);
  const showPointerOutlines = useLayoutStore((s) => s.showPointerOutlines);
  const setShowPointerOutlines = useLayoutStore((s) => s.setShowPointerOutlines);
  const activePresetId = useThemeStore((s) => s.activePresetId);
  const presets = useThemeStore((s) => s.presets);
  const tokens = useThemeStore((s) => s.tokens);
  const selectPreset = useThemeStore((s) => s.selectPreset);
  const addPreset = useThemeStore((s) => s.addPreset);
  const deleteActivePreset = useThemeStore((s) => s.deleteActivePreset);
  const updateTokens = useThemeStore((s) => s.updateTokens);
  const resetActivePreset = useThemeStore((s) => s.resetActivePreset);

  const baseLchStr = `lch(${tokens.baseL}% ${tokens.baseC} ${tokens.baseH})`;
  const accentLchStr = `lch(${tokens.accentL}% ${tokens.accentC} ${tokens.accentH})`;
  const selectedPreset = presets.find((preset) => preset.id === activePresetId);
  const isCustom = !selectedPreset || (Object.keys(tokens) as (keyof LchThemeTokens)[])
    .some((key) => tokens[key] !== selectedPreset.tokens[key]);

  function switchTheme(presetId: string) {
    if (presetId !== activePresetId || isCustom) selectPreset(presetId);
  }

  function closeThemeForm() {
    setThemeName(null);
    addThemeButtonRef.current?.focus();
  }

  // 快捷键 S 打开/关闭全局设置弹窗，Esc 关闭（输入框聚焦或带组合键时不拦截）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        e.stopPropagation();
        if (section === 'appearance' && themeName !== null) {
          closeThemeForm();
        } else {
          setOpen(false);
        }
        return;
      }
      if (e.defaultPrevented || e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, section, themeName]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    closeButtonRef.current?.focus();
    return () => {
      setThemeName(null);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="设置（快捷键 S）"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg p-0! transition-colors focus-visible:outline-2 focus-visible:outline-ring',
          open ? 'bg-secondary text-foreground' : 'text-foreground/75 hover:bg-muted hover:text-foreground'
        )}
      >
        <Settings className="size-[18px]" strokeWidth={1.5} aria-hidden="true" />
        <span className="sr-only">设置</span>
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
              {/* 无模糊无遮挡的透明点击关闭层，完整透出背后交易台实时变色 */}
              <div
                onClick={() => setOpen(false)}
                className="fixed inset-0"
              />

              {/* 居中模态弹窗 */}
              <motion.div
                data-draggable-dialog
                role="dialog"
                aria-modal="true"
                aria-labelledby="workspace-settings-title"
                initial={{ opacity: 0, scale: 0.95, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={springSnappy}
                className="relative z-10 flex h-[min(680px,85dvh)] w-full max-w-[680px] flex-col overflow-hidden rounded-2xl border border-border bg-popover"
              >
                <div {...dragHandle} className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 id="workspace-settings-title" className="text-sm font-semibold text-foreground">设置</h2>
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                        S
                      </kbd>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    ref={closeButtonRef}
                    aria-label="关闭设置"
                    className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                  <nav aria-label="设置分类" className="space-y-1 overflow-y-auto border-r border-border bg-card/60 p-1.5 sm:p-2">
                    {SETTINGS_SECTIONS.map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        aria-current={section === id ? 'true' : undefined}
                        onClick={() => {
                          if (section === id) return;
                          setSection(id);
                          contentRef.current?.scrollTo(0, 0);
                        }}
                        className={cn(
                          'flex w-full cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-2 text-left text-[11px] font-medium focus-visible:outline-2 focus-visible:outline-ring sm:px-2 sm:text-xs',
                          section === id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </nav>

                  <div ref={contentRef} className="min-h-0 min-w-0 overflow-y-auto p-3 sm:p-4">
                    <div hidden={section !== 'appearance'}>
                      <div className="space-y-4">
                        <fieldset className="space-y-2">
                          <legend className="mb-2 text-xs font-medium text-foreground">界面语言</legend>
                          <div className="flex gap-2">
                            {([{ value: 'zh', label: '简体中文', lang: 'zh-CN' }, { value: 'en', label: 'English', lang: 'en' }] as const).map(({ value, label, lang }) => (
                              <label
                                key={value}
                                lang={lang}
                                translate="no"
                                className="flex flex-1 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground has-checked:border-ai/60 has-checked:bg-secondary has-checked:text-foreground"
                              >
                                <input type="radio" name="workspace-language" checked={language === value} onChange={() => setLanguage(value)} className="accent-ai" />
                                {label}
                              </label>
                            ))}
                          </div>
                        </fieldset>

                        <fieldset className="space-y-2">
                          <legend className="w-full">
                            <span className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
                              导航栏
                              <button
                                type="button"
                                disabled={!workspaceExtras.length}
                                onClick={() => workspaceExtras.forEach(page => setWorkspaceExtra(page, false))}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 py-1 hover:bg-muted disabled:cursor-default disabled:text-muted-foreground disabled:opacity-60"
                              >
                                <RotateCcw className="size-3.5" aria-hidden />
                                恢复默认导航栏
                              </button>
                            </span>
                          </legend>
                          <p className="text-[11px] text-muted-foreground">
                            {workspaceExtras.length ? '恢复后将隐藏以下扩展入口，保留工作流和所有数据。' : '已是默认导航栏，所有扩展入口均已关闭。'}
                          </p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {(Object.keys(WORKSPACE_EXTRAS) as WorkspaceExtra[]).map(page => (
                              <label key={page} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2 text-xs">
                                <span>{WORKSPACE_EXTRAS[page]}</span>
                                <input type="checkbox" role="switch" checked={workspaceExtras.includes(page)}
                                  onChange={event => setWorkspaceExtra(page, event.target.checked)}
                                  className="h-4 w-7 shrink-0 cursor-pointer appearance-none rounded-full bg-muted-foreground/40 p-0.5 transition-colors before:block before:size-3 before:rounded-full before:bg-background before:transition-transform checked:bg-ai checked:before:translate-x-3 focus-visible:outline-ring" />
                              </label>
                            ))}
                          </div>
                        </fieldset>

                        <h3 className="border-t border-border pt-3 text-xs font-semibold text-foreground">主题与外观</h3>
                        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                          <span className="text-xs font-medium text-foreground">点击与拖放描边</span>
                          <input
                            type="checkbox"
                            role="switch"
                            checked={showPointerOutlines}
                            onChange={(event) => setShowPointerOutlines(event.target.checked)}
                            className="size-4 shrink-0 cursor-pointer accent-ai"
                          />
                        </label>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs font-medium text-foreground">
                            <span>主题预设</span>
                            {isCustom && (
                              <span className="rounded bg-ai/15 px-1.5 py-0.5 text-[10px] text-ai">
                                自定义 LCH
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              ref={addThemeButtonRef}
                              type="button"
                              aria-expanded={themeName !== null}
                              onClick={() => setThemeName('')}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-ai/15 px-2.5 py-1.5 text-[11px] font-medium text-ai hover:bg-ai/20 focus-visible:outline-2 focus-visible:outline-ring"
                            >
                              <Plus className="size-3.5" aria-hidden="true" />
                              新增主题
                            </button>
                            <button
                              type="button"
                              disabled={!selectedPreset}
                              onClick={deleteActivePreset}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-40"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              删除当前主题
                            </button>
                          </div>

                          {themeName !== null && (
                            <form
                              onSubmit={(event) => {
                                event.preventDefault();
                                if (!themeName.trim()) return;
                                addPreset(themeName);
                                closeThemeForm();
                              }}
                              className="space-y-2 rounded-lg border border-border bg-card p-2.5"
                            >
                              <label className="block space-y-1 text-[11px] text-foreground">
                                <span>主题名称</span>
                                <input
                                  type="text"
                                  autoFocus
                                  required
                                  maxLength={40}
                                  value={themeName}
                                  onChange={(event) => setThemeName(event.target.value)}
                                  className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                />
                              </label>
                              <div className="flex justify-end gap-1.5">
                                <button type="button" onClick={closeThemeForm} className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted">取消</button>
                                <button type="submit" disabled={!themeName.trim()} className="cursor-pointer rounded-md bg-ai/15 px-2 py-1 text-[11px] font-medium text-ai hover:bg-ai/20 disabled:cursor-default disabled:opacity-40">保存当前配色</button>
                              </div>
                            </form>
                          )}

                          {presets.length === 0 && (
                            <p className="py-2 text-xs text-muted-foreground">暂无已保存主题</p>
                          )}
                          <div className="grid grid-cols-2 gap-2.5">
                            {presets.map((preset) => {
                              const isSelected = activePresetId === preset.id;
                              const preview = presetPreviewColors(preset.tokens);

                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() => switchTheme(preset.id)}
                                  className={cn(
                                    'group flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-all cursor-pointer',
                                    isSelected
                                      ? 'border-ai/60 bg-secondary/70 ring-1 ring-ai/30'
                                      : 'border-border bg-card/70 hover:border-input hover:bg-secondary/40'
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div
                                      className="flex h-8 w-12 shrink-0 flex-col justify-between rounded-md p-1"
                                      style={{
                                        backgroundColor: preview.bg,
                                        border: `1px solid ${preview.border}`,
                                      }}
                                    >
                                      <span
                                        className="h-1.5 w-1.5 rounded-full"
                                        style={{ backgroundColor: preview.accent }}
                                      />
                                      <div
                                        className="h-3 w-full rounded-sm"
                                        style={{
                                          backgroundColor: preview.card,
                                          border: `1px solid ${preview.border}`,
                                        }}
                                      />
                                    </div>
                                    {isSelected && (
                                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-ai text-ai-foreground">
                                        <Check className="h-2.5 w-2.5" />
                                      </span>
                                    )}
                                  </div>

                                  <div className="min-w-0">
                                    <div translate={preset.subtitle ? undefined : 'no'} className="truncate text-xs font-semibold text-foreground">
                                      {preset.name}
                                    </div>
                                    {preset.subtitle && (
                                      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{preset.subtitle}</p>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 2. Linear LCH 实时色表微调 */}
                        <div className="space-y-3.5 rounded-xl border border-border bg-card/70 p-3.5">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">LCH 实时微调</span>
                            <button
                              type="button"
                              onClick={resetActivePreset}
                              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              重置
                            </button>
                          </div>

                          <div className="space-y-2.5">
                            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">
                              背景基底 (Base)
                            </div>
                            <LchSlider
                              label="底色色相 (Hue)"
                              value={tokens.baseH}
                              min={0}
                              max={360}
                              unit="°"
                              trackBackground={HUE_GRADIENT}
                              onChange={(baseH) => updateTokens({ baseH })}
                            />
                            <div className="grid grid-cols-2 gap-3">
                              <LchSlider
                                label="底色饱和度 (C)"
                                value={tokens.baseC}
                                min={0}
                                max={22}
                                step={0.5}
                                onChange={(baseC) => updateTokens({ baseC })}
                              />
                              <LchSlider
                                label="底色亮度 (L)"
                                value={tokens.baseL}
                                min={2}
                                max={98}
                                step={0.5}
                                unit="%"
                                onChange={(baseL) => updateTokens({ baseL })}
                              />
                            </div>
                            <LchSlider
                              label="层级对比度 (Contrast)"
                              value={tokens.contrast}
                              min={20}
                              max={48}
                              step={1}
                              onChange={(contrast) => updateTokens({ contrast })}
                            />
                            <LchSlider
                              label="文字亮度"
                              value={tokens.textBrightness ?? 0}
                              min={-20}
                              max={15}
                              step={1}
                              onChange={(textBrightness) => updateTokens({ textBrightness })}
                            />
                          </div>

                          <div className="space-y-2.5 border-t border-border pt-3">
                            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground/80">
                              AI 强调色 (Accent)
                            </div>
                            <LchSlider
                              label="强调色相 (Hue)"
                              value={tokens.accentH}
                              min={0}
                              max={360}
                              unit="°"
                              trackBackground={HUE_GRADIENT}
                              onChange={(accentH) => updateTokens({ accentH })}
                            />
                            <LchSlider
                              label="强调饱和度 (Chroma)"
                              value={tokens.accentC}
                              min={20}
                              max={68}
                              step={1}
                              onChange={(accentC) => updateTokens({ accentC })}
                            />
                          </div>
                        </div>

                        {/* 3. 当前 LCH 色值速览 */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/60 px-3 py-2 font-tabular text-[11px]">
                          <span className="flex items-center gap-1.5 text-foreground">
                            <span
                              className="h-3 w-3 rounded-sm border border-border"
                              style={{ backgroundColor: baseLchStr }}
                            />
                            <span className="text-muted-foreground">Base</span>
                            <code>{baseLchStr}</code>
                          </span>
                          <span className="flex items-center gap-1.5 text-foreground">
                            <span
                              className="h-3 w-3 rounded-sm border border-border"
                              style={{ backgroundColor: accentLchStr }}
                            />
                            <span className="text-muted-foreground">Accent</span>
                            <code>{accentLchStr}</code>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div hidden={section !== 'deepseek'}>
                      <DeepSeekSettings />
                    </div>
                    {section === 'accounts' && <AccountSettings />}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
