import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDeepSeekStore } from '@/shared/llm/deepseekStore';
import { noSpeech, recognizeWithDeepSeek } from './hudAsr';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionClass = new () => Recognition;
const speech = window as Window & { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
const BrowserRecognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
const permissionError = '未获得麦克风权限，请在浏览器中允许访问或改用文字。';
const captureError = '无法使用麦克风，请检查设备或改用文字。';
const browserErrors: Record<string, string> = {
  'not-allowed': permissionError,
  'service-not-allowed': '浏览器的语音服务不可用，请改用 DeepSeek 语音或文字。',
  'audio-capture': captureError,
  'no-speech': noSpeech,
  network: '浏览器语音服务连接失败，请改用 DeepSeek 语音或文字。',
};

function recognizeInBrowser(
  signal: AbortSignal,
  onReady: (finish: () => void) => void,
  onInterim: (text: string) => void,
) {
  return new Promise<string>((resolve, reject) => {
    if (!BrowserRecognition) return reject(new Error('当前浏览器不支持语音识别。'));
    const engine = new BrowserRecognition();
    engine.lang = 'zh-CN';
    engine.continuous = false;
    engine.interimResults = true;
    engine.onresult = ({ results }) => {
      if (signal.aborted) return;
      const parts = Array.from(results);
      const text = parts.map(result => result[0]?.transcript).join('').trim();
      if (parts.every(result => result.isFinal)) resolve(text);
      else onInterim(text);
    };
    engine.onerror = ({ error }) => reject(new Error(browserErrors[error] ?? noSpeech));
    engine.onend = () => resolve('');
    signal.addEventListener('abort', () => {
      engine.abort();
      reject(signal.reason);
    }, { once: true });
    engine.start();
    onReady(() => engine.stop());
  });
}

interface Session {
  controller: AbortController;
  finish?: () => void;
}

// toggle() finishes an utterance; stop() discards audio and pending results.
export function useHudVoice(onTranscript: (text: string) => void, useCloud = false) {
  const supported = useCloud
    ? !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder && !!window.OfflineAudioContext
    : !!BrowserRecognition;
  const [status, setStatus] = useState<'idle' | 'listening' | 'busy'>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const callback = useRef(onTranscript);
  const active = useRef<Session | null>(null);
  useLayoutEffect(() => { callback.current = onTranscript; }, [onTranscript]);

  const stop = useCallback(() => {
    active.current?.controller.abort();
    active.current = null;
    setStatus('idle');
    setInterim('');
    setError('');
  }, []);

  useEffect(() => {
    const onHidden = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', onHidden);
    const unsubscribe = useCloud && useDeepSeekStore.subscribe((next, prev) => {
      if (next.enabled !== prev.enabled || next.apiKey !== prev.apiKey) stop();
    });
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      if (unsubscribe) unsubscribe();
      stop();
    };
  }, [stop, useCloud]);

  const toggle = useCallback(() => {
    if (active.current) {
      if (active.current.finish) active.current.finish();
      else stop();
      return;
    }
    if (!supported) {
      setError('当前浏览器不支持所选的语音模式，请改用文字。');
      return;
    }
    const session: Session = { controller: new AbortController() };
    active.current = session;
    const { signal } = session.controller;
    setError('');
    setStatus('listening');
    let timer: number;
    const timeout = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        stop();
        setError('语音识别超时，请重试或输入文字。');
      }, ms);
    };
    signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
    timeout(25_000);
    const processing = () => {
      session.finish = undefined;
      setStatus('busy');
      timeout(20_000);
    };
    const ready = (finish: () => void) => {
      timeout(24_000);
      session.finish = () => {
        processing();
        try {
          finish();
        } catch {
          stop();
          setError(captureError);
        }
      };
    };
    const request = useCloud
      ? recognizeWithDeepSeek(signal, ready, processing)
      : recognizeInBrowser(signal, ready, setInterim);
    void request.then(text => {
      if (signal.aborted) return;
      stop();
      if (text) callback.current(text);
      else setError(noSpeech);
    }, (reason: unknown) => {
      if (signal.aborted) return;
      stop();
      if (reason instanceof DOMException) {
        setError(reason.name === 'NotAllowedError' ? permissionError : captureError);
      } else if (reason instanceof Error && reason.constructor === Error) {
        setError(reason.message);
      } else {
        setError('语音服务暂时不可用，请重试或输入文字。');
      }
    });
  }, [supported, useCloud, stop]);

  return { supported, listening: status === 'listening', busy: status === 'busy', interim, error, toggle, stop };
}
