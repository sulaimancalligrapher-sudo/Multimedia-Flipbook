/**
 * Arabic pronunciation verification and cross-browser audio recording helpers
 * modeled after spoke-2's interactive video audio verification workflow.
 */

const TASHKEEL_REGEX = /[\u064B-\u0652\u0670\u0640]/g;

export function normalizeArabicPlain(text: string): string {
  return (text || '')
    .replace(TASHKEEL_REGEX, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[.,!؟;:_#%&*()<>[\]{}"'،؛]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getLevenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const matrix: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) matrix[i][0] = i;
  for (let j = 0; j <= m; j++) matrix[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[n][m];
}

export interface PronunciationVerifyResult {
  matched: boolean;
  score: number;
  cleanSpoken: string;
}

export function verifyVideoAudioPronunciation(
  targetText: string,
  spokenText: string
): PronunciationVerifyResult {
  const cleanRawSpoken = (spokenText || '').trim();
  const cleanTarget = normalizeArabicPlain(targetText);
  const cleanSpoken = normalizeArabicPlain(cleanRawSpoken);

  if (!cleanTarget || !cleanSpoken) {
    return { matched: false, score: 0, cleanSpoken: cleanRawSpoken };
  }

  if (cleanTarget === cleanSpoken || cleanSpoken.includes(cleanTarget)) {
    return { matched: true, score: 100, cleanSpoken: cleanRawSpoken };
  }

  const maxLen = Math.max(cleanTarget.length, cleanSpoken.length, 1);
  const dist = getLevenshteinDistance(cleanTarget, cleanSpoken);
  const charScore = Math.max(0, Math.round((1 - dist / maxLen) * 100));

  const targetTokens = cleanTarget.split(' ').filter(Boolean);
  const spokenTokens = cleanSpoken.split(' ').filter(Boolean);
  let tokenRatio = 0;
  if (targetTokens.length > 0 && spokenTokens.length > 0) {
    const matchedTokens = targetTokens.filter((tt) =>
      spokenTokens.some((st) => {
        if (st === tt || st.includes(tt) || tt.includes(st)) return true;
        const maxTok = Math.max(tt.length, st.length, 1);
        const tokDist = getLevenshteinDistance(tt, st);
        return tokDist / maxTok <= 0.34;
      })
    ).length;
    tokenRatio = Math.round((matchedTokens / targetTokens.length) * 100);
  }

  const bestScore = Math.max(charScore, tokenRatio);
  return {
    matched: bestScore >= 70,
    score: bestScore,
    cleanSpoken: cleanRawSpoken,
  };
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

export interface SpeechPulseAnalysis {
  pulses: number;
  totalDuration: number;
  speechDuration: number;
}

/**
 * Physical audio energy burst detector to catch silent/empty recordings.
 */
export async function detectSpeechPulseAnalysis(audioBlob: Blob): Promise<SpeechPulseAnalysis> {
  if (!audioBlob || audioBlob.size === 0 || typeof window === 'undefined') {
    return { pulses: 0, totalDuration: 0, speechDuration: 0 };
  }
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const AudioCtx = w.AudioContext || w.webkitAudioContext;
  if (!AudioCtx) {
    return { pulses: 1, totalDuration: 1, speechDuration: 0.8 };
  }

  const audioCtx = new AudioCtx();
  try {
    const arrayBuffer = await audioBlob.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const pcm = audioBuffer.getChannelData(0);
    const sr = audioBuffer.sampleRate;
    const totalDuration = pcm.length / sr;

    const frameSize = Math.max(1, Math.floor(sr * 0.015));
    const numFrames = Math.floor(pcm.length / frameSize);
    if (numFrames <= 0) return { pulses: 0, totalDuration, speechDuration: 0 };

    const energies: number[] = [];
    let maxEnergy = 0;
    for (let i = 0; i < numFrames; i++) {
      let sum = 0;
      const offset = i * frameSize;
      for (let j = 0; j < frameSize; j++) {
        const s = pcm[offset + j];
        sum += s * s;
      }
      const rms = Math.sqrt(sum / frameSize);
      energies.push(rms);
      if (rms > maxEnergy) maxEnergy = rms;
    }

    if (maxEnergy < 0.008) {
      return { pulses: 0, totalDuration, speechDuration: 0 };
    }

    const threshold = Math.max(0.015, maxEnergy * 0.14);
    const rawBursts: Array<{ start: number; end: number }> = [];
    let inBurst = false;
    let startIdx = 0;

    for (let i = 0; i < energies.length; i++) {
      if (!inBurst && energies[i] >= threshold) {
        inBurst = true;
        startIdx = i;
      } else if (inBurst && energies[i] < threshold) {
        inBurst = false;
        rawBursts.push({ start: startIdx, end: i });
      }
    }
    if (inBurst) rawBursts.push({ start: startIdx, end: energies.length });

    const merged: Array<{ start: number; end: number }> = [];
    for (const curr of rawBursts) {
      const prev = merged[merged.length - 1];
      if (prev && curr.start - prev.end <= 10) {
        prev.end = curr.end;
      } else {
        merged.push({ ...curr });
      }
    }

    const valid = merged.filter((b) => b.end - b.start >= 6);
    const speechDuration = valid.reduce((acc, b) => acc + (b.end - b.start) * 0.015, 0);
    return {
      pulses: valid.length,
      totalDuration,
      speechDuration,
    };
  } catch {
    return { pulses: 1, totalDuration: 1, speechDuration: 0.8 };
  } finally {
    if (audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}
