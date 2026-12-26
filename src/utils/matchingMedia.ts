import { resolveAudioUrl, resolveImageUrl } from './mediaLinks';

export type QuestionBlockType = 'text' | 'image' | 'audio';

export interface QuestionBlock {
  type: QuestionBlockType;
  value: string;
}

export type MatchingCardType = 'text' | 'image' | 'audio';

export interface ParsedMatchingCard {
  type: MatchingCardType;
  text: string;
  mediaUrl: string;
  imageUrl: string;
  audioUrl: string;
  rawValue: string;
}

const IMAGE_PREFIX_RE = /^(?:صورة|img|image)\s*:\s*/i;
const AUDIO_PREFIX_RE = /^(?:صوت|aud|audio)\s*:\s*/i;
const TEXT_PREFIX_RE = /^(?:نص|text)\s*:\s*/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|webm)(\?.*)?$/i;

export function getDirectImageUrl(raw?: string): string {
  return resolveImageUrl(raw) || String(raw || '').trim();
}

export function getDirectAudioUrl(raw?: string): string {
  return resolveAudioUrl(raw) || String(raw || '').trim();
}

export function parseQuestionBlocks(rawQuestion?: string): QuestionBlock[] {
  const raw = String(rawQuestion || '').trim();
  if (!raw) return [];
  const segments = raw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  const blocks: QuestionBlock[] = [];
  for (const seg of segments) {
    if (IMAGE_PREFIX_RE.test(seg)) {
      const val = seg.replace(IMAGE_PREFIX_RE, '').trim();
      if (val) blocks.push({ type: 'image', value: val });
    } else if (AUDIO_PREFIX_RE.test(seg)) {
      const val = seg.replace(AUDIO_PREFIX_RE, '').trim();
      if (val) blocks.push({ type: 'audio', value: val });
    } else if (TEXT_PREFIX_RE.test(seg)) {
      const val = seg.replace(TEXT_PREFIX_RE, '').trim();
      if (val) blocks.push({ type: 'text', value: val });
    } else if (IMAGE_EXT_RE.test(seg) || seg.startsWith('data:image/')) {
      blocks.push({ type: 'image', value: seg });
    } else if (AUDIO_EXT_RE.test(seg) || seg.startsWith('data:audio/')) {
      blocks.push({ type: 'audio', value: seg });
    } else {
      blocks.push({ type: 'text', value: seg });
    }
  }
  return blocks;
}

export function formatQuestionBlocks(blocks: QuestionBlock[]): string {
  return blocks
    .map((b) => {
      const val = (b.value || '').trim();
      if (!val) return '';
      if (b.type === 'image') return `صورة:${val}`;
      if (b.type === 'audio') return `صوت:${val}`;
      return val;
    })
    .filter(Boolean)
    .join(' | ');
}

export function getQuestionPlainText(rawQuestion?: string): string {
  const blocks = parseQuestionBlocks(rawQuestion);
  const textParts = blocks.filter((b) => b.type === 'text').map((b) => b.value);
  if (textParts.length > 0) return textParts.join(' — ');
  const hasImg = blocks.some((b) => b.type === 'image');
  const hasAud = blocks.some((b) => b.type === 'audio');
  if (hasImg && hasAud) return 'سؤال مصوّر ومسموع (صورة + صوت)';
  if (hasImg) return 'سؤال بالصورة';
  if (hasAud) return 'سؤال صوتي';
  return String(rawQuestion || '').trim();
}

export function parseMatchingCardValue(raw?: string): ParsedMatchingCard {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { type: 'text', text: '', mediaUrl: '', imageUrl: '', audioUrl: '', rawValue: '' };
  }
  const sepIdx = trimmed.indexOf('::');
  const firstPart = (sepIdx !== -1 ? trimmed.slice(0, sepIdx) : trimmed).trim();
  const spokenPart = (sepIdx !== -1 ? trimmed.slice(sepIdx + 2) : '').trim();

  // Check multi-media syntax inside firstPart: "صورة:... ;; صوت:..." (also accepts legacy "|")
  if (firstPart.includes(';;') || firstPart.includes('|')) {
    const segs = firstPart
      .split(/\s*(?:;;|\|)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    let imageUrl = '';
    let audioUrl = '';
    let extraText = '';
    for (const seg of segs) {
      if (IMAGE_PREFIX_RE.test(seg)) {
        imageUrl = seg.replace(IMAGE_PREFIX_RE, '').trim();
      } else if (AUDIO_PREFIX_RE.test(seg)) {
        audioUrl = seg.replace(AUDIO_PREFIX_RE, '').trim();
      } else if (IMAGE_EXT_RE.test(seg) || seg.startsWith('data:image/')) {
        imageUrl = seg;
      } else if (AUDIO_EXT_RE.test(seg) || seg.startsWith('data:audio/')) {
        audioUrl = seg;
      } else if (!extraText) {
        extraText = seg;
      }
    }
    const text = spokenPart || extraText;
    if (imageUrl || audioUrl) {
      return {
        type: imageUrl ? 'image' : 'audio',
        mediaUrl: imageUrl || audioUrl,
        imageUrl,
        audioUrl,
        text,
        rawValue: trimmed,
      };
    }
  }

  if (IMAGE_PREFIX_RE.test(firstPart)) {
    const imageUrl = firstPart.replace(IMAGE_PREFIX_RE, '').trim();
    return {
      type: 'image',
      mediaUrl: imageUrl,
      imageUrl,
      audioUrl: '',
      text: spokenPart,
      rawValue: trimmed,
    };
  }
  if (AUDIO_PREFIX_RE.test(firstPart)) {
    const audioUrl = firstPart.replace(AUDIO_PREFIX_RE, '').trim();
    return {
      type: 'audio',
      mediaUrl: audioUrl,
      imageUrl: '',
      audioUrl,
      text: spokenPart,
      rawValue: trimmed,
    };
  }
  if (IMAGE_EXT_RE.test(firstPart) || firstPart.startsWith('data:image/')) {
    return {
      type: 'image',
      mediaUrl: firstPart,
      imageUrl: firstPart,
      audioUrl: '',
      text: spokenPart,
      rawValue: trimmed,
    };
  }
  if (AUDIO_EXT_RE.test(firstPart) || firstPart.startsWith('data:audio/')) {
    return {
      type: 'audio',
      mediaUrl: firstPart,
      imageUrl: '',
      audioUrl: firstPart,
      text: spokenPart,
      rawValue: trimmed,
    };
  }
  return { type: 'text', text: trimmed, mediaUrl: '', imageUrl: '', audioUrl: '', rawValue: trimmed };
}

