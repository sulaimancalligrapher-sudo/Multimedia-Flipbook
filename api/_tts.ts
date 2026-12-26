import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import {
  audioAi,
  extractGeminiHttpStatus,
  flushAiUsageBestEffort,
  isModelIn429Cooldown,
  recordAiCall,
} from './_aiUsage.js';
import { readJsonBody, type ApiRequest, type ApiResponse } from './_shared.js';

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
const GROQ_TTS_MODEL = 'canopylabs/orpheus-arabic-saudi';
const GROQ_TTS_CATALOG_KEY = 'groq/orpheus-arabic-saudi';
const AZURE_TTS_CATALOG_KEY = 'azure/speech-tts';
const EDGE_TTS_CATALOG_KEY = 'edge/neural-tts';
const GOOGLE_STREAM_CATALOG_KEY = 'google/tts-stream';

export type TtsEngine = 'auto' | 'gemini' | 'azure' | 'edge' | 'groq' | 'stream';
type TtsLang = 'ar' | 'en' | 'th';

function normalizeTtsLang(raw: unknown): TtsLang {
  const s = String(raw || 'ar').trim().toLowerCase();
  if (s === 'en' || s.startsWith('en-')) return 'en';
  if (s === 'th' || s.startsWith('th-')) return 'th';
  return 'ar';
}

function normalizeTtsEngine(raw: unknown): TtsEngine {
  const s = String(raw || 'auto').trim().toLowerCase();
  if (s === 'gemini' || s === 'azure' || s === 'edge' || s === 'groq' || s === 'stream') {
    return s;
  }
  return 'auto';
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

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

const TTS_LANG_CONFIG: Record<
  TtsLang,
  { bcp47: string; tl: string; neuralVoice: string; style: string; slowStyle: string }
> = {
  ar: {
    bcp47: 'ar-SA',
    tl: 'ar',
    neuralVoice: 'ar-SA-HamedNeural',
    style:
      'Clear, articulate classical Arabic teacher. Read ONLY the provided text verbatim with accurate pronunciation and diacritics. Do not add any introduction or extra words.',
    slowStyle:
      'Very slow, crystal-clear classical Arabic teacher for beginners. Read ONLY the provided text verbatim with accurate diacritics. Do not add any introduction or extra words.',
  },
  en: {
    bcp47: 'en-US',
    tl: 'en',
    neuralVoice: 'en-US-AriaNeural',
    style:
      'Clear, friendly, articulate English teacher. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
    slowStyle:
      'Very slow, clear English teacher for beginners. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
  },
  th: {
    bcp47: 'th-TH',
    tl: 'th',
    neuralVoice: 'th-TH-PremwadeeNeural',
    style:
      'Clear, friendly, articulate Thai teacher. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
    slowStyle:
      'Very slow, clear Thai teacher for beginners. Read ONLY the provided text verbatim. Do not add any introduction or extra words.',
  },
};

type SynthResult = {
  ok: boolean;
  provider?: 'gemini' | 'azure' | 'edge' | 'groq' | 'stream';
  audioBase64?: string;
  mimeType?: string;
  statusCode: number;
  quotaExhausted?: boolean;
  error?: string;
};

async function synthesizeWithGemini(text: string, lang: TtsLang, slow: boolean): Promise<SynthResult> {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    return { ok: false, statusCode: 503, error: 'مفتاح GEMINI_API_KEY غير مضبوط في الخادم.' };
  }
  if (isModelIn429Cooldown(TTS_MODEL)) {
    return {
      ok: false,
      statusCode: 429,
      quotaExhausted: true,
      error: 'انتهت حصة Gemini الصوتية اليومية (10/يوم). يمكنك اختيار محرك آخر (Azure / Edge / Groq) أو البث البديل.',
    };
  }
  const langCfg = TTS_LANG_CONFIG[lang];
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
      return { ok: false, statusCode: 500, error: 'لم يُرجع Gemini ملف صوت.' };
    }

    recordAiCall({
      model: TTS_MODEL,
      feature: 'tts',
      ok: true,
      statusCode: 200,
      ...tok,
    });
    await flushAiUsageBestEffort();

    return {
      ok: true,
      provider: 'gemini',
      statusCode: 200,
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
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
    return {
      ok: false,
      statusCode,
      quotaExhausted: statusCode === 429,
      error:
        statusCode === 429
          ? 'انتهت حصة Gemini الصوتية اليومية (10/يوم). يمكنك اختيار محرك آخر (Azure / Edge / Groq) أو البث البديل.'
          : `تعذر توليد الصوت عبر Gemini: ${message}`,
    };
  }
}

