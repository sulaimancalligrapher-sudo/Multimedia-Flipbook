import { getAlternativeAudioUrls } from './mediaLinks';

/**
 * Proven Arabic audio playback & TTS cascade ported from spoke-2:
 * 1. Custom teacher audio URL (blob/data direct, or Google Drive 3-mirror fallback via /api/proxy-media, drive.usercontent, drive.google.com/uc)
 * 2. Gemini Studio Voice server TTS (/api/tts, gemini-3.8-flash-lite-tts, voice Kore) with in-memory WAV cache
 * 3. Universal Arabic audio stream (/api/tts-stream) — works on all browsers/phones even without local Arabic TTS voices
 * 4. Browser Web Speech API (ar-SA) with 800ms safety timeout
 */

let currentAudioElement: HTMLAudioElement | null = null;
let currentPlayToken = 0;
let cachedVoices: SpeechSynthesisVoice[] = [];
const geminiTtsCache = new Map<string, string>();

if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
  const loadVoices = () => {
    cachedVoices = window.speechSynthesis.getVoices();
  };
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

export function getArabicVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) {
    return [];
  }
  const voices = cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices();
  return voices.filter(
    (v) =>
      v.lang.toLowerCase().startsWith('ar') ||
      v.lang.toLowerCase().includes('ar-') ||
      v.name.toLowerCase().includes('arabic') ||
      v.name.toLowerCase().includes('maged') ||
      v.name.toLowerCase().includes('laila') ||
      v.name.toLowerCase().includes('tarik')
  );
}

export function stopAllAudio(): void {
  currentPlayToken += 1;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (currentAudioElement) {
    try {
      currentAudioElement.pause();
      currentAudioElement.src = '';
    } catch {
      // ignore
    }
    currentAudioElement = null;
  }
}

