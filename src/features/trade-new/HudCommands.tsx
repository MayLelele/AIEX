import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUp, AudioLines, CircleHelp, Mic, Settings2, Sparkles, Square, Volume2, X } from 'lucide-react';
import { useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { usePaperStore } from '@/shared/paper-engine/paperStore';
import { getDisplayTitle, useNewsStore } from '@/shared/news-feed/newsStore';
import { getHudHeadlines } from './HudNews';
import { Review, type Draft } from './HudAccount';
import { askDeepSeek, parseIntent, refreshHeadlines, type HudIntent } from './hudIntent';
import { useHudVoice } from '@/shared/llm/useHudVoice';
import { useHudSpeaker } from './useHudSpeaker';
import { useCue } from './Sequence';

type CommandProps = {
  apply: (intent: HudIntent) => string;
  draft: Draft | null;
  review: (order: Draft | null) => void;
};
const examples = ['看看今日最新资讯', '侧边看 BTC 快讯', '回到交易', '看 ETH 五分钟 K 线', '查看持仓', '模拟开多 0.01 BTC'];
const voicePreference = 'toobit-hud-cloud-voice';
function readVoiceChoice() {
  try { return localStorage.getItem(voicePreference) === 'on'; } catch { return false; }
}

export function HudCommands({ apply, draft, review }: CommandProps) {
  const [text, setText] = useState('');
  const [hint, setHint] = useState('');
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState('');
  const [pending, setPending] = useState(false);
  const [options, setOptions] = useState(false);
  const [cloudChoice, setCloudChoice] = useState(readVoiceChoice);
  const ready = useDeepSeekStore(s => s.enabled && !!s.apiKey);
  const cloud = cloudChoice && ready;
  const input = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const cue = useCue();
  const speaker = useHudSpeaker();
  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setPending(false);
    setReply('');
    setPrompt('');
    setOptions(false);
    review(null);
  }, [review]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!hint) return;
    const timeout = window.setTimeout(() => setHint(''), 6000);
    return () => clearTimeout(timeout);
  }, [hint]);
  function done(note: string) {
    cancel();
    setHint(note);
    if (note.startsWith('已模拟')) apply({ type: 'positions' });
  }
  async function run(raw: string, spoken = false) {
    const question = raw.trim();
    if (!question) return;
    input.current?.blur();
    const intent = parseIntent(question);
    if (draft && intent.type === 'news' && !intent.summarize) {
      apply(intent);
      setText('');
      return;
    }
    speaker.stop();
    voice.stop();
    cancel();
    setText('');
    setHint('');
    if (intent.type === 'cancel') return done('操作已取消');
    if (intent.type === 'open') {
      apply({ type: 'chart', symbol: intent.symbol });
      apply({ type: 'trade' });
      return review(intent);
    }
    if (intent.type === 'close') {
      const matches = usePaperStore.getState().positions.filter(p => p.symbol === intent.symbol && (!intent.side || intent.side === p.side));
      if (matches.length !== 1) return done(matches.length ? '请指定平多仓或平空仓。' : '没有匹配的模拟持仓。');
      apply({ type: 'positions' });
      return review({type: 'exit', position: matches[0]});
    }
    const feedback = apply(intent);
    if (intent.type !== 'ask' && !(intent.type === 'news' && intent.summarize)) {
      setHint(feedback);
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPrompt(question);
    setPending(true);
    try {
      let answer: string;
      if (ready) {
        const result = await askDeepSeek(question, request.signal);
        if (request.signal.aborted) return;
        answer = result.answer;
        if (intent.type === 'ask' && result.view) {
          if (result.view === 'trade' || result.view === 'positions') apply({ type: result.view });
          else apply({ type: 'news', mode: result.view, query: question });
        }
      } else if (intent.type === 'news') {
        await refreshHeadlines(request.signal);
        const feed = useNewsStore.getState();
        const top = getHudHeadlines(feed.items, question).slice(0,3);
        answer = top.map((item,i) => `${i+1}. ${getDisplayTitle(item, feed.language)} · ${item.source}`).join('\n') || '暂无匹配资讯，请查看快讯面板。';
      } else {
        answer = '请在左下角「设置 → DeepSeek」中配置并启用 API Key。现在可以直接说“看最新资讯”“切到 ETH”或“查看持仓”。';
      }
      if (request.signal.aborted) return;
      setReply(answer);
      if (spoken || /播报|读给我|朗读/.test(question)) void speaker.speak(answer, cloud);
    } catch (error) {
      if (!request.signal.aborted) setReply(error instanceof Error ? error.message : 'DeepSeek 暂时无法连接，请稍后重试。');
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }
  const voice = useHudVoice(transcript => { void run(transcript, true); }, cloud);
  function wake() {
    if (voice.listening || voice.busy) { voice.toggle(); return; }
    if (draft) return;
    cancel();
    speaker.stop();
    setHint('');
    if (!voice.supported || (cloudChoice && !ready)) {
      setOptions(true);
      input.current?.focus();
    } else voice.toggle();
  }
  function clear() {
    speaker.stop();
    voice.stop();
    cancel();
    setText('');
    setHint('');
    input.current?.blur();
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (e.key === 'Escape') { clear(); return; }
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]')) return;
      if (document.querySelector('[aria-modal=true]')) return;
      if (e.code === 'KeyV') { e.preventDefault(); wake(); }
      if (e.key === '/') { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => {
    if (draft) { controller.current?.abort(); setReply(''); setOptions(false); setPending(false); speaker.stop(); voice.stop(); }
  }, [draft]);
  const active = voice.listening || voice.busy;
  const notice = voice.error || speaker.error || hint;
  return (
    <motion.div className="hw-command" {...cue(1.14,0.45,{opacity:0,y:12},{opacity:1,y:0})}>
      {(draft || options || reply || pending) && <div className="hw-flyout hw-chat">
        {draft ? <Review key={JSON.stringify(draft)} draft={draft} finish={done}/> : options ? <>
          <div className="hw-top"><CircleHelp size={16}/>语音与指令<button onClick={clear} aria-label="关闭帮助"><X size={15}/></button></div>
          <div className="hw-examples">{examples.map(t => <button key={t} onClick={() => void run(t)}>{t}</button>)}</div>
          <p>按 V 说话，再按一次结束。按 / 输入文字，Esc 取消。模拟交易需点击确认。</p>
          <label><input type="checkbox" checked={cloudChoice} onChange={e => {
            const enabled = e.target.checked;
            setCloudChoice(enabled);
            try { localStorage.setItem(voicePreference,enabled ? 'on' : 'off'); } catch { /* session only */ }
          }}/>使用 DeepSeek 语音识别和朗读</label>
          <p>开启后，单次最多 20 秒的录音和朗读文本将发往 DeepSeek，可能产生费用。关闭时使用浏览器语音服务，可能需要联网。</p>
          {!ready && <p className="hw-note">请在左下角设置中启用 DeepSeek 并配置 Key，解锁语音服务和 AI 问答。</p>}
          {!voice.supported && <p className="hw-note">当前环境暂不支持所选语音方式，可输入文字。</p>}
        </> : <>
          <div className="hw-top"><Sparkles size={16}/>{ready ? 'DeepSeek' : '本地助手'}
            {reply && <button onClick={() => speaker.playing ? speaker.stop() : void speaker.speak(reply,cloud)} aria-label={speaker.playing ? '停止朗读' : '朗读回复'}>{speaker.playing ? <Square size={14}/> : <Volume2 size={16}/>}</button>}
            <button aria-label="关闭回复" onClick={clear}><X size={16}/></button>
          </div>
          <p>{prompt}</p>
          <div aria-live="polite">{pending ? '正在分析…' : reply}</div>
        </>}
      </div>}
      <form onSubmit={e => { e.preventDefault(); if (!active) void run(text); }}>
        <button type="button" aria-label="语音与指令" title="语音与指令" onClick={() => { const show = !options; clear(); setOptions(show); }}>
          <Sparkles size={17}/><span>{ready ? 'DeepSeek' : 'AI 助手'}</span><Settings2 size={13}/>
        </button>
        {active && <motion.div className="hw-listening" animate={{ opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.2 }}>
          <AudioLines size={18}/>{voice.busy ? '识别中' : '正在听'}
        </motion.div>}
        <input ref={input} value={active ? voice.interim : text} readOnly={active}
          aria-label="输入指令" maxLength={600} placeholder={voice.busy ? '' : voice.listening ? '再按 V 结束，Esc 取消' : '输入指令，例如「看看今日最新资讯」'}
          onChange={e => setText(e.target.value)} onKeyDown={e => {
            if (active && e.code === 'KeyV') { e.preventDefault(); wake(); }
            if (e.nativeEvent.isComposing && e.key === 'Enter') e.preventDefault();
          }} />
        {!text && !active && <kbd>/</kbd>}
        <button type="button" aria-pressed={voice.listening} aria-label={active ? '停止语音' : '语音唤醒'} disabled={!!draft} onClick={wake} title={cloud ? 'DeepSeek 语音 · V' : '浏览器语音 · V'}>
          {active ? <Square size={14}/> : <Mic size={16}/>}<kbd>V</kbd>
        </button>
        <button aria-label="发送指令" className="hw-primary" disabled={!text.trim() || active}><ArrowUp size={17}/></button>
      </form>
      {notice && !draft && <div className="hw-hint" role="status">{notice}<button aria-label="关闭提示" onClick={clear}><X size={13}/></button></div>}
    </motion.div>
  );
}
