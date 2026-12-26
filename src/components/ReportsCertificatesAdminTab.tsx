import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { fetchRegistrantsAdmin } from '../utils/sheetsClient';
import { fetchVideoSubmissionsAdmin } from '../utils/videoClient';
import { fetchMatchingHistory } from '../utils/matchingClient';
import { fetchDictationHistory } from '../utils/dictationClient';
import { fetchPronunciationHistory } from '../utils/pronunciationClient';
import { fetchCatchHistory } from '../utils/catchClient';
import { fetchWritingHistory } from '../utils/writingClient';
import {
  buildPrintableReportHtml,
  buildUnifiedStudentReports,
  exportBatchCertificatesPdf,
  exportStudentCertificatePdf,
  exportStudentReportPdf,
  formatArabicToday,
  interpolateCertBody,
  loadCertificateConfig,
  saveCertificateConfig,
  type CertificateConfig,
  type CertificateTheme,
  type ModuleReportSummary,
  type StudentUnifiedReport,
} from '../utils/reportsPdf';

interface ReportsCertificatesAdminTabProps {
  adminToken: string;
  siteTitle?: string;
  onSessionExpired: (message?: string) => void;
}

const THEME_PREVIEW: Record<CertificateTheme, string> = {
  emerald: 'from-white to-emerald-50 border-emerald-800 text-emerald-900',
  royal: 'from-white to-blue-50 border-blue-900 text-blue-900',
  gold: 'from-white to-amber-50 border-amber-800 text-amber-900',
};