export interface ArabicAudioCallbacks {
  onStart?: () => void;
  onEnd?: () => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

/**
 * Speak Arabic text using browser Web Speech API with automatic fallback to universal online stream.
 */
export function speakArabicBrowser(
  text: string,
  rate = 0.9,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (err: string) => void,
  tokenOverride?: number
): void {
  if (typeof window === 'undefined') {
    onEnd?.();
    return;
  }

  const token = tokenOverride ?? ++currentPlayToken;
  const cleanText = text.replace(/↔/g, ' ثم ').replace(/[-_]/g, ' ').trim();
  if (!cleanText) {
    onEnd?.();
    return;
  }

  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  const arabicVoices = getArabicVoices();

  if (!synth || arabicVoices.length === 0) {
    onEnd?.();
    onError?.('تعذر تشغيل الصوت التلقائي: لا يوجد صوت عربي متاح في هذا المتصفح.');
    return;
  }

  let finished = false;
  const finish = () => {
    if (token !== currentPlayToken || finished) return;
    finished = true;
    onEnd?.();
  };

  try {
    if (synth.paused) synth.resume();
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'ar-SA';
    utterance.rate = rate;
    utterance.pitch = 1.0;

    const preferred =
      arabicVoices.find((v) => v.lang === 'ar-SA') ||
      arabicVoices.find(
        (v) =>
          v.name.toLowerCase().includes('maged') || v.name.toLowerCase().includes('google')
      ) ||
      arabicVoices[0];
    if (preferred) utterance.voice = preferred;

    utterance.onstart = () => {
      if (token === currentPlayToken) onStart?.();
    };
    utterance.onend = () => finish();
    utterance.onerror = (e: SpeechSynthesisErrorEvent) => {
      if (e?.error === 'interrupted' || e?.error === 'canceled') return;
      finish();
      onError?.('تعذر تشغيل الصوت عبر المتصفح.');
    };

    window.setTimeout(() => {
      if (token !== currentPlayToken || finished) return;
      try {
        synth.speak(utterance);
        if (synth.paused) synth.resume();
      } catch {
        finish();
        onError?.('تعذر تشغيل الصوت عبر المتصفح.');
      }
    }, 40);

    window.setTimeout(() => {
      if (token === currentPlayToken && !synth.speaking && !finished) {
        finish();
        onError?.('لم يبدأ النطق في المتصفح. جرّب الضغط مرة أخرى.');
      }
    }, 900);
  } catch {
    finish();
    onError?.('تعذر تشغيل الصوت عبر المتصفح.');
  }
}

/**
 * Universal Arabic Audio Stream endpoint (/api/tts-stream).
 * Works across Chrome, Safari, iPhone, Android, Windows, Linux without local Arabic voices.
 */
export function playUniversalArabicStream(
  text: string,
  rate = 1.0,
  onStart?: () => void,
  onEnd?: () => void,
  onError?: (err: string) => void,
  tokenOverride?: number
): void {
  const token = tokenOverride ?? (() => {
    stopAllAudio();
    return currentPlayToken;
  })();

  const cleanText = text.replace(/↔/g, ' ثم ').replace(/[-_]/g, ' ').trim();
  if (!cleanText) {
    onEnd?.();
    return;
  }

  const streamUrl = `/api/tts-stream?text=${encodeURIComponent(cleanText)}`;
  const audio = new Audio(streamUrl);
  currentAudioElement = audio;
  audio.playbackRate = rate < 0.85 ? 0.75 : 1.0;

  let started = false;
  const markStarted = () => {
    if (token !== currentPlayToken || started) return;
    started = true;
    onStart?.();
  };

  let fallbackTriggered = false;
  const fallbackToBrowser = () => {
    if (token !== currentPlayToken || fallbackTriggered) return;
    fallbackTriggered = true;
    if (currentAudioElement === audio) currentAudioElement = null;
    speakArabicBrowser(cleanText, rate, onStart, onEnd, onError, token);
  };

  audio.onplay = markStarted;
  audio.onplaying = markStarted;
  audio.onended = () => {
    if (token !== currentPlayToken) return;
    if (currentAudioElement === audio) currentAudioElement = null;
    onEnd?.();
  };
  audio.onerror = fallbackToBrowser;

  const playPromise = audio.play();
  if (playPromise !== undefined) {
    playPromise.catch((err) => {
      if (token !== currentPlayToken) return;
      if (err && (err as DOMException).name === 'AbortError') return;
      fallbackToBrowser();
    });
  }
}

/**
 * Play high-fidelity Arabic speech via server Gemini Studio Voice (/api/tts) with memory cache.
 * Automatically falls back to /api/tts-stream -> browser speechSynthesis if unavailable.
 */
export async function speakArabicGemini(
  text: string,
  slow = false,
  callbacks: ArabicAudioCallbacks = {}
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) {
    callbacks.onEnd?.();
    return;
  }

  stopAllAudio();
  const token = currentPlayToken;
  const cacheKey = `${slow ? 'slow' : 'norm'}:${cleanText}`;

  const playDataUrl = (dataUrl: string) => {
    if (token !== currentPlayToken) return;
    const audio = new Audio(dataUrl);
    currentAudioElement = audio;

    audio.onplay = () => {
      if (token === currentPlayToken) callbacks.onStart?.();
    };
    audio.onended = () => {
      if (token !== currentPlayToken) return;
      if (currentAudioElement === audio) currentAudioElement = null;
      callbacks.onEnd?.();
    };
    audio.onerror = () => {
      if (token !== currentPlayToken) return;
      if (currentAudioElement === audio) currentAudioElement = null;
      playUniversalArabicStream(
        cleanText,
        slow ? 0.75 : 1.0,
        callbacks.onStart,
        callbacks.onEnd,
        callbacks.onError,
        token
      );
    };
    audio.play().catch((err) => {
      if (token !== currentPlayToken) return;
      if (err && (err as DOMException).name === 'AbortError') return;
      if (currentAudioElement === audio) currentAudioElement = null;
      playUniversalArabicStream(
        cleanText,
        slow ? 0.75 : 1.0,
        callbacks.onStart,
        callbacks.onEnd,
        callbacks.onError,
        token
      );
    });
  };

