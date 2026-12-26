import {
  audioAi,
  extractGeminiHttpStatus,
  flushAiUsageBestEffort,
  isModelIn429Cooldown,
  recordAiCall,
} from './_aiUsage.js';
import { readJsonBody, type ApiRequest, type ApiResponse } from './_shared.js';

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

function extractUsageTokens(interaction: unknown): {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
} {
  const usage = (interaction as { usage?: Record<string, unknown> } | null)?.usage || {};
  const promptTokens =
    Number(usage.input_tokens ?? usage.prompt_tokens ?? usage.promptTokenCount ?? 0) || 0;
  const candidatesTokens =
    Number(usage.output_tokens ?? usage.completion_tokens ?? usage.candidatesTokenCount ?? 0) || 0;
  const totalTokens =
    Number(usage.total_tokens ?? usage.totalTokenCount ?? promptTokens + candidatesTokens) || 0;
  return { promptTokens, candidatesTokens, totalTokens };
}

function getQueryParam(req: ApiRequest, key: string): string {
  const val = req.query?.[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val[0]) return String(val[0]).trim();
  return '';
}

function splitTextForTtsStream(text: string, maxLen = 170): string[] {
  const clean = text.replace(/↔/g, ' ثم ').replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  const words = clean.split(' ');
  let current = '';

  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxLen) {
      current += ' ' + w;
    } else {
      chunks.push(current);
      current = w;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

type TtsLang = 'ar' | 'en' | 'th';

function normalizeTtsLang(raw: unknown): TtsLang {
  const s = String(raw || 'ar').trim().toLowerCase();
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s === 'th' || s.startsWith('th-')) return 'th';
  return 'ar';
}

const TTS_LANG_CONFIG: Record<
  TtsLang,
  { bcp47: string; tl: string; style: string; slowStyle: string }
> = {
  ar: {
    bcp47: 'ar-SA',
    tl: 'ar',
    style: 'Clear, articulate classical Arabic teacher. Read ONLY the provided text verbatim with accurate pronunciation and diacritics. Do not add any introduction or extra words.',
    slowStyle: 'Very slow, crystal-clear classical Arabic teacher for beginners. Read ONLY the provided text verbatim with accurate diacritics. Do not add any introduction or extra words.',
  },
  en: {
    bcp47: 'en-US',
    tl: 'en',
    style: 'Clear, friendly, articulate English teacher. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
    slowStyle: 'Very slow, clear English teacher for beginners. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
  },
  th: {
    bcp47: 'th-TH',
    tl: 'th',
    style: 'Clear, friendly, articulate Thai teacher. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
    slowStyle: 'Very slow, clear Thai teacher for beginners. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
  },
};

const GROQ_TTS_MODEL = 'canopylabs/orpheus-arabic-saudi';
const GROQ_TTS_CATALOG_KEY = 'groq/orpheus-arabic-saudi';

async function synthesizeArabicWithGroq(
  text: string
): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; statusCode: number; error?: string }> {
  const groqKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!groqKey) {
    return { ok: false, statusCode: 503, error: 'مفتاح GROQ_API_KEY غير مضبوط.' };
  }
  const clean = text.trim().slice(0, 200);
  if (!clean) {
    return { ok: false, statusCode: 400, error: 'النص فارغ.' };
  }
  try {
    const resp = await fetch('https://api.groq.com/openai/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${groqKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: GROQ_TTS_MODEL,
        input: clean,
        voice: 'abdullah',
        response_format: 'wav',
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      recordAiCall({
        model: GROQ_TTS_CATALOG_KEY,
        feature: 'tts',
        ok: false,
        statusCode: resp.status,
        errorMessage: errText.slice(0, 240) || `HTTP ${resp.status}`,
      });
      await flushAiUsageBestEffort();
      return {
        ok: false,
        statusCode: resp.status,
        error: errText.slice(0, 240) || `Groq HTTP ${resp.status}`,
      };
    }
    const arrayBuf = await resp.arrayBuffer();
    const audioBase64 = Buffer.from(arrayBuf).toString('base64');
    recordAiCall({
      model: GROQ_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: true,
      statusCode: 200,
    });
    await flushAiUsageBestEffort();
    return {
      ok: true,
      statusCode: 200,
      audioBase64,
      mimeType: 'audio/wav',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Groq TTS error';
    recordAiCall({
      model: GROQ_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: false,
      statusCode: 500,
      errorMessage: msg,
    });
    await flushAiUsageBestEffort();
    return { ok: false, statusCode: 500, error: msg };
  }
}

/**
 * High-fidelity multi-language TTS (AR/EN/TH) via Gemini Studio Voice (gemini-3.8-flash-lite-tts, voice: Kore)
 * with automatic Groq Arabic TTS fallback (canopylabs/orpheus-arabic-saudi, voice: abdullah) on 429/cooldown.
 */
