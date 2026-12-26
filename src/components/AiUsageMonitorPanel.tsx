import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Wifi,
  XCircle,
} from 'lucide-react';
import {
  checkAiProvidersStatus,
  fetchAiUsageReport,
  updateAiUsageConfig,
  type AiStatusResponse,
  type AiUsageReport,
} from '../utils/matchingClient';

const MODEL_META: Record<
  string,
  { title: string; role: string; provider: 'gemini' | 'groq' | 'azure' | 'edge' | 'google' }
> = {
  'gemini-3.5-transcribe': {
    title: 'Gemini 3.5 Transcribe',
    role: 'المستوى الأول — تفريغ صوتي متخصص (v1beta)',
    provider: 'gemini',
  },
  'gemini-helium': {
    title: 'Gemini Helium',
    role: 'المستوى الثاني — احتياطي سريع متعدد الوسائط',
    provider: 'gemini',
  },
  'gemini-3.5-flash-lite': {
    title: 'Gemini 3.5 Flash Lite',
    role: 'المستوى الثالث — احتياطي اقتصادي سريع',
    provider: 'gemini',
  },
  'groq/whisper-large-v3-turbo': {
    title: 'Groq Whisper large-v3-turbo',
    role: 'المستوى الرابع — احتياطي صامت مستقل',
    provider: 'groq',
  },
  'gemini-3.8-flash-lite-tts': {
    title: 'Gemini 3.8 Flash Lite TTS',
    role: 'توليد الصوت (AR/EN/TH) — الحد المجاني 10 طلب/يوم',
    provider: 'gemini',
  },
  'groq/orpheus-arabic-saudi': {
    title: 'Groq Arabic TTS (orpheus-arabic-saudi)',
    role: 'توليد الصوت العربي (لهجة سعودية) — الحد المجاني 100 طلب/يوم',
    provider: 'groq',
  },
  'azure/speech-tts': {
    title: 'Azure Speech Neural TTS (F0)',
    role: 'توليد صوت عصبي (AR/EN/TH) — مجاني 500,000 حرف/شهر',
    provider: 'azure',
  },
  'edge/neural-tts': {
    title: 'Edge Neural TTS (تجريبي مجاني)',
    role: 'أصوات عصبية بدون مفتاح (AR/EN/TH) — غير رسمي للتجربة',
    provider: 'edge',
  },
  'google/tts-stream': {
    title: 'البث البديل (Google Translate TTS)',
    role: 'صوت آلي احتياطي عند الطلب فقط (AR/EN/TH)',
    provider: 'google',
  },
};

interface AiUsageMonitorPanelProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
}

