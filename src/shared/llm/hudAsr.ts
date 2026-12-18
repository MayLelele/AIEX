import { isDeepSeekReady, useDeepSeekStore } from '@/shared/llm/deepseekStore';

const sampleRate = 16_000;
const durationLimit = 20_000;
export const noSpeech = '没有听清，请重试或输入文字。';

// DeepSeek ASR accepts PCM16 WAV. Decode the browser's native recording at
// 16 kHz first so a 20-second mono command fits in about 640 KB.
export async function encodeVoice(recording: Blob) {
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const decoded = await context.decodeAudioData(await recording.arrayBuffer());
  const samples = decoded.getChannelData(0);
  const wav = new DataView(new ArrayBuffer(44 + samples.length * 2));
  function tag(offset: number, text: string) {
    for (let i = 0; i < text.length; i++) wav.setUint8(offset + i, text.charCodeAt(i));
  }
  tag(0, 'RIFF');
  wav.setUint32(4, wav.byteLength - 8, true);
  tag(8, 'WAVEfmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, sampleRate, true);
  wav.setUint32(28, sampleRate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  tag(36, 'data');
  wav.setUint32(40, samples.length * 2, true);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    peak = Math.max(peak, Math.abs(samples[i]));
    wav.setInt16(44 + 2 * i, Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))), true);
  }
  if (samples.length < sampleRate / 5 || peak < 0.003) throw new Error(noSpeech);
  return new Blob([wav], { type: 'audio/wav' });
}

// The user can finish manually even if the browser suspends Web Audio metering.
function watchSilence(stream: MediaStream, finish: () => void) {
  let ctx: AudioContext | undefined;
  try {
    ctx = new AudioContext();
    const level = ctx.createAnalyser();
    level.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(level);
    const frame = new Float32Array(level.fftSize);
    let lastSound = 0;
    let voicedFrames = 0;
    const interval = window.setInterval(() => {
      level.getFloatTimeDomainData(frame);
      const power = frame.reduce((sum, v) => sum + v * v, 0) / frame.length;
      if (power > 0.0001) {
        lastSound = performance.now();
        voicedFrames++;
      } else if (voicedFrames >= 3 && performance.now() - lastSound > 1450) {
        finish();
      }
    }, 80);
    return () => {
      window.clearInterval(interval);
      void ctx?.close().catch(() => {});
    };
  } catch {
    void ctx?.close().catch(() => {});
    return () => {};
  }
}

function record(stream: MediaStream, signal: AbortSignal, onReady: (finish: () => void) => void) {
  return new Promise<Blob>((resolve, reject) => {
    const recorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const finish = () => {
      if (recorder.state === 'recording') recorder.stop();
    };
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.start();
    const cancelMeter = watchSilence(stream, finish);
    const limit = window.setTimeout(finish, durationLimit);
    const clear = () => {
      window.clearTimeout(limit);
      cancelMeter();
      signal.removeEventListener('abort', abort);
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
    };
    const abort = () => {
      clear();
      finish();
      reject(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    recorder.onerror = () => {
      clear();
      reject(new Error('录音失败，请重试或输入文字。'));
    };
    recorder.onstop = () => {
      clear();
      resolve(new Blob(chunks, { type: recorder.mimeType }));
    };
    onReady(finish);
  });
}

export async function recognizeWithDeepSeek(
  signal: AbortSignal,
  onReady: (finish: () => void) => void,
  onProcessing: () => void,
) {
  if (!isDeepSeekReady()) throw new Error('请先启用 DeepSeek 并配置 API Key。');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  let audio: Blob;
  try {
    // A dismissed command can still be granted microphone access later.
    signal.throwIfAborted();
    audio = await record(stream, signal, onReady);
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
  signal.throwIfAborted();
  onProcessing();
  const form = new FormData();
  form.append('file', await encodeVoice(audio), 'command.wav');
  signal.throwIfAborted();
  const { enabled, apiKey } = useDeepSeekStore.getState();
  if (!enabled || !apiKey.trim()) throw new Error('DeepSeek 已停用。');
  const response = await fetch('/proxy-deepseek/v1/tools/asr', {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${apiKey.trim()}` },
    body: form,
  });
  if (response.status === 401) throw new Error('DeepSeek 验证失败，请检查 API Key。');
  if (response.status === 402) throw new Error('DeepSeek 账户余额不足。');
  if (!response.ok) throw new Error(`DeepSeek 语音识别失败（${response.status}），请重试。`);
  const result: { text?: unknown } = await response.json();
  return typeof result.text === 'string' ? result.text.trim() : '';
}
