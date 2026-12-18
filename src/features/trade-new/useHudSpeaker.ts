import { useEffect, useRef, useState } from 'react';
import { useDeepSeekStore } from '@/shared/llm/deepseekStore';

export function useHudSpeaker() {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<AbortController | null>(null);
  const stop = () => {
    current.current?.abort();
    current.current = null;
    setPlaying(false);
    setError('');
  };
  useEffect(() => () => current.current?.abort(), []);
  async function speak(text: string, cloud: boolean) {
    stop();
    const controller = new AbortController();
    const { signal } = controller;
    current.current = controller;
    setPlaying(true);
    const done = () => { if (!signal.aborted) stop(); };
    const fail = () => {
      if (signal.aborted) return;
      stop();
      setError('朗读失败，请检查语音设置或稍后重试。');
    };
    try {
      if (!cloud) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'zh-CN';
        utterance.onend = done;
        utterance.onerror = fail;
        signal.addEventListener('abort', () => speechSynthesis.cancel(), { once: true });
        speechSynthesis.speak(utterance);
        return;
      }
      const { enabled, apiKey } = useDeepSeekStore.getState();
      if (!apiKey || !enabled) return fail();
      const result = await fetch('/proxy-deepseek/v1/tools/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({ text: text.slice(0, 3000), voice_id: 'stella', format: 'wav' }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      });
      if (!result.ok) return fail();
      const blob = await result.blob();
      if (signal.aborted) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      signal.addEventListener('abort', () => { audio.pause(); URL.revokeObjectURL(url); }, { once: true });
      audio.onended = done;
      audio.onerror = fail;
      await audio.play();
    } catch { fail(); }
  }
  return { playing, error, stop, speak };
}