export async function handleTts(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'POST').toUpperCase() === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const text = String(body.text || '').trim();
  const slow = Boolean(body.slow);
  const lang = normalizeTtsLang(body.lang);
  const langCfg = TTS_LANG_CONFIG[lang];

  if (!text) {
    res.status(400).json({ success: false, error: 'يرجى إدخال نص للقراءة.' });
    return;
  }

  const tryGroqFallback = async (reason: string) => {
    if (lang === 'ar' && process.env.GROQ_API_KEY?.trim() && !isModelIn429Cooldown(GROQ_TTS_CATALOG_KEY)) {
      const g = await synthesizeArabicWithGroq(text);
      if (g.ok && g.audioBase64) {
        res.status(200).json({
          success: true,
          lang: 'ar',
          provider: 'groq',
          audioBase64: g.audioBase64,
          mimeType: g.mimeType || 'audio/wav',
        });
        return true;
      }
    }
    res.status(429).json({
      success: false,
      quotaExhausted: true,
      error: reason,
    });
    return false;
  };

  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  if (!hasGeminiKey) {
    if (lang === 'ar' && process.env.GROQ_API_KEY?.trim()) {
      await tryGroqFallback('مفتاح Gemini API غير متوفر، وتعذر التوليد عبر Groq.');
      return;
    }
    res.status(503).json({
      success: false,
      error: 'مفتاح Gemini API غير متوفر في الخادم.',
    });
    return;
  }

  if (isModelIn429Cooldown(TTS_MODEL)) {
    await tryGroqFallback('انتهت حصة Gemini الصوتية اليومية (10/يوم). يمكنك استخدام البث البديل أو رفع/تسجيل صوت.');
    return;
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: TTS_MODEL,
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: slow ? langCfg.slowStyle : langCfg.style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: langCfg.bcp47,
            voice: 'Kore',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    const tok = extractUsageTokens(interaction);

    if (!audio?.data) {
      recordAiCall({
        model: TTS_MODEL,
        feature: 'tts',
        ok: false,
        statusCode: 500,
        errorMessage: 'لم يتم توليد الصوت',
      });
      await flushAiUsageBestEffort();
      await tryGroqFallback('تعذر توليد الصوت عبر Gemini.');
      return;
    }

    recordAiCall({
      model: TTS_MODEL,
      feature: 'tts',
      ok: true,
      statusCode: 200,
      ...tok,
    });
    await flushAiUsageBestEffort();

    res.status(200).json({
      success: true,
      lang,
      provider: 'gemini',
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    const statusCode = extractGeminiHttpStatus(err) || 500;
    const message = err instanceof Error ? err.message : 'خطأ';
    recordAiCall({
      model: TTS_MODEL,
      feature: 'tts',
      ok: false,
      statusCode,
      errorMessage: message,
    });
    await flushAiUsageBestEffort();
    if (statusCode === 429) {
      await tryGroqFallback('انتهت حصة Gemini الصوتية اليومية (10/يوم). يمكنك استخدام البث البديل أو رفع/تسجيل صوت.');
      return;
    }
    res.status(500).json({
      success: false,
      error: `تعذر توليد الصوت بالذكاء الاصطناعي: ${message}`,
    });
  }
}

/**
 * Universal Multi-Language Audio Stream endpoint (AR / EN / TH).
 * Proxies Google Translate TTS server-side without CORS or Referer blocks.
 */
export async function handleTtsStream(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  const rawText = getQueryParam(req, 'text');
  if (!rawText) {
    res.status(400).send('Missing text parameter');
    return;
  }

  const lang = normalizeTtsLang(getQueryParam(req, 'lang'));
  const tl = TTS_LANG_CONFIG[lang].tl;

  const chunks = splitTextForTtsStream(rawText.slice(0, 600));
  if (chunks.length === 0) {
    res.status(400).send('Empty text parameter');
    return;
  }

  try {
    const buffers: Buffer[] = [];
    for (const part of chunks) {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(
        tl
      )}&client=tw-ob&q=${encodeURIComponent(part)}`;
      const upstream = await fetch(ttsUrl, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Failed to fetch TTS stream');
        return;
      }
      buffers.push(Buffer.from(await upstream.arrayBuffer()));
    }

    const combined = Buffer.concat(buffers);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', combined.length.toString());
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200);
    const rawRes = res as unknown as {
      send?: (body: Buffer) => void;
      end: (body?: Buffer) => void;
    };
    if (typeof rawRes.send === 'function') {
      rawRes.send(combined);
    } else {
      rawRes.end(combined);
    }
  } catch (err) {
    console.error('[tts-stream] error:', err);
    if (!res.headersSent) {
      res.status(500).send('Internal server error');
    }
  }
}
