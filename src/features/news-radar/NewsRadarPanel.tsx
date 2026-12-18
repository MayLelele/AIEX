import { useDialogDrag } from '@/shared/ui/useDialogDrag';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { createPortal } from 'react-dom';
import { Minimize2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useNewsStore } from '@/shared/news-feed/newsStore';
import { EconomicCalendarSection } from './EconomicCalendarSection';
import { HeadlineFeedSection } from './HeadlineFeedSection';
import { SmartMoneySection } from './SmartMoneySection';

export function NewsRadarPanel({ view }: { view: 'news' | 'calendar' | 'smartmoney' }) {
  const dragHandle = useDialogDrag();
  const radarExpanded = useNewsStore((s) => s.radarExpanded);
  const setRadarExpanded = useNewsStore((s) => s.setRadarExpanded);
  const expanded = view !== 'smartmoney' && radarExpanded === view;

  return (
    <>
      {/* 嵌入工作区的紧凑面板（语言自动跟随全站设置，放大按钮位于面板标题栏右侧） */}
      <section className="flex h-full flex-col overflow-hidden">
        <div className="min-h-0 flex-1">
          {view === 'news' ? (
            <HeadlineFeedSection glass animated />
          ) : view === 'calendar' ? (
            <EconomicCalendarSection glass />
          ) : (
            <SmartMoneySection />
          )}
        </div>
      </section>

      {/* 一键展开：左实时快讯 + 右经济日历双栏全览终端 */}
      {createPortal(
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRadarExpanded(null)}
              className="fixed inset-0 z-50 flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                data-draggable-dialog
                onClick={(e) => e.stopPropagation()}
                className="flex h-[82vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-input bg-background"
              >
                <div {...dragHandle} className="flex items-center justify-between border-b border-border bg-card px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                    <span className="h-2 w-2 rounded-full bg-buy" />
                    <span>实时快讯与全球经济日历终端（点击任意条目同步至右侧 AI 推演）</span>
                  </div>
                  <GlassButton
                    size="sm"
                    pull={false}
                    type="button"
                    onClick={() => setRadarExpanded(null)}
                    className="flex cursor-pointer items-center gap-1 rounded-md bg-secondary px-2.5 py-1 text-xs text-foreground/80 hover:bg-accent hover:text-foreground"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                    <span>收起</span>
                  </GlassButton>
                </div>

                <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border md:grid-cols-12 md:divide-x md:divide-y-0">
                  <div className="min-h-0 md:col-span-8">
                    <HeadlineFeedSection glass animated onSelected={() => setRadarExpanded(null)} />
                  </div>
                  <div className="min-h-0 bg-muted md:col-span-4">
                    <EconomicCalendarSection glass onSelected={() => setRadarExpanded(null)} />
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
