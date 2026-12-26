import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Languages,
  Loader2,
  Lock,
  Mail,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CourseScheduleData } from '../types/flipbook';
import type {
  PdfAttachmentPayload,
  PdfCertificateConfig,
  PdfCertificateExportMode,
  PdfCustomReportPage,
  PdfLanguageMode,
  PdfReleaseControlMode,
  PdfReportSettings,
  StudentDispatchEntry,
  SupportedCertLang,
} from '../types/pdfCertificates';
import { fetchCatchHistory } from '../utils/catchClient';
import { fetchDictationHistory } from '../utils/dictationClient';
import { fetchMatchingHistory } from '../utils/matchingClient';
import {
  DEFAULT_PDF_REPORT_SETTINGS,
  PDF_SECTION_LABELS,
  RELEASE_MODE_OPTIONS,
  buildBatchCertificatesHtml,
  buildBatchReportsAndCertificatesHtml,
  buildCertificateHtml,
  buildCertificatePdfItemsForStudent,
  buildStudentFullReportHtml,
  createHtmlFallbackZip,
  createZipFromPdfFiles,
  exportStudentPdfFilesViaGAS,
  fetchPdfSettingsFromSheets,
  formatIssuedDate,
  getLocalPdfReportSettings,
  interpolateCertificatePlaceholders,
  normalizeCertificateConfig,
  normalizePdfReportSettings,
  saveLocalPdfReportSettings,
  savePdfSettingsToSheets,
  sendPdfDocumentEmailToStudent,
  sendStudentPdfTelegramNotice,
  translateCertText,
  updateRegistrantPdfFields,
  uploadImageFileToDrive,
} from '../utils/pdfCertificatesEngine';
import { fetchPronunciationHistory } from '../utils/pronunciationClient';
import { buildUnifiedStudentReports, type StudentUnifiedReport } from '../utils/reportsPdf';
import { fetchRegistrantsAdmin } from '../utils/sheetsClient';
import { fetchVideoSubmissionsAdmin } from '../utils/videoClient';
import { fetchWritingHistory } from '../utils/writingClient';
import CertCanvasDesigner from './CertCanvasDesigner';

interface ReportsCertificatesAdminTabProps {
  adminToken: string;
  siteTitle?: string;
  courseSchedule?: CourseScheduleData;
  onSessionExpired: (message?: string) => void;
}

type PdfAdminSubTab = 'access' | 'report' | 'certificate' | 'batch_email';

const DISPATCH_LOG_KEY = 'flipbook_pdf_dispatch_log_v1';