export default function AiUsageMonitorPanel({
  adminToken,
  onSessionExpired,
}: AiUsageMonitorPanelProps) {
  const [report, setReport] = useState<AiUsageReport | null>(null);
  const [limitsDraft, setLimitsDraft] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusResult, setStatusResult] = useState<AiStatusResponse | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadReport = useCallback(
    async (refresh = false) => {
      setLoading(true);
      try {
        const res = await fetchAiUsageReport(adminToken, refresh);
        if (res.reauthRequired) {
          onSessionExpired(res.error);
          return;
        }
        if (res.success && res.config && res.daily) {
          const full = res as AiUsageReport;
          setReport(full);
          setLimitsDraft({ ...full.config.dailyLimits });
        } else {
          setNotice({ ok: false, text: res.error || 'تعذر جلب بيانات مراقب الاستهلاك.' });
        }
      } finally {
        setLoading(false);
      }
    },
    [adminToken, onSessionExpired]
  );

  useEffect(() => {
    void loadReport(true);
  }, [loadReport]);

  const handleTestConnection = async () => {
    setTesting(true);
    setNotice(null);
    try {
      const res = await checkAiProvidersStatus(adminToken);
      setStatusResult(res);
      await loadReport(false);
    } finally {
      setTesting(false);
    }
  };

  const handleSwitchTier = async (tier: 'free' | 'paid') => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateAiUsageConfig(adminToken, { planTier: tier, syncAction: 'push' });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.config && res.daily) {
        const full = res as AiUsageReport;
        setReport(full);
        setLimitsDraft({ ...full.config.dailyLimits });
        setNotice({
          ok: true,
          text: `تم التبديل إلى باقة «${tier === 'paid' ? 'مدفوعة' : 'مجانية'}» ومزامنتها مع ورقة Settings (D:G).`,
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLimits = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateAiUsageConfig(adminToken, {
        dailyLimits: limitsDraft,
        syncAction: 'push',
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.config && res.daily) {
        setReport(res as AiUsageReport);
        setNotice({ ok: true, text: 'تم حفظ الحدود اليومية ومزامنتها مع ورقة Settings (D:G).' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleResetToday = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await updateAiUsageConfig(adminToken, { resetToday: true, syncAction: 'push' });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.config && res.daily) {
        setReport(res as AiUsageReport);
        setNotice({ ok: true, text: 'تم تصفير عدادات اليوم وحفظها في ورقة Settings (D:G).' });
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading && !report) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 flex items-center justify-center gap-3 text-sm text-slate-600">
        <RefreshCw className="w-4 h-4 animate-spin text-sky-600" />
        <span>جارٍ تحميل مراقب استهلاك الذكاء الاصطناعي...</span>
      </div>
    );
  }

  const models = Object.keys(MODEL_META);

  return (
    <div className="space-y-6">
      {/* Header & actions */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-sky-600 shrink-0" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                مراقب استهلاك الذكاء الاصطناعي والنظام الاحتياطي
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                التسلسل التلقائي: Gemini 3.5 Transcribe ← Gemini Helium ← Gemini 3.5 Flash Lite ← Groq Whisper
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
            >
              <Wifi className={`w-3.5 h-3.5 ${testing ? 'animate-pulse' : ''}`} />
              <span>{testing ? 'يفحص الاتصال...' : 'فحص الاتصال'}</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadReport(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث من Settings</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl text-xs border ${
              notice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Provider keys & sheet sync */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">خادم Gemini (الأساسي)</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {report?.hasGeminiApiKey ? 'مفعّل على الخادم' : 'غير مضبوط'}
              </div>
            </div>
            {statusResult ? (
              statusResult.geminiStatus === 'active' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-red-500 shrink-0" />
              )
            ) : (
              <ShieldCheck className={`w-5 h-5 shrink-0 ${report?.hasGeminiApiKey ? 'text-emerald-600' : 'text-slate-300'}`} />
            )}
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Groq Whisper (الاحتياطي الصامت)</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5">
                {report?.hasGroqApiKey ? 'مفعّل وجاهز عند الفشل' : 'اختياري (أضف GROQ_API_KEY)'}
              </div>
            </div>
            {statusResult ? (
              statusResult.groqStatus === 'active' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : statusResult.groqStatus === 'error' ? (
                <XCircle className="w-5 h-5 text-red-500 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              )
            ) : (
              <Sparkles className={`w-5 h-5 shrink-0 ${report?.hasGroqApiKey ? 'text-emerald-600' : 'text-amber-500'}`} />
            )}
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-slate-500">مزامنة Google Sheets</div>
              <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                {report?.sync.location || 'Settings (D:G)'}
                {report?.sync.sheetSyncOk === true
                  ? ' • متصل'
                  : report?.sync.sheetSyncOk === false
                    ? ' • يحتاج تحديث السكربت'
                    : ''}
              </div>
            </div>
            <Clock className="w-5 h-5 text-sky-600 shrink-0" />
          </div>
        </div>

        {statusResult && (
          <div className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>
              نتيجة الفحص — Gemini:{' '}
              <strong>
                {statusResult.geminiStatus === 'active' ? 'متصل' : statusResult.geminiMessage || 'خطأ'}
              </strong>{' '}
              | Groq:{' '}
              <strong>
                {statusResult.groqStatus === 'active'
                  ? 'متصل'
                  : statusResult.groqStatus === 'unconfigured'
                    ? 'غير مضاف'
                    : statusResult.groqError || 'خطأ'}
              </strong>
            </span>
          </div>
        )}

        {report?.sync.sheetSyncOk === false && report.sync.sheetSyncError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
            <strong>ملاحظة المزامنة:</strong> {report.sync.sheetSyncError}
          </div>
        )}
      </div>

      {/* Summary KPIs + Tier switch */}
      {report && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-xs text-slate-500">إجمالي الطلبات اليوم ({report.dateKey})</div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {report.daily.totals.requests}
            </div>
            <div className="text-[11px] text-emerald-700 mt-1">
              نجاح: {report.daily.totals.success} • أخطاء: {report.daily.totals.errors}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-xs text-slate-500">أخطاء حد الاستهلاك (429)</div>
            <div className={`text-2xl font-extrabold mt-1 tabular-nums ${report.daily.totals.rateLimit429 > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
              {report.daily.totals.rateLimit429}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">تهدئة تلقائية 60 ثانية لكل نموذج</div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <div className="text-xs text-slate-500">التصفير اليومي التلقائي</div>
            <div className="text-lg font-extrabold text-slate-900 mt-1">{report.resetLabel}</div>
            <div className="text-[11px] text-slate-500 mt-1">بتوقيت المحيط الهادئ (LA)</div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
            <div className="text-xs text-slate-500">باقة الاستخدام</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSwitchTier('free')}
                className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                  report.config.planTier === 'free'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                مجانية
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSwitchTier('paid')}
                className={`py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                  report.config.planTier === 'paid'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                مدفوعة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Per-Model Consumption & Limits */}
      {report && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">استهلاك النماذج والحدود اليومية</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleResetToday()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تصفير عداد اليوم</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveLimits()}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'يحفظ...' : 'حفظ الحدود'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {models.map((modelId) => {
              const meta = MODEL_META[modelId];
              const stats = report.daily.models[modelId] || {
                requests: 0,
                success: 0,
                errors: 0,
                rateLimit429: 0,
                promptTokens: 0,
                candidatesTokens: 0,
                totalTokens: 0,
              };
              const limit = Math.max(1, limitsDraft[modelId] ?? report.config.dailyLimits[modelId] ?? 250);
              const pct = Math.min(100, Math.round((stats.requests / limit) * 100));
              return (
                <div key={modelId} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{meta.title}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            meta.provider === 'gemini'
                              ? 'bg-sky-100 text-sky-800'
                              : meta.provider === 'azure'
                                ? 'bg-indigo-100 text-indigo-800'
                                : meta.provider === 'edge'
                                  ? 'bg-purple-100 text-purple-800'
                                  : meta.provider === 'google'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {meta.provider === 'gemini'
                            ? 'Gemini'
                            : meta.provider === 'azure'
                              ? 'Azure'
                              : meta.provider === 'edge'
                                ? 'Edge'
                                : meta.provider === 'google'
                                  ? 'Google TTS'
                                  : 'Groq'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{meta.role}</div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="font-bold text-slate-800 tabular-nums">
                        {stats.requests} / {limit} ({pct}%)
                      </span>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>الحد:</span>
                        <input
                          type="number"
                          min={1}
                          value={limit}
                          onChange={(e) =>
                            setLimitsDraft((prev) => ({
                              ...prev,
                              [modelId]: Math.max(1, Number(e.target.value) || 1),
                            }))
                          }
                          className="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono text-center"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-sky-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                    <span>نجاح: <strong className="text-emerald-700">{stats.success}</strong></span>
                    <span>أخطاء: <strong className="text-red-600">{stats.errors}</strong></span>
                    <span>429: <strong className="text-amber-700">{stats.rateLimit429}</strong></span>
                    {stats.totalTokens > 0 && (
                      <span>التوكنز: <strong className="font-mono">{stats.totalTokens.toLocaleString()}</strong></span>
                    )}
                    {stats.lastError && (
                      <span className="text-red-600 truncate max-w-md">آخر خطأ: {stats.lastError}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feature breakdown & Recent Errors */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">توزيع الاستهلاك حسب الميزة</h3>
            <div className="space-y-2 text-xs">
              {[
                { key: 'pronunciation' as const, label: 'التحقق الصوتي (الفيديو التفاعلي)' },
                { key: 'matching' as const, label: 'مطابقة الكلمات (الوضع الصوتي)' },
                { key: 'other' as const, label: 'فحص الاتصال وعمليات أخرى' },
              ].map((row) => {
                const f = report.daily.features[row.key] || {
                  requests: 0,
                  success: 0,
                  errors: 0,
                  rateLimit429: 0,
                };
                return (
                  <div
                    key={row.key}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <span className="font-semibold text-slate-800">{row.label}</span>
                    <span className="tabular-nums text-slate-600">
                      {f.requests} طلب ({f.success} نجاح • {f.errors} خطأ)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">آخر الأخطاء (إن وجدت)</h3>
            {report.daily.recentErrors.length === 0 ? (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                لا توجد أخطاء مسجلة اليوم.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-2">
                {report.daily.recentErrors.map((err, idx) => (
                  <div
                    key={`${err.at}-${idx}`}
                    className="p-3 rounded-xl bg-red-50/70 border border-red-200 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between font-bold text-red-800">
                      <span>{err.model}</span>
                      <span className="font-mono">HTTP {err.statusCode}</span>
                    </div>
                    <div className="text-red-700 break-words">{err.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
