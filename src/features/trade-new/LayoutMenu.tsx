import { useEffect, useRef, useState } from 'react';
import { Columns2, LayoutDashboard, RotateCcw, X } from 'lucide-react';
import { assign, choices, defaultLayout, labels, slots, type Layout } from './hudLayout';

export function LayoutMenu({ layout, save }: { layout: Layout; save: (layout: Layout) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', escape); };
  }, [open]);
  return (
    <div ref={box} className="hw-layout-menu">
      <button aria-label="自定义布局" title="自定义布局" aria-expanded={open} onClick={() => setOpen(!open)}>
        <LayoutDashboard size={15}/><span>布局</span>
      </button>
      {open && <div className="hw-flyout hw-editor" role="dialog" aria-label="交易布局">
        <div className="hw-top"><Columns2 size={16}/>交易布局<button onClick={() => setOpen(false)} aria-label="关闭布局"><X size={16}/></button></div>
        <div className="hw-preview" data-left={layout.left}>
          <div>K 线</div>
          {slots.map(k => <div key={k} data-slot={k}>{labels[layout[k]]}</div>)}
        </div>
        {slots.map((k, i) => <label key={k}>{['侧栏上方','侧栏下方','主图下方'][i]}
          <select value={layout[k]} onChange={e => save(assign(layout, k, choices(k)[e.target.selectedIndex]))}>
            {choices(k).map(p => <option value={p} key={p}>{labels[p]}</option>)}
          </select>
        </label>)}
        <div className="hw-placement">侧栏位置<button aria-pressed={layout.left} onClick={() => save({...layout, left:true})}>左侧</button>
          <button aria-pressed={!layout.left} onClick={() => save({...layout, left:false})}>右侧</button></div>
        <label>侧栏宽度<input type="range" min={23} max={40} value={layout.width} onChange={e => save({...layout,width:Number(e.target.value)})}/>{layout.width}%</label>
        <div className="hw-actions"><button onClick={() => save(defaultLayout)}><RotateCcw size={13}/>恢复默认</button>
          <button className="hw-primary" onClick={() => setOpen(false)}>完成</button></div>
      </div>}
    </div>
  );
}