function loadDispatchLog(): Record<string, StudentDispatchEntry> {
  try {
    const raw = window.localStorage.getItem(DISPATCH_LOG_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, StudentDispatchEntry>;
  } catch {
    return {};
  }
}

function saveDispatchLog(map: Record<string, StudentDispatchEntry>): void {
  try {
    window.localStorage.setItem(DISPATCH_LOG_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export default function ReportsCertificatesAdminTab({
  adminToken,
  siteTitle,
  courseSchedule,
  onSessionExpired,
}: ReportsCertificatesAdminTabProps) {
  const [subTab, setSubTab] = useState<PdfAdminSubTab>('access');
  const [draft, setDraft] = useState<PdfReportSettings>(() => getLocalPdfReportSettings());
  const [syncSupported, setSyncSupported] = useState<boolean>(true);
  const [loading, setLoading] = useState(true);
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);

  const [reports, setReports] = useState<StudentUnifiedReport[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [certScopeKey, setCertScopeKey] = useState<string>('__default__');

  // Global export mode controls
  const [exportLangMode, setExportLangMode] = useState<PdfLanguageMode>(
    () => draft.emailConfig?.defaultExportLangMode || 'auto'
  );
  const [certExportMode, setCertExportMode] = useState<PdfCertificateExportMode>(
    () => draft.emailConfig?.defaultCertExportMode || 'single'
  );
  const [dualSecondLang, setDualSecondLang] = useState<'th' | 'en'>(
    () => draft.emailConfig?.defaultCertDualLang || 'th'
  );

  // Report sub-tab state
  const [reportLangTab, setReportLangTab] = useState<SupportedCertLang>('ar');
  const [translatingReport, setTranslatingReport] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Batch & Email sub-tab state
  const [programFilter, setProgramFilter] = useState<string>('all');
  const [classroomFilter, setClassroomFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [docMode, setDocMode] = useState<'certificate' | 'report' | 'both'>('certificate');
  const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
  const [savingEmailId, setSavingEmailId] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState<'pdf' | 'zip' | 'email' | 'telegram' | null>(null);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [dispatchLog, setDispatchLog] = useState<Record<string, StudentDispatchEntry>>(() =>
    loadDispatchLog()
  );
  const [showEmailTemplates, setShowEmailTemplates] = useState(false);
  const [emailTplLang, setEmailTplLang] = useState<SupportedCertLang>('ar');

  // In-app sandbox-safe preview modal (no window.open / window.alert)
  const [previewModal, setPreviewModal] = useState<{ title: string; html: string } | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const pushNotice = useCallback((type: 'ok' | 'err' | 'warn', text: string) => {
    setNotice({ type, text });
  }, []);

  const updateDraft = useCallback((updater: (prev: PdfReportSettings) => PdfReportSettings) => {
    setDraft((prev) => {
      const next = updater(prev);
      saveLocalPdfReportSettings(next);
      return next;
    });
  }, []);

  const programs = useMemo(() => courseSchedule?.programs || [], [courseSchedule]);
  const classrooms = useMemo(() => courseSchedule?.classrooms || [], [courseSchedule]);

  const resolveProgramName = useCallback(
    (r: StudentUnifiedReport): string => {
      const p = programs.find((item) => item.id === r.programId || item.name === r.programId);
      return p?.name || r.programId || siteTitle || 'البرنامج التدريبي';
    },
    [programs, siteTitle]
  );

  const resolveClassroomName = useCallback(
    (r: StudentUnifiedReport): string => {
      const c = classrooms.find((item) => item.id === r.classroomId || item.name === r.classroomId);
      return c?.name || r.classroomId || '';
    },
    [classrooms]
  );

  const scopeOptions = useMemo(() => {
    const opts = [{ key: '__default__', label: 'التصميم الافتراضي العام' }];
    programs.forEach((p) => opts.push({ key: `program:${p.id}`, label: `برنامج: ${p.name}` }));
    classrooms.forEach((c) => opts.push({ key: `classroom:${c.id}`, label: `فصل: ${c.name}` }));
    return opts;
  }, [programs, classrooms]);

  const activeCert: PdfCertificateConfig = useMemo(() => {
    if (certScopeKey === '__default__') return draft.certificate;
    return draft.certificateOverrides?.[certScopeKey] || draft.certificate;
  }, [draft, certScopeKey]);

  const isCertOverridden = certScopeKey !== '__default__' && Boolean(draft.certificateOverrides?.[certScopeKey]);

  const updateActiveCert = useCallback(
    (updater: (prev: PdfCertificateConfig) => PdfCertificateConfig) => {
      updateDraft((prev) => {
        if (certScopeKey === '__default__') {
          return { ...prev, certificate: normalizeCertificateConfig(updater(prev.certificate)) };
        }
        const seed = prev.certificateOverrides?.[certScopeKey] || prev.certificate;
        return {
          ...prev,
          certificateOverrides: {
            ...(prev.certificateOverrides || {}),
            [certScopeKey]: normalizeCertificateConfig(updater(seed)),
          },
        };
      });
    },
    [certScopeKey, updateDraft]
  );

  const recordDispatch = useCallback(
    (
      studentId: string,
      channel: 'pdf' | 'email' | 'telegram',
      ok: boolean,
      mode: 'certificate' | 'report' | 'both',
      note?: string
    ) => {
      setDispatchLog((prev) => {
        const next: Record<string, StudentDispatchEntry> = {
          ...prev,
          [studentId]: {
            ...(prev[studentId] || {}),
            [channel]: { at: new Date().toLocaleString('ar-SA'), ok, docMode: mode, note },
          },
        };
        saveDispatchLog(next);
        return next;
      });
    },
    []
  );

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        regRes,
        videoRes,
        matchRes,
        dictRes,
        pronRes,
        catchRes,
        writeRes,
        pdfRes,
      ] = await Promise.all([
        fetchRegistrantsAdmin(adminToken).catch(() => ({ registrants: [] })),
        fetchVideoSubmissionsAdmin(adminToken).catch(() => ({ success: false, submissions: [] })),
        fetchMatchingHistory(adminToken).catch(() => ({ success: false, history: [] })),
        fetchDictationHistory(adminToken).catch(() => ({ success: false, history: [] })),
        fetchPronunciationHistory(adminToken).catch(() => ({ success: false, history: [] })),
        fetchCatchHistory(adminToken).catch(() => ({ success: false, history: [] })),
        fetchWritingHistory(adminToken).catch(() => ({ success: false, history: [] })),
        fetchPdfSettingsFromSheets().catch(() => ({ success: false, supported: false, settings: null })),
      ]);

      const regs = Array.isArray(regRes?.registrants) ? regRes.registrants : [];
      const built = buildUnifiedStudentReports({
        registrants: regs,
        videoSubmissions: Array.isArray(videoRes?.submissions) ? videoRes.submissions : [],
        matchingHistory: Array.isArray(matchRes?.history) ? matchRes.history : [],
        dictationHistory: Array.isArray(dictRes?.history) ? dictRes.history : [],
        pronunciationHistory: Array.isArray(pronRes?.history) ? pronRes.history : [],
        catchHistory: Array.isArray(catchRes?.history) ? catchRes.history : [],
        writingHistory: Array.isArray(writeRes?.history) ? writeRes.history : [],
      });
      setReports(built);
      if (built.length > 0) {
        setSelectedStudentId((prev) => prev || built[0].studentId);
      }
      if (pdfRes.success) {
        setSyncSupported(true);
        if (pdfRes.settings) {
          setDraft(pdfRes.settings);
          saveLocalPdfReportSettings(pdfRes.settings);
          if (pdfRes.settings.emailConfig?.defaultExportLangMode) {
            setExportLangMode(pdfRes.settings.emailConfig.defaultExportLangMode);
          }
          if (pdfRes.settings.emailConfig?.defaultCertExportMode) {
            setCertExportMode(pdfRes.settings.emailConfig.defaultCertExportMode);
          }
          if (pdfRes.settings.emailConfig?.defaultCertDualLang) {
            setDualSecondLang(pdfRes.settings.emailConfig.defaultCertDualLang);
          }
        }
      } else {
        setSyncSupported(Boolean(pdfRes.supported));
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const handlePullFromSheets = async () => {
    setSyncingSheets(true);
    try {
      const res = await fetchPdfSettingsFromSheets();
      if (!res.success) {
        setSyncSupported(Boolean(res.supported));
        pushNotice(
          'warn',
          'كود Google Apps Script المنشور لا يدعم ورقة إعدادات_PDF بعد. انسخ الكود المحدّث من تبويب الإعدادات وانشر إصداراً جديداً.'
        );
        return;
      }
      setSyncSupported(true);
      if (res.settings) {
        setDraft(res.settings);
        saveLocalPdfReportSettings(res.settings);
        pushNotice('ok', 'تم جلب إعدادات التقارير والشهادات من ورقة إعدادات_PDF بنجاح.');
      } else {
        pushNotice('warn', 'لا توجد إعدادات محفوظة في ورقة إعدادات_PDF بعد — اضغط «حفظ ومزامنة للشيت».');
      }
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleSaveToSheets = async () => {
    setSyncingSheets(true);
    try {
      const normalized = normalizePdfReportSettings({
        ...draft,
        emailConfig: {
          ...(draft.emailConfig || DEFAULT_PDF_REPORT_SETTINGS.emailConfig!),
          defaultExportLangMode: exportLangMode,
          defaultCertExportMode: certExportMode,
          defaultCertDualLang: dualSecondLang,
        },
      });
      saveLocalPdfReportSettings(normalized);
      const res = await savePdfSettingsToSheets(adminToken, normalized);
      if (res.status === 401) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setSyncSupported(false);
        pushNotice(
          'warn',
          'تم الحفظ محلياً فقط. لتفعيل المزامنة في ورقة إعدادات_PDF والإيميل وتيليغرام، انسخ الكود المحدّث من تبويب الإعدادات وانشر إصداراً جديداً.'
        );
        return;
      }
      setSyncSupported(true);
      pushNotice('ok', res.message || 'تم حفظ ومزامنة الإعدادات في ورقة إعدادات_PDF بنجاح.');
    } finally {
      setSyncingSheets(false);
    }
  };

  const handleUploadAsset = async (
    file: File,
    key: string,
    onDone: (url: string) => void
  ) => {
    setUploadingKey(key);
    try {
      const url = await uploadImageFileToDrive(adminToken, file);
      if (!url) throw new Error('لم يرجع رابط الصورة من Google Drive');
      onDone(url);
      pushNotice('ok', 'تم رفع الصورة إلى Google Drive وربطها بالتقرير.');
    } catch (err) {
      pushNotice('err', err instanceof Error ? err.message : 'تعذر رفع الصورة إلى Google Drive.');
    } finally {
      setUploadingKey(null);
    }
  };

  const handleTranslateReportTexts = async (target: 'th' | 'en') => {
    setTranslatingReport(true);
    try {
      const [hTitle, hSub, fNote] = await Promise.all([
        translateCertText(adminToken, draft.headerTitle, target),
        translateCertText(adminToken, draft.headerSubtitle, target),
        translateCertText(adminToken, draft.footerNote, target),
      ]);
      updateDraft((p) =>
        target === 'th'
          ? { ...p, headerTitleTh: hTitle, headerSubtitleTh: hSub, footerNoteTh: fNote }
          : { ...p, headerTitleEn: hTitle, headerSubtitleEn: hSub, footerNoteEn: fNote }
      );
      pushNotice('ok', `تمت ترجمة نصوص التقرير إلى ${target === 'th' ? 'التايلاندية' : 'الإنجليزية'}.`);
    } catch (err) {
      pushNotice('err', err instanceof Error ? err.message : 'تعذر تنفيذ الترجمة التلقائية.');
    } finally {
      setTranslatingReport(false);
    }
  };

  const handleSaveStudentPhotos = async (
    studentId: string,
    photoUrl: string,
    handwrittenNameUrl: string
  ) => {
    const res = await updateRegistrantPdfFields(adminToken, {
      studentId,
      photoUrl,
      handwrittenNameUrl,
    });
    if (res.status === 401) {
      onSessionExpired(res.error);
      return;
    }
    if (!res.success) {
      pushNotice('err', res.error || 'تعذر حفظ صور الطالب في الشيت (تأكد من تحديث Apps Script).');
      return;
    }
    setReports((prev) =>
      prev.map((r) =>
        r.studentId === studentId ? { ...r, photoUrl, handwrittenNameUrl } : r
      )
    );
    pushNotice('ok', 'تم حفظ الصورة الشخصية وصورة الاسم بالخط للطالب في ورقة ID registrants.');
  };

  const handleSaveRowEmail = async (r: StudentUnifiedReport) => {
    const nextEmail = (emailOverrides[r.studentId] ?? r.email ?? '').trim();
    if (!nextEmail || !nextEmail.includes('@')) {
      pushNotice('err', 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    setSavingEmailId(r.studentId);
    try {
      const res = await updateRegistrantPdfFields(adminToken, {
        studentId: r.studentId,
        email: nextEmail,
      });
      if (res.status === 401) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        pushNotice('err', res.error || 'تعذر حفظ البريد الإلكتروني في الشيت.');
        return;
      }
      setReports((prev) =>
        prev.map((item) =>
          item.studentId === r.studentId ? { ...item, email: nextEmail } : item
        )
      );
      pushNotice('ok', `تم حفظ البريد الإلكتروني للطالب (${r.studentName}) في الشيت.`);
    } finally {
      setSavingEmailId(null);
    }
  };

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (programFilter !== 'all' && r.programId !== programFilter) return false;
      if (classroomFilter !== 'all' && r.classroomId !== classroomFilter) return false;
      if (!q) return true;
      const email = (emailOverrides[r.studentId] ?? r.email ?? '').toLowerCase();
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.studentId.toLowerCase().includes(q) ||
        email.includes(q)
      );
    });
  }, [reports, programFilter, classroomFilter, searchQuery, emailOverrides]);

  const targetStudents = useMemo(
    () => filteredReports.filter((r) => selectedIds.has(r.studentId)),
    [filteredReports, selectedIds]
  );

  const buildAttachmentsForStudent = useCallback(
    (r: StudentUnifiedReport, mode: 'certificate' | 'report' | 'both'): PdfAttachmentPayload[] => {
      const items: PdfAttachmentPayload[] = [];
      const progName = resolveProgramName(r);
      const clsName = resolveClassroomName(r);
      const lang: SupportedCertLang = exportLangMode === 'auto' ? r.preferredLang : exportLangMode;
      if (mode === 'report' || mode === 'both') {
        items.push({
          fileName: `${r.studentName}_${r.studentId}_report_${lang}`.replace(/\s+/g, '_'),
          docKind: 'report',
          docLang: lang,
          pdfHtml: buildStudentFullReportHtml({
            settings: draft,
            report: r,
            programName: progName,
            classroomName: clsName,
            docLang: lang,
          }),
        });
      }
      if (mode === 'certificate' || mode === 'both') {
        items.push(
          ...buildCertificatePdfItemsForStudent({
            settings: draft,
            report: r,
            programName: progName,
            classroomName: clsName,
            exportLangMode,
            certExportMode,
            dualSecondLang,
          })
        );
      }
      return items;
    },
    [draft, exportLangMode, certExportMode, dualSecondLang, resolveProgramName, resolveClassroomName]
  );

  const resolveEmailTemplate = useCallback(
    (r: StudentUnifiedReport, mode: 'certificate' | 'report' | 'both', lang: SupportedCertLang) => {
      const ec = draft.emailConfig || DEFAULT_PDF_REPORT_SETTINGS.emailConfig!;
      const pick = (ar?: string, th?: string, en?: string) =>
        lang === 'th' ? th || ar || '' : lang === 'en' ? en || ar || '' : ar || '';
      const rawSubj =
        mode === 'report'
          ? pick(ec.reportSubject, ec.reportSubjectTh, ec.reportSubjectEn)
          : mode === 'both'
          ? pick(ec.bothSubject, ec.bothSubjectTh, ec.bothSubjectEn)
          : pick(ec.certSubject, ec.certSubjectTh, ec.certSubjectEn);
      const rawBody =
        mode === 'report'
          ? pick(ec.reportBody, ec.reportBodyTh, ec.reportBodyEn)
          : mode === 'both'
          ? pick(ec.bothBody, ec.bothBodyTh, ec.bothBodyEn)
          : pick(ec.certBody, ec.certBodyTh, ec.certBodyEn);
      const rawTg = pick(
        ec.telegramMessageTemplate,
        ec.telegramMessageTemplateTh,
        ec.telegramMessageTemplateEn
      );
      const params = {
        studentName: r.studentName,
        studentId: r.studentId,
        programName: resolveProgramName(r),
        classroomName: resolveClassroomName(r),
        overallPct: `${Math.round(r.overallScore)}%`,
        grade: r.gradeLabel,
        issuedDate: formatIssuedDate(lang),
        attendanceDays: r.totalActivities,
        completedLessons: Object.values(r.modules).filter((m) => m.count > 0).length,
        docType: mode === 'both' ? 'التقرير والشهادة' : mode === 'report' ? 'التقرير الشامل' : 'الشهادة',
        asHtml: false,
      };
      return {
        subject: interpolateCertificatePlaceholders(rawSubj, params),
        body: interpolateCertificatePlaceholders(rawBody, params),
        telegramText: interpolateCertificatePlaceholders(rawTg, params),
        tgVars: {
          studentName: r.studentName,
          studentId: r.studentId,
          programName: params.programName,
          classroomName: params.classroomName,
          overallPct: params.overallPct,
          grade: r.gradeLabel,
          issuedDate: params.issuedDate,
          docType: params.docType,
        },
      };
    },
    [draft.emailConfig, resolveProgramName, resolveClassroomName]
  );

  const openSinglePreview = (kind: 'report' | 'certificate', r?: StudentUnifiedReport) => {
    const stu = r || reports.find((x) => x.studentId === selectedStudentId) || reports[0];
    if (!stu) {
      pushNotice('warn', 'لا يوجد طلاب متاحون للمعاينة.');
      return;
    }
    const lang: SupportedCertLang = exportLangMode === 'auto' ? stu.preferredLang : exportLangMode;
    if (kind === 'certificate') {
      const html = buildCertificateHtml({
        settings: draft,
        certConfigOverride: subTab === 'certificate' ? activeCert : undefined,
        report: stu,
        programName: resolveProgramName(stu),
        classroomName: resolveClassroomName(stu),
        docLang: lang,
        secondLang: certExportMode === 'bilingual_one_page' ? dualSecondLang : undefined,
      });
      setPreviewModal({ title: `معاينة شهادة: ${stu.studentName}`, html });
    } else {
      const html = buildStudentFullReportHtml({
        settings: draft,
        report: stu,
        programName: resolveProgramName(stu),
        classroomName: resolveClassroomName(stu),
        docLang: lang,
      });
      setPreviewModal({ title: `معاينة تقرير: ${stu.studentName}`, html });
    }
  };

  const handleBatchPdfPreview = (overrideTargets?: StudentUnifiedReport[]) => {
    const list = overrideTargets || targetStudents;
    if (list.length === 0) {
      pushNotice('warn', 'اختر طالباً واحداً على الأقل أولاً.');
      return;
    }
    const html =
      docMode === 'certificate'
        ? buildBatchCertificatesHtml({
            settings: draft,
            reports: list,
            resolveProgramName,
            resolveClassroomName,
            exportLangMode,
            certExportMode,
            dualSecondLang,
          })
        : buildBatchReportsAndCertificatesHtml({
            settings: draft,
            reports: list,
            includeReports: docMode === 'report' || docMode === 'both',
            includeCertificates: docMode === 'both',
            resolveProgramName,
            resolveClassroomName,
            exportLangMode,
            certExportMode,
            dualSecondLang,
          });
    list.forEach((s) => recordDispatch(s.studentId, 'pdf', true, docMode));
    setPreviewModal({ title: `تصدير مجمّع (${list.length} طالب)`, html });
  };

  const handleBatchZip = async (overrideTargets?: StudentUnifiedReport[]) => {
    const list = overrideTargets || targetStudents;
    if (list.length === 0) {
      pushNotice('warn', 'اختر طالباً واحداً على الأقل أولاً.');
      return;
    }
    setBatchBusy('zip');
    try {
      const allItems = list.flatMap((stu) => buildAttachmentsForStudent(stu, docMode));
      const gasRes = await exportStudentPdfFilesViaGAS(adminToken, allItems);
      if (gasRes.status === 401) {
        onSessionExpired(gasRes.error);
        return;
      }
      if (gasRes.success && gasRes.files && gasRes.files.length > 0) {
        await createZipFromPdfFiles(
          gasRes.files,
          `certificates_${new Date().toISOString().slice(0, 10)}.zip`
        );
        list.forEach((s) => recordDispatch(s.studentId, 'pdf', true, docMode, 'ZIP PDF'));
        pushNotice('ok', `تم تحميل ملف ZIP يضم ${gasRes.files.length} ملف PDF حقيقي.`);
      } else {
        await createHtmlFallbackZip(
          allItems,
          `certificates_html_${new Date().toISOString().slice(0, 10)}.zip`
        );
        pushNotice(
          'warn',
          'تم تحميل ملف ZIP بصيغة HTML قابلة للطباعة لأن كود Apps Script المنشور لم يُحدّث بعد لتحويل PDF على الخادم.'
        );
      }
    } finally {
      setBatchBusy(null);
    }
  };

  const sendEmailOne = async (stu: StudentUnifiedReport): Promise<boolean> => {
    const toEmail = (emailOverrides[stu.studentId] ?? stu.email ?? '').trim();
    if (!toEmail || !toEmail.includes('@')) {
      recordDispatch(stu.studentId, 'email', false, docMode, 'لا يوجد بريد');
      return false;
    }
    const lang: SupportedCertLang = exportLangMode === 'auto' ? stu.preferredLang : exportLangMode;
    const tpl = resolveEmailTemplate(stu, docMode, lang);
    const ec = draft.emailConfig || DEFAULT_PDF_REPORT_SETTINGS.emailConfig!;
    const attachments = buildAttachmentsForStudent(stu, docMode);
    const res = await sendPdfDocumentEmailToStudent(adminToken, {
      toEmail,
      subject: tpl.subject,
      bodyText: tpl.body,
      academyName: siteTitle || 'المنصة التعليمية',
      studentId: stu.studentId,
      studentName: stu.studentName,
      docLang: lang,
      attachPdf: ec.attachPdf !== false,
      pdfAttachments: attachments,
      sendTelegram: Boolean(ec.sendTelegramNotification),
      attachPdfInTelegram: Boolean(ec.attachPdfInTelegram),
      useBotTemplate: ec.useTelegramBotTemplate !== false,
      telegramText: tpl.telegramText,
      tgVars: tpl.tgVars,
    });
    if (res.status === 401) {
      onSessionExpired(res.error);
      return false;
    }
    recordDispatch(stu.studentId, 'email', res.success, docMode, res.error || undefined);
    if (ec.sendTelegramNotification) {
      recordDispatch(stu.studentId, 'telegram', Boolean(res.telegramSent), docMode, res.telegramError || undefined);
    }
    return res.success;
  };

  const sendTelegramOne = async (stu: StudentUnifiedReport): Promise<boolean> => {
    const lang: SupportedCertLang = exportLangMode === 'auto' ? stu.preferredLang : exportLangMode;
    const tpl = resolveEmailTemplate(stu, docMode, lang);
    const ec = draft.emailConfig || DEFAULT_PDF_REPORT_SETTINGS.emailConfig!;
    const res = await sendStudentPdfTelegramNotice(adminToken, {
      studentId: stu.studentId,
      studentName: stu.studentName,
      docLang: lang,
      useBotTemplate: ec.useTelegramBotTemplate !== false,
      telegramText: tpl.telegramText,
      attachPdfInTelegram: Boolean(ec.attachPdfInTelegram),
      pdfAttachments: ec.attachPdfInTelegram ? buildAttachmentsForStudent(stu, docMode) : [],
      tgVars: tpl.tgVars,
    });
    if (res.status === 401) {
      onSessionExpired(res.error);
      return false;
    }
    recordDispatch(stu.studentId, 'telegram', res.success, docMode, res.error || undefined);
    return res.success;
  };

  const handleBatchEmail = async () => {
    if (targetStudents.length === 0) {
      pushNotice('warn', 'اختر طالباً واحداً على الأقل أولاً.');
      return;
    }
    setBatchBusy('email');
    let okCount = 0;
    try {
      for (const stu of targetStudents) {
        if (await sendEmailOne(stu)) okCount++;
      }
      pushNotice(
        okCount > 0 ? 'ok' : 'err',
        `تم إرسال البريد بنجاح لـ ${okCount} من أصل ${targetStudents.length} طالب.`
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const handleBatchTelegram = async () => {
    if (targetStudents.length === 0) {
      pushNotice('warn', 'اختر طالباً واحداً على الأقل أولاً.');
      return;
    }
    setBatchBusy('telegram');
    let okCount = 0;
    try {
      for (const stu of targetStudents) {
        if (await sendTelegramOne(stu)) okCount++;
      }
      pushNotice(
        okCount > 0 ? 'ok' : 'err',
        `تم إرسال إشعار/ملف تيليغرام لـ ${okCount} من أصل ${targetStudents.length} طالب.`
      );
    } finally {
      setBatchBusy(null);
    }
  };

  const addCustomPage = (pageType: 'text_and_image' | 'image_only' | 'certificate') => {
    const newPage: PdfCustomReportPage = {
      id: `cpage_${Date.now()}`,
      position: 'after',
      enabled: true,
      pageType,
      title: pageType === 'certificate' ? 'شهادة إتمام البرنامج' : 'صفحة إضافية',
      bodyText: '',
      imageUrl: '',
      imageLayout: 'top',
      imageFit: 'contain',
      titleColor: '#065f46',
      textColor: '#1e293b',
      textAlign: 'right',
      fontFamily: 'Cairo',
    };
    updateDraft((p) => ({ ...p, customPages: [...(p.customPages || []), newPage] }));
  };

  const ec = draft.emailConfig || DEFAULT_PDF_REPORT_SETTINGS.emailConfig!;

  return (
    <div dir="rtl" className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-amber-500" />
              <span>الشهادات وتقارير الأداء الشاملة (PDF / ZIP / إيميل / تيليغرام)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              متوافق بنفس هيكل وأسماء أوراق <strong>spoke-2</strong> (ورقة <code className="bg-slate-100 px-1 rounded">إعدادات_PDF</code> وأعمدة 13–15 في <code className="bg-slate-100 px-1 rounded">ID registrants</code>).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openSinglePreview('report')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              معاينة التقرير
            </button>
            <button
              type="button"
              onClick={() => openSinglePreview('certificate')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
            >
              <Award className="w-3.5 h-3.5" />
              معاينة الشهادة
            </button>
            <button
              type="button"
              disabled={syncingSheets}
              onClick={() => void handlePullFromSheets()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingSheets ? 'animate-spin' : ''}`} />
              جلب من الشيت
            </button>
            <button
              type="button"
              disabled={syncingSheets}
              onClick={() => void handleSaveToSheets()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {syncingSheets ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              حفظ ومزامنة للشيت
            </button>
            <button
              type="button"
              onClick={() => {
                const def = normalizePdfReportSettings(DEFAULT_PDF_REPORT_SETTINGS);
                setDraft(def);
                saveLocalPdfReportSettings(def);
                pushNotice('ok', 'تمت استعادة الإعدادات الافتراضية.');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
              title="استعادة الافتراضي"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Global Export Language & Certificate Mode */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">لغة التصدير:</span>
            <select
              value={exportLangMode}
              onChange={(e) => setExportLangMode(e.target.value as PdfLanguageMode)}
              className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-slate-50"
            >
              <option value="auto">تلقائي حسب لغة الطالب</option>
              <option value="ar">العربية (AR)</option>
              <option value="th">التايلاندية (TH)</option>
              <option value="en">الإنجليزية (EN)</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-600">نمط الشهادة:</span>
            <select
              value={certExportMode}
              onChange={(e) => setCertExportMode(e.target.value as PdfCertificateExportMode)}
              className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-slate-50"
            >
              <option value="single">لغة واحدة</option>
              <option value="dual_separate">شهادتان منفصلتان (عربي + لغة ثانية)</option>
              <option value="bilingual_one_page">صفحة واحدة بلغتين (عربي + أسفله لغة ثانية)</option>
            </select>
          </div>
          {certExportMode !== 'single' && (
            <select
              value={dualSecondLang}
              onChange={(e) => setDualSecondLang(e.target.value === 'en' ? 'en' : 'th')}
              className="border border-amber-300 rounded-lg px-2 py-1 font-bold bg-amber-50 text-amber-900"
            >
              <option value="th">اللغة الثانية: تايلاندي (TH)</option>
              <option value="en">اللغة الثانية: إنجليزي (EN)</option>
            </select>
          )}
        </div>

        {!syncSupported && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              كود Google Apps Script المنشور حالياً لا يدعم أوامر الشهادات الجديدة بعد. انسخ الكود المحدّث من تبويب <strong>«الإعدادات والربط»</strong> وانشره إصداراً جديداً لتفعيل مزامنة ورقة <strong>إعدادات_PDF</strong> وإرسال الإيميل وتيليغرام وتحويل ZIP إلى PDF حقيقي.
            </span>
          </div>
        )}

        {notice && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : notice.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 4 Exact spoke-2 Sub-Tabs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
          {(
            [
              { id: 'access', label: 'الضوابط والإتاحة', icon: Lock, activeClass: 'bg-indigo-600 text-white' },
              { id: 'report', label: 'إعدادات التقرير', icon: FileText, activeClass: 'bg-emerald-600 text-white' },
              { id: 'batch_email', label: 'إصدار الفصول والإيميل', icon: Mail, activeClass: 'bg-sky-600 text-white' },
              { id: 'certificate', label: 'مصمم الشهادات', icon: Award, activeClass: 'bg-amber-500 text-slate-950' },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`py-2.5 px-3 rounded-2xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  subTab === t.id ? `${t.activeClass} shadow-sm` : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
          جاري تحميل بيانات المشتركين والتمارين الستة وإعدادات الشهادات...
        </div>
      )}

      {/* SUB-TAB 1: ACCESS & RELEASE CONTROLS */}
      {!loading && subTab === 'access' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">الضوابط العامة لفتح التقرير والشهادة للطلاب</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between font-bold cursor-pointer">
                <span>السماح للطلاب بتصدير التقرير الشامل (PDF)</span>
                <input
                  type="checkbox"
                  checked={draft.allowStudentFullReport}
                  onChange={(e) => updateDraft((p) => ({ ...p, allowStudentFullReport: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between font-bold cursor-pointer">
                <span>السماح للطلاب بتصدير شهادة إتمام البرنامج</span>
                <input
                  type="checkbox"
                  checked={draft.allowStudentCertificate}
                  onChange={(e) => updateDraft((p) => ({ ...p, allowStudentCertificate: e.target.checked }))}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>
              <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between font-bold cursor-pointer">
                <span>إظهار زر التقرير عند انتهاء البرنامج</span>
                <input
                  type="checkbox"
                  checked={draft.showReportButtonWhenEnded !== false}
                  onChange={(e) => updateDraft((p) => ({ ...p, showReportButtonWhenEnded: e.target.checked }))}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
              <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between font-bold cursor-pointer">
                <span>إظهار زر الشهادة عند انتهاء البرنامج</span>
                <input
                  type="checkbox"
                  checked={draft.showCertificateButtonWhenEnded !== false}
                  onChange={(e) => updateDraft((p) => ({ ...p, showCertificateButtonWhenEnded: e.target.checked }))}
                  className="w-4 h-4 accent-amber-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="block font-bold text-slate-700 mb-1">شرط الإتاحة العام</label>
                <select
                  value={draft.releaseMode}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, releaseMode: e.target.value as PdfReleaseControlMode }))
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold bg-white"
                >
                  {RELEASE_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {draft.releaseMode === 'after_date' && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">تاريخ فتح التقرير والشهادة</label>
                  <input
                    type="date"
                    value={draft.releaseDate}
                    onChange={(e) => updateDraft((p) => ({ ...p, releaseDate: e.target.value }))}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold"
                  />
                </div>
              )}
            </div>
          </div>

          {programs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900">استثناءات الإتاحة حسب البرنامج</h3>
              <div className="space-y-2">
                {programs.map((prog) => {
                  const ov = draft.programReleaseOverrides[prog.id];
                  return (
                    <div
                      key={prog.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                    >
                      <span className="font-bold text-slate-800">{prog.name}</span>
                      <div className="flex items-center gap-2">
                        <select
                          value={ov?.releaseMode || draft.releaseMode}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              programReleaseOverrides: {
                                ...p.programReleaseOverrides,
                                [prog.id]: {
                                  releaseMode: e.target.value as PdfReleaseControlMode,
                                  releaseDate: ov?.releaseDate || '',
                                },
                              },
                            }))
                          }
                          className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-white"
                        >
                          {RELEASE_MODE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 2: REPORT SETTINGS */}
      {!loading && subTab === 'report' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {(
                  [
                    { id: 'ar', label: '🇸🇦 العربية' },
                    { id: 'th', label: '🇹🇭 التايلاندية' },
                    { id: 'en', label: '🇬🇧 الإنجليزية' },
                  ] as const
                ).map((lt) => (
                  <button
                    key={lt.id}
                    type="button"
                    onClick={() => setReportLangTab(lt.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                      reportLangTab === lt.id
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {lt.label}
                  </button>
                ))}
              </div>
              {reportLangTab !== 'ar' && (
                <button
                  type="button"
                  disabled={translatingReport}
                  onClick={() => void handleTranslateReportTexts(reportLangTab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {translatingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                  ترجمة تلقائية
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">عنوان التقرير</label>
                <input
                  type="text"
                  value={
                    reportLangTab === 'th'
                      ? draft.headerTitleTh || ''
                      : reportLangTab === 'en'
                      ? draft.headerTitleEn || ''
                      : draft.headerTitle
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((p) =>
                      reportLangTab === 'th'
                        ? { ...p, headerTitleTh: v }
                        : reportLangTab === 'en'
                        ? { ...p, headerTitleEn: v }
                        : { ...p, headerTitle: v }
                    );
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">لون السمة</label>
                <select
                  value={draft.accentColor}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      accentColor: e.target.value as 'emerald' | 'indigo' | 'amber' | 'slate',
                    }))
                  }
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold bg-white"
                >
                  <option value="emerald">أخضر زمردي</option>
                  <option value="indigo">أزرق نيلي</option>
                  <option value="amber">ذهبي كهرماني</option>
                  <option value="slate">رمادي داكن</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">العنوان الفرعي</label>
                <input
                  type="text"
                  value={
                    reportLangTab === 'th'
                      ? draft.headerSubtitleTh || ''
                      : reportLangTab === 'en'
                      ? draft.headerSubtitleEn || ''
                      : draft.headerSubtitle
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((p) =>
                      reportLangTab === 'th'
                        ? { ...p, headerSubtitleTh: v }
                        : reportLangTab === 'en'
                        ? { ...p, headerSubtitleEn: v }
                        : { ...p, headerSubtitle: v }
                    );
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">تذييل التقرير</label>
                <input
                  type="text"
                  value={
                    reportLangTab === 'th'
                      ? draft.footerNoteTh || ''
                      : reportLangTab === 'en'
                      ? draft.footerNoteEn || ''
                      : draft.footerNote
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    updateDraft((p) =>
                      reportLangTab === 'th'
                        ? { ...p, footerNoteTh: v }
                        : reportLangTab === 'en'
                        ? { ...p, footerNoteEn: v }
                        : { ...p, footerNote: v }
                    );
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2"
                />
              </div>
            </div>

            {/* Report Images & Watermark */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
              {(
                [
                  { key: 'logoUrl', label: 'الشعار (Logo)' },
                  { key: 'backgroundUrl', label: 'خلفية / علامة مائية للصفحة' },
                  { key: 'tableBackgroundUrl', label: 'خلفية جدول الدرجات' },
                  { key: 'coverImageBeforeUrl', label: 'صورة غلاف قبل التقرير' },
                  { key: 'closingImageAfterUrl', label: 'صورة ختامية بعد التقرير' },
                ] as const
              ).map((item) => (
                <div key={item.key} className="space-y-1">
                  <label className="block font-bold text-slate-700">{item.label}</label>
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={draft[item.key] || ''}
                      onChange={(e) => updateDraft((p) => ({ ...p, [item.key]: e.target.value }))}
                      placeholder="رابط الصورة..."
                      className="flex-1 min-w-0 border border-slate-300 rounded-xl px-2.5 py-1.5"
                    />
                    <label className="inline-flex items-center px-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 cursor-pointer font-bold">
                      {uploadingKey === item.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadAsset(f, item.key, (url) => updateDraft((p) => ({ ...p, [item.key]: url })));
                        }}
                      />
                    </label>
                  </div>
                </div>
              ))}
              <div className="space-y-1">
                <label className="block font-bold text-slate-700">
                  شفافية العلامة المائية: {Math.round((draft.watermarkOpacity ?? 0.15) * 100)}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round((draft.watermarkOpacity ?? 0.15) * 100)}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, watermarkOpacity: Number(e.target.value) / 100 }))
                  }
                  className="w-full accent-emerald-600"
                />
              </div>
            </div>
          </div>

          {/* 11 Report Sections Checkboxes */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">الأقسام المشمولة في التقرير</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {PDF_SECTION_LABELS.map((sec) => (
                <label
                  key={sec.key}
                  className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={draft.includeSections[sec.key] !== false}
                    onChange={(e) =>
                      updateDraft((p) => ({
                        ...p,
                        includeSections: { ...p.includeSections, [sec.key]: e.target.checked },
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <span>{sec.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Custom Report Pages */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">صفحات مخصصة داخل التقرير</h3>
              <div className="flex flex-wrap gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => addCustomPage('text_and_image')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> نص وصورة
                </button>
                <button
                  type="button"
                  onClick={() => addCustomPage('image_only')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> صورة كاملة
                </button>
                <button
                  type="button"
                  onClick={() => addCustomPage('certificate')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> إدراج الشهادة
                </button>
              </div>
            </div>
            {(draft.customPages || []).length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد صفحات إضافية بعد.</p>
            ) : (
              <div className="space-y-2">
                {(draft.customPages || []).map((cp, idx) => (
                  <div key={cp.id} className="rounded-xl border border-slate-200 p-3 space-y-2 text-xs bg-slate-50/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={cp.enabled}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              customPages: (p.customPages || []).map((x) =>
                                x.id === cp.id ? { ...x, enabled: e.target.checked } : x
                              ),
                            }))
                          }
                          className="accent-emerald-600"
                        />
                        <input
                          type="text"
                          value={cp.title}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              customPages: (p.customPages || []).map((x) =>
                                x.id === cp.id ? { ...x, title: e.target.value } : x
                              ),
                            }))
                          }
                          className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-white"
                        />
                        <select
                          value={cp.position}
                          onChange={(e) =>
                            updateDraft((p) => ({
                              ...p,
                              customPages: (p.customPages || []).map((x) =>
                                x.id === cp.id
                                  ? { ...x, position: e.target.value === 'before' ? 'before' : 'after' }
                                  : x
                              ),
                            }))
                          }
                          className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-white"
                        >
                          <option value="before">قبل التقرير</option>
                          <option value="after">بعد التقرير</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            updateDraft((p) => {
                              const arr = [...(p.customPages || [])];
                              if (idx > 0) [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                              return { ...p, customPages: arr };
                            })
                          }
                          className="p-1 rounded border border-slate-300 bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === (draft.customPages || []).length - 1}
                          onClick={() =>
                            updateDraft((p) => {
                              const arr = [...(p.customPages || [])];
                              if (idx < arr.length - 1) [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                              return { ...p, customPages: arr };
                            })
                          }
                          className="p-1 rounded border border-slate-300 bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              customPages: (p.customPages || []).filter((x) => x.id !== cp.id),
                            }))
                          }
                          className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {cp.pageType !== 'certificate' && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {cp.pageType === 'text_and_image' && (
                          <textarea
                            rows={2}
                            value={cp.bodyText}
                            onChange={(e) =>
                              updateDraft((p) => ({
                                ...p,
                                customPages: (p.customPages || []).map((x) =>
                                  x.id === cp.id ? { ...x, bodyText: e.target.value } : x
                                ),
                              }))
                            }
                            placeholder="نص الصفحة..."
                            className="border border-slate-300 rounded-lg px-2 py-1 bg-white"
                          />
                        )}
                        <div className="flex gap-1.5 items-start">
                          <input
                            type="url"
                            value={cp.imageUrl}
                            onChange={(e) =>
                              updateDraft((p) => ({
                                ...p,
                                customPages: (p.customPages || []).map((x) =>
                                  x.id === cp.id ? { ...x, imageUrl: e.target.value } : x
                                ),
                              }))
                            }
                            placeholder="رابط صورة الصفحة..."
                            className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                          />
                          <label className="px-2 py-1.5 rounded-lg bg-white border border-slate-300 cursor-pointer font-bold">
                            رفع
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f)
                                  void handleUploadAsset(f, `cp_${cp.id}`, (url) =>
                                    updateDraft((p) => ({
                                      ...p,
                                      customPages: (p.customPages || []).map((x) =>
                                        x.id === cp.id ? { ...x, imageUrl: url } : x
                                      ),
                                    }))
                                  );
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: CERTIFICATE DESIGNER */}
      {!loading && subTab === 'certificate' && (
        <CertCanvasDesigner
          adminToken={adminToken}
          cert={activeCert}
          scopeKey={certScopeKey}
          isOverridden={isCertOverridden}
          scopeOptions={scopeOptions}
          onChangeScope={setCertScopeKey}
          onResetOverride={() =>
            updateDraft((p) => {
              const next = { ...(p.certificateOverrides || {}) };
              delete next[certScopeKey];
              return { ...p, certificateOverrides: next };
            })
          }
          onUpdateCert={updateActiveCert}
          students={reports}
          selectedStudentId={selectedStudentId}
          onSelectStudentId={setSelectedStudentId}
          onSaveStudentPhotos={handleSaveStudentPhotos}
          resolveProgramName={resolveProgramName}
          resolveClassroomName={resolveClassroomName}
          onNotice={(t, msg) => pushNotice(t, msg)}
        />
      )}

      {/* SUB-TAB 4: BATCH EXPORT, ZIP, EMAIL & TELEGRAM */}
      {!loading && subTab === 'batch_email' && (
        <div className="space-y-4">
          {/* Filters & Batch Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالاسم أو الرقم أو البريد..."
                  className="w-full pr-8 pl-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <select
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-2 font-bold bg-slate-50"
              >
                <option value="all">كل البرامج</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={classroomFilter}
                onChange={(e) => setClassroomFilter(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-2 font-bold bg-slate-50"
              >
                <option value="all">كل الفصول</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={docMode}
                onChange={(e) => setDocMode(e.target.value as 'certificate' | 'report' | 'both')}
                className="border border-sky-300 rounded-xl px-3 py-2 font-bold bg-sky-50 text-sky-900"
              >
                <option value="certificate">المستند: الشهادة فقط</option>
                <option value="report">المستند: التقرير فقط</option>
                <option value="both">المستند: التقرير + الشهادة</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedIds.size === filteredReports.length) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(filteredReports.map((r) => r.studentId)));
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 font-bold cursor-pointer"
                >
                  {selectedIds.size === filteredReports.length && filteredReports.length > 0
                    ? 'إلغاء تحديد الكل'
                    : `تحديد الكل (${filteredReports.length})`}
                </button>
                <span className="font-bold text-slate-600">
                  المحدد: <span className="text-sky-700">{targetStudents.length}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={batchBusy !== null || targetStudents.length === 0}
                  onClick={() => handleBatchPdfPreview()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  <Printer className="w-3.5 h-3.5" />
                  تصدير PDF مجمّع
                </button>
                <button
                  type="button"
                  disabled={batchBusy !== null || targetStudents.length === 0}
                  onClick={() => void handleBatchZip()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-bold cursor-pointer disabled:opacity-40"
                >
                  {batchBusy === 'zip' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
                  تحميل ZIP
                </button>
                <button
                  type="button"
                  disabled={batchBusy !== null || targetStudents.length === 0}
                  onClick={() => void handleBatchEmail()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  {batchBusy === 'email' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                  إرسال إيميل
                </button>
                <button
                  type="button"
                  disabled={batchBusy !== null || targetStudents.length === 0}
                  onClick={() => void handleBatchTelegram()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer disabled:opacity-40"
                >
                  {batchBusy === 'telegram' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  إرسال تيليغرام
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Email & Telegram Templates */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowEmailTemplates((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-extrabold text-slate-900 hover:bg-slate-50 cursor-pointer"
            >
              <span>قوالب الإيميل وإشعارات تيليغرام (عربي / تايلاندي / إنجليزي)</span>
              {showEmailTemplates ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showEmailTemplates && (
              <div className="p-4 border-t border-slate-200 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    {(['ar', 'th', 'en'] as SupportedCertLang[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setEmailTplLang(l)}
                        className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                          emailTplLang === l
                            ? 'bg-sky-600 text-white border-sky-700'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        {l === 'ar' ? '🇸🇦 عربي' : l === 'th' ? '🇹🇭 تايلاندي' : '🇬🇧 إنجليزي'}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3 font-bold">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ec.attachPdf !== false}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            emailConfig: { ...(p.emailConfig || ec), attachPdf: e.target.checked },
                          }))
                        }
                        className="accent-sky-600"
                      />
                      إرفاق PDF بالإيميل
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(ec.sendTelegramNotification)}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            emailConfig: { ...(p.emailConfig || ec), sendTelegramNotification: e.target.checked },
                          }))
                        }
                        className="accent-emerald-600"
                      />
                      إشعار تيليغرام تلقائي مع الإيميل
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(ec.attachPdfInTelegram)}
                        onChange={(e) =>
                          updateDraft((p) => ({
                            ...p,
                            emailConfig: { ...(p.emailConfig || ec), attachPdfInTelegram: e.target.checked },
                          }))
                        }
                        className="accent-emerald-600"
                      />
                      إرسال PDF عبر تيليغرام
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">عنوان إيميل الشهادة</label>
                    <input
                      type="text"
                      value={
                        emailTplLang === 'th'
                          ? ec.certSubjectTh || ''
                          : emailTplLang === 'en'
                          ? ec.certSubjectEn || ''
                          : ec.certSubject
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          emailConfig: {
                            ...(p.emailConfig || ec),
                            ...(emailTplLang === 'th'
                              ? { certSubjectTh: v }
                              : emailTplLang === 'en'
                              ? { certSubjectEn: v }
                              : { certSubject: v }),
                          },
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">عنوان إيميل التقرير</label>
                    <input
                      type="text"
                      value={
                        emailTplLang === 'th'
                          ? ec.reportSubjectTh || ''
                          : emailTplLang === 'en'
                          ? ec.reportSubjectEn || ''
                          : ec.reportSubject
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          emailConfig: {
                            ...(p.emailConfig || ec),
                            ...(emailTplLang === 'th'
                              ? { reportSubjectTh: v }
                              : emailTplLang === 'en'
                              ? { reportSubjectEn: v }
                              : { reportSubject: v }),
                          },
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">نص رسالة تيليغرام</label>
                    <textarea
                      rows={2}
                      value={
                        emailTplLang === 'th'
                          ? ec.telegramMessageTemplateTh || ''
                          : emailTplLang === 'en'
                          ? ec.telegramMessageTemplateEn || ''
                          : ec.telegramMessageTemplate || ''
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          emailConfig: {
                            ...(p.emailConfig || ec),
                            ...(emailTplLang === 'th'
                              ? { telegramMessageTemplateTh: v }
                              : emailTplLang === 'en'
                              ? { telegramMessageTemplateEn: v }
                              : { telegramMessageTemplate: v }),
                          },
                        }));
                      }}
                      className="w-full border border-slate-300 rounded-xl px-3 py-1.5"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Students Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="p-3 text-center w-10">اختيار</th>
                  <th className="p-3 text-right">الطالب / الرقم</th>
                  <th className="p-3 text-right">البرنامج / الفصل</th>
                  <th className="p-3 text-center">المتوسط</th>
                  <th className="p-3 text-right min-w-[220px]">البريد الإلكتروني</th>
                  <th className="p-3 text-center">الحالة</th>
                  <th className="p-3 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReports.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      لا يوجد طلاب مطابقون للبحث.
                    </td>
                  </tr>
                ) : (
                  filteredReports.map((r) => {
                    const log = dispatchLog[r.studentId];
                    const emailVal = emailOverrides[r.studentId] ?? r.email ?? '';
                    const isChecked = selectedIds.has(r.studentId);
                    return (
                      <tr key={r.studentId} className={isChecked ? 'bg-sky-50/40' : ''}>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(r.studentId);
                                else next.delete(r.studentId);
                                return next;
                              });
                            }}
                            className="accent-sky-600"
                          />
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{r.studentName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">#{r.studentId}</div>
                        </td>
                        <td className="p-3 text-slate-600">
                          <div>{resolveProgramName(r)}</div>
                          {resolveClassroomName(r) && (
                            <div className="text-[11px] text-slate-400">{resolveClassroomName(r)}</div>
                          )}
                        </td>
                        <td className="p-3 text-center font-extrabold text-emerald-700">
                          {Math.round(r.overallScore)}%
                        </td>
                        <td className="p-3">
                          <div className="flex gap-1">
                            <input
                              type="email"
                              value={emailVal}
                              onChange={(e) =>
                                setEmailOverrides((p) => ({ ...p, [r.studentId]: e.target.value }))
                              }
                              placeholder="student@email.com"
                              className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1 text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={savingEmailId === r.studentId}
                              onClick={() => void handleSaveRowEmail(r)}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-emerald-50 border border-slate-300 cursor-pointer"
                              title="حفظ الإيميل في الشيت"
                            >
                              {savingEmailId === r.studentId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1 text-[10px] font-bold">
                            {log?.pdf && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">PDF</span>
                            )}
                            {log?.email && (
                              <span
                                className={`px-1.5 py-0.5 rounded ${
                                  log.email.ok ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                إيميل
                              </span>
                            )}
                            {log?.telegram && (
                              <span
                                className={`px-1.5 py-0.5 rounded ${
                                  log.telegram.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                TG
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => openSinglePreview('certificate', r)}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 cursor-pointer"
                              title="معاينة الشهادة"
                            >
                              <Award className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openSinglePreview('report', r)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 cursor-pointer"
                              title="معاينة التقرير"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={rowBusyId !== null}
                              onClick={async () => {
                                setRowBusyId(r.studentId);
                                try {
                                  const ok = await sendEmailOne(r);
                                  pushNotice(ok ? 'ok' : 'err', ok ? `تم إرسال الإيميل إلى ${r.studentName}.` : `تعذر إرسال الإيميل إلى ${r.studentName}.`);
                                } finally {
                                  setRowBusyId(null);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 cursor-pointer disabled:opacity-40"
                              title="إرسال إيميل"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={rowBusyId !== null}
                              onClick={async () => {
                                setRowBusyId(r.studentId);
                                try {
                                  const ok = await sendTelegramOne(r);
                                  pushNotice(ok ? 'ok' : 'err', ok ? `تم الإرسال إلى ${r.studentName} عبر تيليغرام.` : `تعذر إرسال تيليغرام إلى ${r.studentName}.`);
                                } finally {
                                  setRowBusyId(null);
                                }
                              }}
                              className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 cursor-pointer disabled:opacity-40"
                              title="إرسال تيليغرام"
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sandbox-safe Printable HTML Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">{previewModal.title}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => iframeRef.current?.contentWindow?.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  طباعة / حفظ كـ PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              ref={iframeRef}
              title={previewModal.title}
              srcDoc={previewModal.html}
              className="flex-1 w-full bg-slate-200 border-0"
            />
          </div>
        </div>
      )}
    </div>
  );
}