export default function ReportsCertificatesAdminTab({
  adminToken,
  siteTitle,
  onSessionExpired,
}: ReportsCertificatesAdminTabProps) {
  const [subTab, setSubTab] = useState<'reports' | 'certificate' | 'batch'>('reports');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [reports, setReports] = useState<StudentUnifiedReport[]>([]);
  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [certConfig, setCertConfig] = useState<CertificateConfig>(() =>
    loadCertificateConfig(siteTitle)
  );
  const [previewHtml, setPreviewHtml] = useState<{ title: string; html: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const [regRes, vidRes, matRes, dicRes, proRes, catRes, wriRes] = await Promise.all([
        fetchRegistrantsAdmin(adminToken),
        fetchVideoSubmissionsAdmin(adminToken),
        fetchMatchingHistory(adminToken),
        fetchDictationHistory(adminToken),
        fetchPronunciationHistory(adminToken),
        fetchCatchHistory(adminToken),
        fetchWritingHistory(adminToken),
      ]);
      if (regRes.reauthRequired || vidRes.reauthRequired) {
        onSessionExpired(regRes.error || vidRes.error);
        return;
      }
      const unified = buildUnifiedStudentReports({
        registrants: regRes.success ? regRes.registrants : [],
        videoSubmissions: vidRes.success ? vidRes.submissions : [],
        matchingHistory: matRes.success ? matRes.history : [],
        dictationHistory: dicRes.success ? dicRes.history : [],
        pronunciationHistory: proRes.success ? proRes.history : [],
        catchHistory: catRes.success ? catRes.history : [],
        writingHistory: wriRes.success ? wriRes.history : [],
      });
      setReports(unified);
    } catch {
      setNotice({ ok: false, text: 'تعذر جلب بيانات التقارير الموحّدة حالياً.' });
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSessionExpired]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (onlyActive && r.totalActivities === 0) return false;
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.studentId.toLowerCase().includes(q) ||
        r.programId.toLowerCase().includes(q)
      );
    });
  }, [reports, search, onlyActive]);

  const stats = useMemo(() => {
    const active = reports.filter((r) => r.totalActivities > 0);
    const totalActivities = reports.reduce((acc, r) => acc + r.totalActivities, 0);
    const avgScore =
      active.length > 0
        ? Math.round(active.reduce((acc, r) => acc + r.overallScore, 0) / active.length)
        : 0;
    const eligible = active.filter((r) => r.overallScore >= certConfig.minScoreForCert).length;
    return {
      totalStudents: reports.length,
      activeStudents: active.length,
      totalActivities,
      avgScore,
      eligible,
    };
  }, [reports, certConfig.minScoreForCert]);

  const handleSaveCertConfig = () => {
    saveCertificateConfig(certConfig);
    setNotice({ ok: true, text: 'تم حفظ إعدادات قالب الشهادة بنجاح.' });
  };

  const handleExportReport = async (rep: StudentUnifiedReport) => {
    setBusyId(`rep-${rep.studentId}`);
    setNotice(null);
    try {
      await exportStudentReportPdf(rep, certConfig);
      setNotice({ ok: true, text: `تم تصدير تقرير PDF للمشترك «${rep.studentName}».` });
    } catch {
      setNotice({ ok: false, text: 'تعذر توليد ملف PDF للتقرير.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCert = async (rep: StudentUnifiedReport) => {
    setBusyId(`cert-${rep.studentId}`);
    setNotice(null);
    try {
      await exportStudentCertificatePdf(rep, certConfig);
      setNotice({ ok: true, text: `تم تصدير شهادة PDF للمشترك «${rep.studentName}».` });
    } catch {
      setNotice({ ok: false, text: 'تعذر توليد ملف PDF للشهادة.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleBatchExport = async () => {
    setBusyId('batch');
    setNotice(null);
    try {
      const count = await exportBatchCertificatesPdf(reports, certConfig);
      if (count === 0) {
        setNotice({
          ok: false,
          text: `لا يوجد مشترك مؤهّل للشهادة (معدل ≥ ${certConfig.minScoreForCert}% مع نشاط واحد على الأقل).`,
        });
      } else {
        setNotice({ ok: true, text: `تم تصدير ملف PDF واحد يضم ${count} شهادة.` });
      }
    } catch {
      setNotice({ ok: false, text: 'تعذر تصدير الشهادات الجماعية.' });
    } finally {
      setBusyId(null);
    }
  };

  const sampleStudent: StudentUnifiedReport = reports[0] || {
    studentId: 'STD-101',
    studentName: 'أحمد بن محمد',
    programId: 'المستوى الأول',
    classroomId: '',
    status: 'مفعّل',
    preferredLang: 'ar',
    totalActivities: 12,
    overallScore: 92,
    gradeLabel: 'ممتاز',
    lastActivityAt: '',
    verificationCode: 'CERT-101-2026',
    modules: {
      video: { key: 'video', title: 'الفيديو التفاعلي', count: 3, avgScore: 94, items: [] },
      matching: { key: 'matching', title: 'مطابقة الكلمات', count: 3, avgScore: 90, items: [] },
      dictation: { key: 'dictation', title: 'الإملاء والترتيب', count: 2, avgScore: 88, items: [] },
      pronunciation: { key: 'pronunciation', title: 'النطق والمفردات', count: 2, avgScore: 95, items: [] },
      catch: { key: 'catch', title: 'تحدي الصيد', count: 1, avgScore: 92, items: [] },
      writing: { key: 'writing', title: 'الكتابة AR', count: 1, avgScore: 93, items: [] },
    },
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header & Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">التقارير والشهادات وتصدير PDF</h2>
            <p className="text-xs text-slate-500">
              ملخص موحّد لأداء المشتركين عبر جميع التمارين مع تصميم وتصدير شهادات وتقارير PDF عربية عالية الدقة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab('reports')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'reports' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              التقارير الموحّدة
            </button>
            <button
              type="button"
              onClick={() => setSubTab('certificate')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'certificate' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              قالب الشهادة
            </button>
            <button
              type="button"
              onClick={() => setSubTab('batch')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'batch' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              تصدير جماعي
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-bold flex items-center gap-2 ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">إجمالي المشتركين</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{stats.totalStudents}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">النشطون: {stats.activeStudents}</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">إجمالي الأنشطة المسجّلة</div>
          <div className="text-2xl font-extrabold text-sky-700 mt-1 tabular-nums">{stats.totalActivities}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">عبر 6 وحدات تفاعلية</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">متوسط الدرجات العام</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{stats.avgScore}%</div>
          <div className="text-[11px] text-slate-500 mt-0.5">للطلاب ذوي الأنشطة</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[11px] font-bold text-slate-500">المؤهّلون للشهادة</div>
          <div className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{stats.eligible}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">الحد الأدنى: {certConfig.minScoreForCert}%</div>
        </div>
      </div>

      {/* SUBTAB 1: UNIFIED REPORTS */}
      {subTab === 'reports' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو المعرّف أو البرنامج..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyActive}
                onChange={(e) => setOnlyActive(e.target.checked)}
              />
              <span>إظهار من لديهم أنشطة فقط</span>
            </label>
          </div>

          {loading ? (
            <div className="p-12 flex items-center justify-center gap-2 text-sm font-bold text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
              <span>جارٍ تجميع درجات المشتركين من جميع الأوراق...</span>
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500 font-semibold">
              لا توجد بيانات مطابقة حالياً.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredReports.map((rep) => {
                const isOpen = expandedId === rep.studentId;
                const eligible =
                  rep.totalActivities > 0 && rep.overallScore >= certConfig.minScoreForCert;
                return (
                  <div key={rep.studentId} className="p-4 hover:bg-slate-50/70 transition-colors">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isOpen ? null : rep.studentId)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                          title="عرض التفاصيل"
                        >
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-900 truncate">
                              {rep.studentName}
                            </span>
                            <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                              {rep.studentId}
                            </span>
                            {eligible && (
                              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                مؤهّل للشهادة
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            الأنشطة: <strong>{rep.totalActivities}</strong> • المعدل العام:{' '}
                            <strong className="text-slate-900">{rep.overallScore}%</strong> (
                            {rep.gradeLabel})
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewHtml({
                              title: `تقرير: ${rep.studentName}`,
                              html: buildPrintableReportHtml(rep, certConfig),
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>معاينة / طباعة</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleExportReport(rep)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-[11px] font-bold text-sky-800 cursor-pointer disabled:opacity-50"
                        >
                          {busyId === `rep-${rep.studentId}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileText className="w-3.5 h-3.5" />
                          )}
                          <span>تقرير PDF</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId !== null}
                          onClick={() => void handleExportCert(rep)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {busyId === `cert-${rep.studentId}` ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Award className="w-3.5 h-3.5" />
                          )}
                          <span>شهادة PDF</span>
                        </button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="mt-4 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {(Object.values(rep.modules) as ModuleReportSummary[]).map((m) => (
                          <div
                            key={m.key}
                            className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                          >
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">{m.title}</span>
                              <span className={m.count > 0 ? 'text-emerald-700' : 'text-slate-400'}>
                                {m.count > 0 ? `${m.avgScore}%` : '—'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              عدد الأنشطة: {m.count}
                            </div>
                            {m.items.slice(0, 3).map((it, i) => (
                              <div
                                key={`${m.key}-${i}`}
                                className="flex items-center justify-between gap-2 text-[10px] text-slate-600 bg-white px-2 py-1 rounded border border-slate-100"
                              >
                                <span className="truncate">{it.label}</span>
                                <span className="font-bold shrink-0">{it.score}%</span>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: CERTIFICATE TEMPLATE */}
      {subTab === 'certificate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5">
            <h3 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-2">
              إعدادات وتصميم الشهادة
            </h3>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">اسم المؤسسة / المنصة</label>
              <input
                type="text"
                value={certConfig.institutionName}
                onChange={(e) => setCertConfig((p) => ({ ...p, institutionName: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">عنوان الشهادة</label>
              <input
                type="text"
                value={certConfig.certificateTitle}
                onChange={(e) => setCertConfig((p) => ({ ...p, certificateTitle: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">عبارة فرعية</label>
              <input
                type="text"
                value={certConfig.subtitle}
                onChange={(e) => setCertConfig((p) => ({ ...p, subtitle: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">
                نص الشهادة (المتغيرات: {'{name}'} {'{program}'} {'{score}'} {'{grade}'} {'{date}'})
              </label>
              <textarea
                rows={3}
                value={certConfig.bodyTemplate}
                onChange={(e) => setCertConfig((p) => ({ ...p, bodyTemplate: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">اسم الموقّع</label>
                <input
                  type="text"
                  value={certConfig.signerName}
                  onChange={(e) => setCertConfig((p) => ({ ...p, signerName: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">الصفة</label>
                <input
                  type="text"
                  value={certConfig.signerRole}
                  onChange={(e) => setCertConfig((p) => ({ ...p, signerRole: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700">رابط الشعار (اختياري)</label>
              <input
                type="url"
                dir="ltr"
                value={certConfig.logoUrl}
                onChange={(e) => setCertConfig((p) => ({ ...p, logoUrl: e.target.value }))}
                placeholder="https://.../logo.png"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">لون القالب</label>
                <select
                  value={certConfig.theme}
                  onChange={(e) =>
                    setCertConfig((p) => ({ ...p, theme: e.target.value as CertificateTheme }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white font-bold"
                >
                  <option value="emerald">أخضر زمردي</option>
                  <option value="royal">أزرق ملكي</option>
                  <option value="gold">ذهبي كلاسيكي</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">الحد الأدنى للاستحقاق %</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={certConfig.minScoreForCert}
                  onChange={(e) =>
                    setCertConfig((p) => ({
                      ...p,
                      minScoreForCert: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-3 text-xs font-bold text-slate-700 pt-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certConfig.showQr}
                  onChange={(e) => setCertConfig((p) => ({ ...p, showQr: e.target.checked }))}
                />
                <span>إظهار QR التحقق</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certConfig.showModulesBreakdown}
                  onChange={(e) =>
                    setCertConfig((p) => ({ ...p, showModulesBreakdown: e.target.checked }))
                  }
                />
                <span>درجات الوحدات</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={certConfig.showDate}
                  onChange={(e) => setCertConfig((p) => ({ ...p, showDate: e.target.checked }))}
                />
                <span>التاريخ</span>
              </label>
            </div>
            <button
              type="button"
              onClick={handleSaveCertConfig}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ قالب الشهادة</span>
            </button>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">معاينة حية للشهادة</h3>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleExportCert(sampleStudent)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تجربة تحميل PDF</span>
              </button>
            </div>
            <div
              className={`rounded-2xl border-4 bg-gradient-to-br p-6 sm:p-8 text-center space-y-4 ${THEME_PREVIEW[certConfig.theme]}`}
            >
              <div className="text-sm font-extrabold">{certConfig.institutionName}</div>
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-700">
                {certConfig.certificateTitle}
              </div>
              <div className="text-xs text-slate-600 font-semibold">{certConfig.subtitle}</div>
              <div className="text-xl sm:text-2xl font-extrabold border-b-2 border-current/30 inline-block px-8 pb-1">
                {sampleStudent.studentName}
              </div>
              <p className="text-xs sm:text-sm text-slate-700 font-semibold max-w-xl mx-auto leading-relaxed">
                {interpolateCertBody(certConfig.bodyTemplate, sampleStudent, formatArabicToday())}
              </p>
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/90 border border-current/20 text-xs font-extrabold">
                <span>المعدل: {sampleStudent.overallScore}%</span>
                <span>•</span>
                <span>التقدير: {sampleStudent.gradeLabel}</span>
              </div>
              <div className="pt-4 flex items-center justify-between text-[11px] font-bold text-slate-600">
                <div>{certConfig.showDate ? formatArabicToday() : ''}</div>
                <div>{certConfig.showQr ? sampleStudent.verificationCode : ''}</div>
                <div>
                  <div>{certConfig.signerRole}</div>
                  <div className="text-slate-900">{certConfig.signerName}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: BATCH EXPORT */}
      {subTab === 'batch' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">تصدير الشهادات الجماعي (PDF واحد)</h3>
              <p className="text-xs text-slate-500">
                تجميع جميع الشهادات المستحقة (معدل ≥ {certConfig.minScoreForCert}%) في ملف PDF واحد جاهز للطباعة أو الأرشفة.
              </p>
            </div>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700">
            عدد المشتركين المؤهّلين حالياً: <strong className="text-emerald-700 text-sm">{stats.eligible}</strong> من أصل {stats.activeStudents} مشترك نشط.
          </div>
          <button
            type="button"
            disabled={busyId !== null || stats.eligible === 0}
            onClick={() => void handleBatchExport()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busyId === 'batch' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{busyId === 'batch' ? 'جارٍ توليد الشهادات...' : `تصدير ${stats.eligible} شهادة في ملف PDF واحد`}</span>
          </button>
        </div>
      )}

      {/* Printable Preview Modal (in-app iframe — safe inside AI Studio sandbox) */}
      {previewHtml && (
        <div className="fixed inset-0 z-[120] bg-slate-950/75 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl w-full max-w-4xl h-[86dvh] flex flex-col overflow-hidden border border-slate-200 shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900">{previewHtml.title}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      iframeRef.current?.contentWindow?.print();
                    } catch {
                      // ignore
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>طباعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewHtml(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              ref={iframeRef}
              title={previewHtml.title}
              srcDoc={previewHtml.html}
              className="flex-1 w-full bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
