import { useLayoutEffect, type ReactNode } from 'react';
import { useGroupRef } from 'react-resizable-panels';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/shared/ui/resizable';

export type DeskSizes = { chart?: number; stacked?: number; list?: number; tradingList?: number };

export function WorkspaceSplit({
  vertical,
  size,
  initial,
  resize,
  label,
  children,
  hidden,
  splitPath,
}: {
  vertical: boolean;
  size?: number;
  initial: number;
  resize: (percent: number) => void;
  label: string;
  children: [ReactNode, ReactNode];
  splitPath?:string;
  hidden?: 'first' | 'second';
}) {
  const group = useGroupRef();
  const first = size && size > 0 && size < 100 ? size : initial;
  // Switching tabs or restoring a panel should not remount the remaining chart.
  useLayoutEffect(() => {
    if (hidden) return;
    // Panels register with the group after the React commit.
    const frame = requestAnimationFrame(() => {
      const handle = group.current;
      if (handle && Object.keys(handle.getLayout()).length === 2) {
        handle.setLayout({ first, second: 100 - first });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [first, hidden, vertical, group]);

  return (
    <ResizablePanelGroup
      groupRef={group}
      orientation={vertical ? 'vertical' : 'horizontal'}
      resizeTargetMinimumSize={{ coarse: 22, fine: 10 }}
      onLayoutChange={(layout) => {
        if (!hidden && Object.keys(layout).length === 2 && Math.abs(layout.first - first) > 0.35) {
          resize(layout.first);
        }
      }}
      onLayoutChanged={(layout, meta) => {
        if (!hidden && meta.isUserInteraction) resize(layout.first);
      }}
    >
      {hidden !== 'first' && (
        <ResizablePanel
          id="first"
          defaultSize={hidden ? '100%' : initial + '%'}
          minSize={vertical ? '20%' : '22%'}
        >
          {children[0]}
        </ResizablePanel>
      )}
      {!hidden && (
        <ResizableHandle
          aria-label={label}
          title={label + ' · 双击恢复默认比例'}
          className="aria-[orientation=vertical]:w-1.5 aria-[orientation=horizontal]:h-1.5 hover:[&>div]:bg-ai focus-visible:[&>div]:bg-ai"
          data-split={splitPath}
          disableDoubleClick
          onDoubleClick={() => {
            group.current?.setLayout({ first: initial, second: 100 - initial });
            resize(initial);
          }}
        />
      )}
      {hidden !== 'second' && (
        <ResizablePanel
          id="second"
          defaultSize={hidden ? '100%' : 100 - initial + '%'}
          minSize={vertical ? '25%' : '22%'}
        >
          {children[1]}
        </ResizablePanel>
      )}
    </ResizablePanelGroup>
  );
}