  const cached = geminiTtsCache.get(cacheKey);
  if (cached) {
    playDataUrl(cached);
    return;
  }

  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: cleanText, slow }),
    });

    if (token !== currentPlayToken) return;

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      success?: boolean;
      audioBase64?: string;
      mimeType?: string;
    };

    if (!data.success || !data.audioBase64) {
      throw new Error('empty tts audio');
    }

    const dataUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
    if (geminiTtsCache.size >= 40) {
      const oldestKey = geminiTtsCache.keys().next().value;
      if (oldestKey) geminiTtsCache.delete(oldestKey);
    }
    geminiTtsCache.set(cacheKey, dataUrl);
    playDataUrl(dataUrl);
  } catch {
    if (token !== currentPlayToken) return;
    playUniversalArabicStream(
      cleanText,
      slow ? 0.75 : 1.0,
      callbacks.onStart,
      callbacks.onEnd,
      callbacks.onError,
      token
    );
  }
}

/**
 * Play custom teacher audio URL with multi-mirror fallback (exact spoke-2 chain):
 * 1. Direct data/blob URL
 * 2. /api/proxy-media?id=<driveId>&type=audio
 * 3. drive.usercontent.google.com/download?id=<driveId>&export=download&authuser=0
 * 4. drive.google.com/uc?export=download&id=<driveId>
 * 5. Automatic fallback to /api/tts-stream -> browser speechSynthesis
 */
export function playCustomAudio(
  url: string,
  fallbackText: string,
  rate = 0.9,
  callbacks: ArabicAudioCallbacks = {}
): void {
  stopAllAudio();
  const token = currentPlayToken;

  const candidateUrls = getAlternativeAudioUrls(url);
  if (candidateUrls.length === 0) {
    playUniversalArabicStream(
      fallbackText,
      rate,
      callbacks.onStart,
      callbacks.onEnd,
      callbacks.onError,
      token
    );
    return;
  }

  let attemptIndex = 0;

  const tryNextCandidate = () => {
    if (token !== currentPlayToken) return;

    if (attemptIndex >= candidateUrls.length) {
      callbacks.onNotice?.('تعذر فتح رابط صوت المعلم — تم التشغيل بالنطق الآلي البديل.');
      playUniversalArabicStream(
        fallbackText,
        rate,
        callbacks.onStart,
        callbacks.onEnd,
        callbacks.onError,
        token
      );
      return;
    }

    const currentUrl = candidateUrls[attemptIndex++];
    let movedOn = false;
    const advance = () => {
      if (token !== currentPlayToken || movedOn) return;
      movedOn = true;
      if (currentAudioElement === audio) currentAudioElement = null;
      tryNextCandidate();
    };

    let audio: HTMLAudioElement;
    try {
      audio = new Audio(currentUrl);
    } catch {
      movedOn = true;
      tryNextCandidate();
      return;
    }

    currentAudioElement = audio;
    if (rate < 0.85) {
      audio.playbackRate = 0.75;
    }

    let started = false;
    audio.onplay = () => {
      if (token !== currentPlayToken || started) return;
      started = true;
      callbacks.onStart?.();
    };
    audio.onended = () => {
      if (token !== currentPlayToken) return;
      if (currentAudioElement === audio) currentAudioElement = null;
      callbacks.onEnd?.();
    };
    audio.onerror = advance;

    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise.catch((err) => {
        if (token !== currentPlayToken) return;
        if (err && (err as DOMException).name === 'AbortError') return;
        advance();
      });
    }
  };

  tryNextCandidate();
}

/**
 * Unified playback entry point for Dictation & Pronunciation cards:
 * - Plays teacher audioUrl (with multi-mirror Drive fallback) if provided
 * - Otherwise plays Gemini Studio Voice (/api/tts) -> /api/tts-stream -> browser Arabic TTS
 */
export async function playArabicLessonAudio(options: {
  audioUrl?: string;
  text: string;
  slow?: boolean;
  callbacks?: ArabicAudioCallbacks;
}): Promise<void> {
  const { audioUrl, text, slow = false, callbacks = {} } = options;
  const trimmedUrl = (audioUrl || '').trim();
  const speechText = (text || '').trim();

  if (trimmedUrl) {
    playCustomAudio(trimmedUrl, speechText, slow ? 0.7 : 1.0, callbacks);
    return;
  }

  if (!speechText) {
    callbacks.onError?.('لا يوجد رابط صوت أو نص للنطق في هذا التمرين.');
    return;
  }

  await speakArabicGemini(speechText, slow, callbacks);
}