async function synthesizeWithAzure(text: string, lang: TtsLang, slow: boolean): Promise<SynthResult> {
  const key = String(process.env.AZURE_SPEECH_KEY || '').trim();
  const region = String(process.env.AZURE_SPEECH_REGION || '').trim();
  if (!key || !region) {
    return {
      ok: false,
      statusCode: 503,
      error: 'مفاتيح Azure غير مضبوطة (أضف AZURE_SPEECH_KEY و AZURE_SPEECH_REGION في البيئة).',
    };
  }
  const langCfg = TTS_LANG_CONFIG[lang];
  const rate = slow ? '-25%' : '0%';
  const ssml = `<speak version='1.0' xml:lang='${langCfg.bcp47}'><voice xml:lang='${langCfg.bcp47}' name='${langCfg.neuralVoice}'><prosody rate='${rate}'>${escapeXml(
    text.slice(0, 1000)
  )}</prosody></voice></speak>`;

  try {
    const resp = await fetch(
      `https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
          'User-Agent': 'arabic-flipbook-tts',
        },
        body: ssml,
      }
    );
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      recordAiCall({
        model: AZURE_TTS_CATALOG_KEY,
        feature: 'tts',
        ok: false,
        statusCode: resp.status,
        errorMessage: errText.slice(0, 240) || `HTTP ${resp.status}`,
      });
      await flushAiUsageBestEffort();
      return {
        ok: false,
        statusCode: resp.status,
        quotaExhausted: resp.status === 429,
        error: `تعذر التوليد عبر Azure (${resp.status}): ${errText.slice(0, 140)}`,
      };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    recordAiCall({
      model: AZURE_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: true,
      statusCode: 200,
    });
    await flushAiUsageBestEffort();
    return {
      ok: true,
      provider: 'azure',
      statusCode: 200,
      audioBase64: buf.toString('base64'),
      mimeType: 'audio/mpeg',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Azure TTS error';
    recordAiCall({
      model: AZURE_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: false,
      statusCode: 500,
      errorMessage: msg,
    });
    await flushAiUsageBestEffort();
    return { ok: false, statusCode: 500, error: `خطأ اتصال مع Azure Speech: ${msg}` };
  }
}

async function synthesizeWithEdge(text: string, lang: TtsLang, slow: boolean): Promise<SynthResult> {
  const langCfg = TTS_LANG_CONFIG[lang];
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 12000, synthesisTimeoutMs: 25000 });
  try {
    await tts.setMetadata(langCfg.neuralVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text.slice(0, 1000), {
      rate: slow ? '-25%' : '+0%',
    });
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on('end', () => resolve());
      audioStream.on('error', (e: Error) => reject(e));
    });
    const combined = Buffer.concat(chunks);
    if (combined.length < 120) {
      throw new Error('ملف صوت Edge فارغ');
    }
    recordAiCall({
      model: EDGE_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: true,
      statusCode: 200,
    });
    await flushAiUsageBestEffort();
    return {
      ok: true,
      provider: 'edge',
      statusCode: 200,
      audioBase64: combined.toString('base64'),
      mimeType: 'audio/mpeg',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Edge TTS error';
    recordAiCall({
      model: EDGE_TTS_CATALOG_KEY,
      feature: 'tts',
      ok: false,
      statusCode: 500,
      errorMessage: msg,
    });
    await flushAiUsageBestEffort();
    return {
      ok: false,
      statusCode: 500,
      error: `تعذر التوليد عبر Edge TTS (قد يكون محجوباً مؤقتاً): ${msg}`,
    };
  } finally {
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}

async function synthesizeArabicWithGroq(text: string): Promise<SynthResult> {
  const groqKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!groqKey) {
    return {
      ok: false,
      statusCode: 503,
      error: 'مفتاح GROQ_API_KEY غير مضبوط في البيئة.',
    };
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
        quotaExhausted: resp.status === 429,
        error: errText.slice(0, 200) || `Groq HTTP ${resp.status}`,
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
      provider: 'groq',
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

async function fetchGoogleStreamBuffer(text: string, lang: TtsLang): Promise<Buffer | null> {
  const tl = TTS_LANG_CONFIG[lang].tl;
  const chunks = splitTextForTtsStream(text.slice(0, 600));
  if (chunks.length === 0) return null;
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
    if (!upstream.ok) return null;
    buffers.push(Buffer.from(await upstream.arrayBuffer()));
  }
  return Buffer.concat(buffers);
}

/**
 * Multi-engine TTS endpoint:
 * - GET: returns available/configured engines status
 * - POST: { text, lang, slow, engine: 'auto' | 'gemini' | 'azure' | 'edge' | 'groq' | 'stream' }
 */
export async function handleTts(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'POST').toUpperCase();
  if (method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (method === 'GET') {
    res.status(200).json({
      success: true,
      engines: {
        gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
        azure: Boolean(process.env.AZURE_SPEECH_KEY?.trim() && process.env.AZURE_SPEECH_REGION?.trim()),
        groq: Boolean(process.env.GROQ_API_KEY?.trim()),
        edge: true,
        stream: true,
      },
    });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const text = String(body.text || '').trim();
  const slow = Boolean(body.slow);
  const lang = normalizeTtsLang(body.lang);
  const engine = normalizeTtsEngine(body.engine);

  if (!text) {
    res.status(400).json({ success: false, error: 'يرجى إدخال نص للقراءة.' });
    return;
  }

  const sendResult = (r: SynthResult) => {
    if (r.ok && r.audioBase64) {
      res.status(200).json({
        success: true,
        lang,
        provider: r.provider,
        audioBase64: r.audioBase64,
        mimeType: r.mimeType || 'audio/mpeg',
      });
      return;
    }
    res.status(r.statusCode || 500).json({
      success: false,
      quotaExhausted: Boolean(r.quotaExhausted),
      error: r.error || 'تعذر توليد الصوت.',
    });
  };

  // Explicit single-engine routing (user chooses exactly which site to test)
  if (engine === 'gemini') {
    sendResult(await synthesizeWithGemini(text, lang, slow));
    return;
  }
  if (engine === 'azure') {
    sendResult(await synthesizeWithAzure(text, lang, slow));
    return;
  }
  if (engine === 'edge') {
    sendResult(await synthesizeWithEdge(text, lang, slow));
    return;
  }
  if (engine === 'groq') {
    if (lang !== 'ar') {
      res.status(400).json({
        success: false,
        error: 'محرك Groq المتاح حالياً مخصص للغة العربية فقط (لهجة سعودية). اختر Gemini أو Azure أو Edge للإنجليزية والتايلاندية.',
      });
      return;
    }
    sendResult(await synthesizeArabicWithGroq(text));
    return;
  }
  if (engine === 'stream') {
    try {
      const buf = await fetchGoogleStreamBuffer(text, lang);
      if (!buf || buf.length < 100) {
        recordAiCall({ model: GOOGLE_STREAM_CATALOG_KEY, feature: 'tts', ok: false, statusCode: 500, errorMessage: 'Stream empty' });
        await flushAiUsageBestEffort();
        res.status(500).json({ success: false, error: 'تعذر جلب الصوت من البث البديل.' });
        return;
      }
      recordAiCall({ model: GOOGLE_STREAM_CATALOG_KEY, feature: 'tts', ok: true, statusCode: 200 });
      await flushAiUsageBestEffort();
      res.status(200).json({
        success: true,
        lang,
        provider: 'stream',
        audioBase64: buf.toString('base64'),
        mimeType: 'audio/mpeg',
      });
    } catch (err) {
      res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Stream error' });
    }
    return;
  }

  // Auto mode: Gemini -> Azure (if configured) -> Groq (AR only, if configured).
  // Never silently falls back to robotic Google Translate TTS or unofficial Edge TTS.
  let lastError = 'لا يوجد محرك صوت مفعّل حالياً.';
  let quotaExhausted = false;

  if (process.env.GEMINI_API_KEY?.trim()) {
    const g = await synthesizeWithGemini(text, lang, slow);
    if (g.ok) {
      sendResult(g);
      return;
    }
    lastError = g.error || lastError;
    if (g.quotaExhausted) quotaExhausted = true;
  }

  if (process.env.AZURE_SPEECH_KEY?.trim() && process.env.AZURE_SPEECH_REGION?.trim()) {
    const az = await synthesizeWithAzure(text, lang, slow);
    if (az.ok) {
      sendResult(az);
      return;
    }
    lastError = az.error || lastError;
    if (az.quotaExhausted) quotaExhausted = true;
  }

  if (lang === 'ar' && process.env.GROQ_API_KEY?.trim() && !isModelIn429Cooldown(GROQ_TTS_CATALOG_KEY)) {
    const gr = await synthesizeArabicWithGroq(text);
    if (gr.ok) {
      sendResult(gr);
      return;
    }
    lastError = gr.error || lastError;
    if (gr.quotaExhausted) quotaExhausted = true;
  }

  res.status(quotaExhausted ? 429 : 500).json({
    success: false,
    quotaExhausted: true,
    error: lastError,
  });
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
  try {
    const combined = await fetchGoogleStreamBuffer(rawText, lang);
    if (!combined || combined.length < 100) {
      recordAiCall({ model: GOOGLE_STREAM_CATALOG_KEY, feature: 'tts', ok: false, statusCode: 500, errorMessage: 'Stream failed' });
      await flushAiUsageBestEffort();
      res.status(502).send('Failed to fetch TTS stream');
      return;
    }
    recordAiCall({ model: GOOGLE_STREAM_CATALOG_KEY, feature: 'tts', ok: true, statusCode: 200 });
    await flushAiUsageBestEffort();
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