export function formatMatchingCardValue(card: {
  type?: MatchingCardType;
  text: string;
  mediaUrl?: string;
  imageUrl?: string;
  audioUrl?: string;
}): string {
  const cleanText = (card.text || '').trim();
  const img = (card.imageUrl || (card.type === 'image' ? card.mediaUrl : '') || '').trim();
  const aud = (card.audioUrl || (card.type === 'audio' ? card.mediaUrl : '') || '').trim();

  if (img && aud) {
    const head = `صورة:${img} ;; صوت:${aud}`;
    return cleanText ? `${head} :: ${cleanText}` : head;
  }
  if (img) {
    return cleanText ? `صورة:${img} :: ${cleanText}` : `صورة:${img}`;
  }
  if (aud) {
    return cleanText ? `صوت:${aud} :: ${cleanText}` : `صوت:${aud}`;
  }
  return cleanText;
}

export function getCardAdminPreview(raw?: string): string {
  const parsed = parseMatchingCardValue(raw);
  if (parsed.imageUrl && parsed.audioUrl) {
    return parsed.text ? `صورة + صوت: ${parsed.text}` : 'صورة + صوت';
  }
  if (parsed.imageUrl) return parsed.text ? `صورة: ${parsed.text}` : 'صورة';
  if (parsed.audioUrl) return parsed.text ? `صوت: ${parsed.text}` : 'ملف صوتي';
  return parsed.text;
}

export function normalizeArabicMatchText(input: string): string {
  return (input || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a: string, b: string): number {
  if (!a) return b.length;
  if (!b) return a.length;
  const dp: number[][] = Array.from({ length: b.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= a.length; j++) dp[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      dp[i][j] =
        b[i - 1] === a[j - 1]
          ? dp[i - 1][j - 1]
          : Math.min(dp[i - 1][j - 1] + 1, dp[i][j - 1] + 1, dp[i - 1][j] + 1);
    }
  }
  return dp[b.length][a.length];
}

export function findBestCandidateMatch(
  transcript: string,
  candidates: string[]
): { candidate: string; score: number } | null {
  const cleanSpoken = normalizeArabicMatchText(transcript);
  if (!cleanSpoken || candidates.length === 0) return null;
  let best: { candidate: string; score: number } | null = null;
  for (const cand of candidates) {
    const cleanCand = normalizeArabicMatchText(cand);
    if (!cleanCand) continue;
    let score = 0;
    if (cleanSpoken === cleanCand) {
      score = 100;
    } else if (cleanSpoken.includes(cleanCand) || cleanCand.includes(cleanSpoken)) {
      const ratio = Math.min(cleanSpoken.length, cleanCand.length) / Math.max(cleanSpoken.length, cleanCand.length, 1);
      score = Math.round(Math.max(82, ratio * 100));
    } else {
      const maxLen = Math.max(cleanSpoken.length, cleanCand.length, 1);
      score = Math.round(Math.max(0, 1 - editDistance(cleanSpoken, cleanCand) / maxLen) * 100);
    }
    if (!best || score > best.score) {
      best = { candidate: cand, score };
    }
  }
  return best;
}

// Cross-browser safe synthesized WAV chimes (works without external files)
const cachedChimes: Partial<Record<'success' | 'error' | 'tap', string>> = {};

function buildWavDataUri(durationSec: number, sampleGen: (t: number) => number): string {
  const sampleRate = 22050;
  const numSamples = Math.max(1, Math.floor(sampleRate * durationSec));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const sample = Math.max(-1, Math.min(1, sampleGen(t)));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export function playMatchingChime(type: 'success' | 'error' | 'tap'): void {
  try {
    if (!cachedChimes[type]) {
      if (type === 'success') {
        cachedChimes.success = buildWavDataUri(0.32, (t) => {
          const env = Math.max(0, 1 - t / 0.32);
          const freq = t < 0.14 ? 587.33 : 880;
          return Math.sin(2 * Math.PI * freq * t) * env * 0.22;
        });
      } else if (type === 'error') {
        cachedChimes.error = buildWavDataUri(0.28, (t) => {
          const env = Math.max(0, 1 - t / 0.28);
          const freq = t < 0.12 ? 260 : 210;
          return Math.sin(2 * Math.PI * freq * t) * env * 0.2;
        });
      } else {
        cachedChimes.tap = buildWavDataUri(0.08, (t) => {
          const env = Math.max(0, 1 - t / 0.08);
          return Math.sin(2 * Math.PI * 520 * t) * env * 0.12;
        });
      }
    }
    const audio = new Audio(cachedChimes[type]);
    void audio.play().catch(() => {
      // autoplay policies may block non-gesture chimes
    });
  } catch {
    // ignore
  }
}
