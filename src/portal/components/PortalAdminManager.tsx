import React, { useEffect, useMemo, useState } from 'react';
import {
  Globe,
  Users,
  ShoppingCart,
  Plus,
  Trash2,
  Edit3,
  Save,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ArrowRightLeft,
  Bot,
  Copy,
  Check,
  Search,
  ListChecks,
  X,
  Image as ImageIcon,
  Languages,
  Share2,
  ClipboardCheck,
  Link2,
  Mail,
  Hash,
  Loader2,
  Send,
  Sparkles,
  Upload,
  Ban,
  MapPin,
  Smartphone,
  ShieldOff,
  AlertTriangle,
  Filter,
} from 'lucide-react';
import {
  BlockedContactEntry,
  PortalContentItem,
  PortalItemActionType,
  PortalPublicData,
  PortalSocialChannel,
  PortalSocialIconKey,
  ProgramRequestRecord,
  ProgramRequestStatus,
  RegistrationQuestion,
  RegistrationQuestionType,
  RegistrationSubmissionRecord,
  StorePublicData,
  StudentRegistrant,
} from '../bridge/types';
import { StoreAdminManager } from '../bridge/storeStub';
import { getLocalStoreData, saveLocalStoreData } from '../bridge/storeStub';
import type { CourseClassroom, CourseProgram } from '../../types/flipbook';
import {
  PORTAL_UI_TEXT_METADATA,
  buildAccessShareUrl,
  buildRegistrationShareUrl,
  deleteProgramRequestInSheets,
  deleteRegistrationSubmissionInSheets,
  fetchPortalDataFromSheets,
  fetchProgramRequestsFromSheets,
  fetchRegistrationQuestionsFromSheets,
  fetchRegistrationSubmissionsFromSheets,
  isDevPreviewOrigin,
  savePortalDataToSheets,
  saveRegistrationQuestionsToSheets,
  testPortalWelcomeEmail,
  transferRegistrationStageInSheets,
  updateProgramRequestStatusInSheets,
  uploadPortalFileToDrive,
} from '../utils/portalSheets';
import { getDirectImageUrl } from '../utils/mediaUrl';
import { fetchIDRegistrantsDetailed, normalizeDigits, sanitizeExternalUrl } from '../bridge/portalApi';
import {
  findSubmissionSimilarityMap,
  getSubmissionKeyForSimilarity,
  normalizeEmailForMatch,
  normalizePhoneForMatch,
  normalizeSocialForMatch,
  SimilarityMatchItem,
} from '../utils/duplicateDetection';
import { SupportedLang, translateBatchWithAI, translateSingleWithAI } from '../bridge/translations';

interface PortalAdminManagerProps {
  portalData: PortalPublicData;
  onUpdatePortalData: (next: PortalPublicData) => void;
  questions: RegistrationQuestion[];
  onUpdateQuestions: (next: RegistrationQuestion[]) => void;
  programs: CourseProgram[];
  courseClassrooms?: CourseClassroom[];
  webhookUrl: string;
  onRefreshRegistrants?: () => void;
  onPreviewPublicPortal?: () => void;
  storeData?: StorePublicData;
  onUpdateStoreData?: (next: StorePublicData) => void;
  onOpenStorePreview?: () => void;
  geminiApiKey?: string;
  quickFocusSection?: 'programRequests' | 'submissions';
}

const QUESTION_TYPE_LABELS: Record<RegistrationQuestionType, string> = {
  text: 'نص قصير',
  textarea: 'نص طويل / فقرة',
  number: 'رقم',
  phone: 'رقم هاتف / واتساب',
  email: 'بريد إلكتروني',
  select: 'قائمة اختيار متعددة',
  file: 'رفع ملف / صورة (Google Drive + كاميرا)',
  social_channels: 'قنوات التواصل المتدرجة (لاين / فيسبوك ← البدائل)',
};

const CONTENT_SECTION_LABELS: Record<'about' | 'programs' | 'gallery' | 'videos', string> = {
  about: 'عن المؤسسة والمميزات',
  programs: 'البرامج والمسارات التعليمية',
  gallery: 'معرض الأعمال والصور',
  videos: 'مكتبة الفيديو التعريفية',
};

const SOCIAL_ICON_LABELS: Record<PortalSocialIconKey, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  youtube: 'YouTube',
  line: 'LINE',
  whatsapp: 'WhatsApp',
  telegram: 'Telegram',
  tiktok: 'TikTok',
  x: 'X (Twitter)',
  globe: 'موقع إلكتروني',
  custom: 'أيقونة مخصصة (رابط صورة)',
};

const ACTION_TYPE_LABELS: Record<PortalItemActionType, string> = {
  none: 'بدون زر (عرض نصي فقط)',
  open_register: 'فتح استمارة التسجيل الجديد (المرحلة 1)',
  open_program_request: 'فتح نافذة طلب الالتحاق بالبرنامج (للمشتركين)',
  scroll_section: 'الانتقال إلى قسم في نفس الصفحة',
  external_url: 'فتح رابط خارجي',
};

export const PortalAdminManager: React.FC<PortalAdminManagerProps> = ({
  portalData,
  onUpdatePortalData,
  questions,
  onUpdateQuestions,
  programs,
  courseClassrooms = [],
  webhookUrl,
  onRefreshRegistrants,
  onPreviewPublicPortal,
  storeData,
  onUpdateStoreData,
  onOpenStorePreview,
  geminiApiKey,
  quickFocusSection,
}) => {
  const [subTab, setSubTab] = useState<
    'submissions' | 'programRequests' | 'content' | 'translations' | 'questions' | 'store'
  >(quickFocusSection || 'submissions');
  const [localStoreFallback, setLocalStoreFallback] = useState<StorePublicData>(() =>
    getLocalStoreData()
  );
  const resolvedStoreData = storeData || localStoreFallback;
  const handleStoreChange = (next: StorePublicData) => {
    setLocalStoreFallback(next);
    saveLocalStoreData(next);
    onUpdateStoreData?.(next);
  };
  const [banner, setBanner] = useState<{ success: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Content item editor state (programs managed centrally inside StoreAdminManager)
  const [activeContentSection, setActiveContentSection] = useState<
    'about' | 'gallery' | 'videos'
  >('about');
  const [editingItem, setEditingItem] = useState<PortalContentItem | null>(null);
  const [galleryUrlDraft, setGalleryUrlDraft] = useState('');

  // Question editor state
  const [editingQuestion, setEditingQuestion] = useState<RegistrationQuestion | null>(null);
  const [optionsDraft, setOptionsDraft] = useState('');
  const [optionsEnDraft, setOptionsEnDraft] = useState('');
  const [optionsThDraft, setOptionsThDraft] = useState('');
  const [translatingQuestion, setTranslatingQuestion] = useState(false);
  const [batchTranslatingQuestions, setBatchTranslatingQuestions] = useState(false);

  // Submissions review & Stage 2 promotion state
  const [submissions, setSubmissions] = useState<RegistrationSubmissionRecord[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<
    'all' | 'stage1_default' | 'stage2_assigned' | 'paused' | 'similar'
  >('all');
  const [transferProgramMap, setTransferProgramMap] = useState<Record<string, string>>({});
  const [transferClassroomMap, setTransferClassroomMap] = useState<Record<string, string>>({});
  const [transferNotesMap, setTransferNotesMap] = useState<Record<string, string>>({});
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Program Enrollment Requests state (طلبات_البرامج)
  const [programRequests, setProgramRequests] = useState<ProgramRequestRecord[]>([]);
  const [loadingProgramRequests, setLoadingProgramRequests] = useState(false);
  const [reqFilter, setReqFilter] = useState<'all' | ProgramRequestStatus>('all');
  const [reqSearch, setReqSearch] = useState('');
  const [reqTargetMap, setReqTargetMap] = useState<Record<string, string>>({});
  const [reqClassroomMap, setReqClassroomMap] = useState<Record<string, string>>({});
  const [reqNotesMap, setReqNotesMap] = useState<Record<string, string>>({});
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [confirmDeleteReqId, setConfirmDeleteReqId] = useState<string | null>(null);
  const [registrants, setRegistrants] = useState<StudentRegistrant[]>([]);

  const getClassroomsForProg = (progId?: string) =>
    courseClassrooms.filter((c) => c.programId === progId);

  // Translation section filter state (split Static UI vs Dynamic Content)
  const [transSubMode, setTransSubMode] = useState<'static' | 'dynamic'>('static');
  const [showOnlyUntranslatedPortal, setShowOnlyUntranslatedPortal] = useState(false);
  const [transItemSection, setTransItemSection] = useState<'about' | 'programs' | 'gallery' | 'videos'>('about');
  const [translatingPortalKey, setTranslatingPortalKey] = useState<string | null>(null);
  const [batchTranslatingPortal, setBatchTranslatingPortal] = useState(false);

  // Clipboard copy badges
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Email diagnostics state
  const [testEmailTarget, setTestEmailTarget] = useState<string>(
    () => portalData.settings.adminNotificationEmail || portalData.settings.contactEmail || ''
  );
  const [testingEmail, setTestingEmail] = useState(false);
  const [emailDiagResult, setEmailDiagResult] = useState<{
    success: boolean;
    message: string;
    remainingQuota?: number;
  } | null>(null);
  const [uploadingShareImgField, setUploadingShareImgField] = useState<
    'accessShareImageUrl' | 'registerShareImageUrl' | null
  >(null);

  const handleUploadSharePreviewImage = async (
    field: 'accessShareImageUrl' | 'registerShareImageUrl',
    file: File
  ) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setBanner({ success: false, text: 'حجم صورة المعاينة يجب أن يكون أقل من 10 ميجابايت.' });
      return;
    }
    setUploadingShareImgField(field);
    try {
      const base64: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
        reader.readAsDataURL(file);
      });
      const res = await uploadPortalFileToDrive(
        webhookUrl,
        base64,
        `og_${field === 'accessShareImageUrl' ? 'access' : 'register'}_${Date.now()}_${file.name}`,
        file.type || 'image/png'
      );
      if (res.success && res.url) {
        updateSettings({ [field]: res.url });
        setBanner({
          success: true,
          text: 'تم رفع الصورة إلى Google Drive! اضغط «حفظ الإعدادات في الشيت» لتثبيتها في معاينات المشاركة.',
        });
      } else {
        setBanner({ success: false, text: res.error || 'تعذر رفع الصورة إلى Google Drive.' });
      }
    } catch (err: any) {
      setBanner({ success: false, text: err?.message || 'حدث خطأ أثناء رفع الصورة.' });
    } finally {
      setUploadingShareImgField(null);
    }
  };

  const handleRunEmailTest = async () => {
    const target = (testEmailTarget || portalData.settings.adminNotificationEmail || portalData.settings.contactEmail || '').trim();
    if (!target) {
      setEmailDiagResult({ success: false, message: 'يرجى إدخال بريد إلكتروني صحيح للاختبار أولاً.' });
      return;
    }
    setTestingEmail(true);
    setEmailDiagResult(null);
    try {
      const res = await testPortalWelcomeEmail(webhookUrl, {
        toEmail: target,
        academyName: portalData.settings.academyName || 'المنصة التعليمية',
        adminNotificationEmail: portalData.settings.contactEmail || portalData.settings.adminNotificationEmail || '',
      });
      setEmailDiagResult({
        success: res.success,
        message: res.message,
        remainingQuota: res.quota,
      });
    } finally {
      setTestingEmail(false);
    }
  };

  const loadSubmissions = async () => {
    setLoadingSubmissions(true);
    try {
      const res = await fetchRegistrationSubmissionsFromSheets(webhookUrl);
      setSubmissions(res.submissions || []);
      if (res.needsScriptUpdate) {
        setBanner({
          success: false,
          text: 'ملاحظة: كود Google Apps Script المنشور يحتاج تحديثاً (New Version) لقراءة ورقة طلبات_التسجيل من السحابة.',
        });
      }
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const loadProgramRequests = async (
    showSuccessBanner = false
  ): Promise<{ success: boolean; count: number; needsScriptUpdate?: boolean }> => {
    setLoadingProgramRequests(true);
    try {
      const res = await fetchProgramRequestsFromSheets(webhookUrl);
      const list = res.requests || [];
      setProgramRequests(list);
      if (res.needsScriptUpdate) {
        setBanner({
          success: false,
          text: 'كود Google Apps Script يحتاج نشر نسخة جديدة (New Version) لقراءة ورقة طلبات_البرامج من السحابة.',
        });
      } else if (!res.success) {
        setBanner({
          success: false,
          text: 'تعذر تحديث طلبات البرامج من Google Sheets حالياً. تأكد من الاتصال وصلاحية الرابط.',
        });
      } else if (showSuccessBanner) {
        setBanner({
          success: true,
          text: `تم تحديث طلبات البرامج من الشيت (${list.length} طلب).`,
        });
      }
      return {
        success: res.success,
        count: list.length,
        needsScriptUpdate: res.needsScriptUpdate,
      };
    } finally {
      setLoadingProgramRequests(false);
    }
  };

  const loadRegistrants = async () => {
    try {
      const res = await fetchIDRegistrantsDetailed(webhookUrl);
      if (Array.isArray(res.registrants)) {
        setRegistrants(res.registrants);
      }
    } catch {}
  };

  useEffect(() => {
    loadSubmissions();
    loadProgramRequests();
    loadRegistrants();
  }, [webhookUrl]);

  const handleSavePortal = async (overrideData?: PortalPublicData) => {
    setBusy(true);
    setBanner(null);
    try {
      const target = overrideData || portalData;
      const res = await savePortalDataToSheets(webhookUrl, target);
      setBanner({ success: res.success, text: res.message });
    } finally {
      setBusy(false);
    }
  };

  const handlePullPortal = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchPortalDataFromSheets(webhookUrl);
      onUpdatePortalData(res.data);
      setBanner({
        success: res.success,
        text: res.success
          ? 'تم سحب محتوى وإعدادات البوابة العامة من Google Sheets بنجاح!'
          : 'تعذر السحب من الشيت؛ تم عرض النسخة المحفوظة محلياً.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestions = async (overrideList?: RegistrationQuestion[]) => {
    setBusy(true);
    setBanner(null);
    try {
      const target = overrideList || questions;
      const res = await saveRegistrationQuestionsToSheets(webhookUrl, target);
      setBanner({ success: res.success, text: res.message });
    } finally {
      setBusy(false);
    }
  };

  const handlePullQuestions = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchRegistrationQuestionsFromSheets(webhookUrl);
      onUpdateQuestions(res.questions);
      setBanner({
        success: res.success,
        text: res.success
          ? 'تم سحب أسئلة التسجيل من ورقة أسئلة_التسجيل بنجاح!'
          : 'تم تحميل النسخة المحلية لأسئلة التسجيل.',
      });
    } finally {
      setBusy(false);
    }
  };

  const submissionIndexMap = useMemo(() => {
    const map = new Map<RegistrationSubmissionRecord, number>();
    submissions.forEach((s, idx) => map.set(s, idx));
    return map;
  }, [submissions]);

  const submissionSimilarityMap = useMemo(
    () =>
      findSubmissionSimilarityMap(
        submissions,
        registrants,
        portalData.settings.dismissedSimilarityKeys || []
      ),
    [submissions, registrants, portalData.settings.dismissedSimilarityKeys]
  );

  const getMatchesForSubmission = (sub: RegistrationSubmissionRecord): SimilarityMatchItem[] => {
    const idx = submissionIndexMap.get(sub) ?? 0;
    return submissionSimilarityMap.get(getSubmissionKeyForSimilarity(sub, idx)) || [];
  };

  const similarSubsCount = useMemo(
    () => submissions.filter((s) => getMatchesForSubmission(s).length > 0).length,
    [submissions, submissionSimilarityMap, submissionIndexMap]
  );

  const handleDismissSubmissionSimilarity = async (matches: SimilarityMatchItem[]) => {
    const keysToAdd = matches.flatMap((m) => [m.pairKey, ...m.clusterKeys]).filter(Boolean);
    if (keysToAdd.length === 0) return;
    const prevKeys = portalData.settings.dismissedSimilarityKeys || [];
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        dismissedSimilarityKeys: Array.from(new Set([...prevKeys, ...keysToAdd])),
      },
    };
    onUpdatePortalData(nextPortal);
    const res = await savePortalDataToSheets(webhookUrl, nextPortal);
    setBanner({
      success: res.success,
      text: res.success
        ? 'تم تعليم تنبيه التشابه كـ «تم الاطلاع» وحفظه في الشيت.'
        : 'تم تعليم التنبيه محلياً؛ يرجى حفظ إعدادات البوابة لمزامنته مع الشيت.',
    });
  };

  const blockedDevicesSet = useMemo(
    () => new Set((portalData.settings.blockedDevices || []).map((d) => String(d || '').trim().toLowerCase()).filter(Boolean)),
    [portalData.settings.blockedDevices]
  );

  const blockedContactsList = portalData.settings.blockedContacts || [];

  const isSubContactsBlocked = (sub: RegistrationSubmissionRecord): boolean => {
    const pNorm = normalizePhoneForMatch(sub.phone);
    const eNorm = normalizeEmailForMatch(sub.email);
    const sNorm = normalizeSocialForMatch(sub.telegramUsername);
    return blockedContactsList.some(
      (b) =>
        (b.type === 'phone' && pNorm && normalizePhoneForMatch(b.value) === pNorm) ||
        (b.type === 'email' && eNorm && normalizeEmailForMatch(b.value) === eNorm) ||
        (b.type === 'social' && sNorm && normalizeSocialForMatch(b.value) === sNorm)
    );
  };

  const handleToggleBlockSubDevice = async (deviceId?: string, studentName?: string) => {
    const clean = String(deviceId || '').trim();
    if (!clean) return;
    const prev = portalData.settings.blockedDevices || [];
    const exists = prev.some((d) => d.trim().toLowerCase() === clean.toLowerCase());
    const nextDevices = exists
      ? prev.filter((d) => d.trim().toLowerCase() !== clean.toLowerCase())
      : Array.from(new Set([...prev, clean]));
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        blockedDevices: nextDevices,
      },
    };
    onUpdatePortalData(nextPortal);
    const res = await savePortalDataToSheets(webhookUrl, nextPortal);
    setBanner({
      success: res.success,
      text: exists
        ? `تم رفع المنع عن الجهاز (${clean.slice(0, 12)}) وحفظ الإعدادات.`
        : `تم حظر تسجيل هذا الجهاز (${studentName || clean.slice(0, 12)}) بصمت وحفظه في الشيت.`,
    });
  };

  const handleToggleBlockSubContacts = async (sub: RegistrationSubmissionRecord) => {
    const pNorm = normalizePhoneForMatch(sub.phone);
    const eNorm = normalizeEmailForMatch(sub.email);
    const sNorm = normalizeSocialForMatch(sub.telegramUsername);
    const entries: BlockedContactEntry[] = [];
    const nowIso = new Date().toISOString().slice(0, 10);
    if (pNorm) {
      entries.push({ type: 'phone', value: pNorm, displayValue: sub.phone, studentName: sub.studentName, blockedAt: nowIso });
    }
    if (eNorm) {
      entries.push({ type: 'email', value: eNorm, displayValue: sub.email, studentName: sub.studentName, blockedAt: nowIso });
    }
    if (sNorm) {
      entries.push({ type: 'social', value: sNorm, displayValue: sub.telegramUsername, studentName: sub.studentName, blockedAt: nowIso });
    }
    if (entries.length === 0) {
      setBanner({ success: false, text: 'لا توجد بيانات اتصال (هاتف/بريد/معرف تواصل) لحظرها في هذا الطلب.' });
      return;
    }
    const prev = portalData.settings.blockedContacts || [];
    const currentlyBlocked = isSubContactsBlocked(sub);
    const nextContacts = currentlyBlocked
      ? prev.filter(
          (b) =>
            !(
              (b.type === 'phone' && pNorm && normalizePhoneForMatch(b.value) === pNorm) ||
              (b.type === 'email' && eNorm && normalizeEmailForMatch(b.value) === eNorm) ||
              (b.type === 'social' && sNorm && normalizeSocialForMatch(b.value) === sNorm)
            )
        )
      : [
          ...prev,
          ...entries.filter(
            (e) => !prev.some((b) => b.type === e.type && b.value.toLowerCase() === e.value.toLowerCase())
          ),
        ];
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        blockedContacts: nextContacts,
      },
    };
    onUpdatePortalData(nextPortal);
    const res = await savePortalDataToSheets(webhookUrl, nextPortal);
    setBanner({
      success: res.success,
      text: currentlyBlocked
        ? `تم إلغاء منع بيانات الاتصال الخاصة بـ «${sub.studentName}».`
        : `تم منع التسجيل بهذه البيانات (الهاتف / البريد / التواصل) لـ «${sub.studentName}» وحفظ القائمة.`,
    });
  };

  const filteredSubmissions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (stageFilter === 'similar') {
        if (getMatchesForSubmission(sub).length === 0) return false;
      } else if (stageFilter !== 'all' && sub.stage !== stageFilter) {
        return false;
      }
      if (!q) return true;
      return (
        sub.studentName.toLowerCase().includes(q) ||
        sub.registrationId.toLowerCase().includes(q) ||
        (sub.phone || '').toLowerCase().includes(q) ||
        (sub.email || '').toLowerCase().includes(q) ||
        (sub.telegramUsername || '').toLowerCase().includes(q)
      );
    });
  }, [submissions, searchTerm, stageFilter, submissionSimilarityMap, submissionIndexMap]);

  const stageCounts = useMemo(() => {
    let s1 = 0;
    let s2 = 0;
    let paused = 0;
    submissions.forEach((s) => {
      if (s.stage === 'stage2_assigned') s2++;
      else if (s.stage === 'paused') paused++;
      else s1++;
    });
    return { total: submissions.length, s1, s2, paused, similar: similarSubsCount };
  }, [submissions, similarSubsCount]);

  const filteredProgramRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return programRequests.filter((r) => {
      if (reqFilter !== 'all' && r.status !== reqFilter) return false;
      if (!q) return true;
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.registrationId.toLowerCase().includes(q) ||
        r.targetProgramTitle.toLowerCase().includes(q) ||
        r.requestId.toLowerCase().includes(q)
      );
    });
  }, [programRequests, reqFilter, reqSearch]);

  const reqCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    programRequests.forEach((r) => {
      if (r.status === 'approved') approved++;
      else if (r.status === 'rejected') rejected++;
      else pending++;
    });
    return { total: programRequests.length, pending, approved, rejected };
  }, [programRequests]);

  const updateSettings = (patch: Partial<PortalPublicData['settings']>) => {
    onUpdatePortalData({
      ...portalData,
      settings: {
        ...portalData.settings,
        ...patch,
      },
    });
  };

  const updateSocialChannel = (channelId: string, patch: Partial<PortalSocialChannel>) => {
    const next = (portalData.settings.socialChannels || []).map((ch) =>
      ch.id === channelId ? { ...ch, ...patch } : ch
    );
    updateSettings({ socialChannels: next });
  };

  const addSocialChannel = (preset?: { appName: string; iconKey: PortalSocialIconKey }) => {
    const existing = portalData.settings.socialChannels || [];
    const nextItem: PortalSocialChannel = {
      id: `soc_${Date.now()}`,
      appName: preset?.appName || 'قناة جديدة',
      iconKey: preset?.iconKey || 'globe',
      url: '',
      enabled: true,
      sortOrder: existing.length + 1,
      showInContact: true,
      showInFooter: true,
    };
    updateSettings({ socialChannels: [...existing, nextItem] });
  };

  const moveSocialChannel = (idx: number, delta: number) => {
    const list = [...(portalData.settings.socialChannels || [])].sort(
      (a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)
    );
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;
    updateSettings({
      socialChannels: list.map((c, i) => ({ ...c, sortOrder: i + 1 })),
    });
  };

  const deleteSocialChannel = (channelId: string) => {
    const next = (portalData.settings.socialChannels || [])
      .filter((c) => c.id !== channelId)
      .map((c, i) => ({ ...c, sortOrder: i + 1 }));
    updateSettings({ socialChannels: next });
  };

  const updateUiTextEntry = (
    key: string,
    patch: Partial<{ ar: string; en: string; th: string; visible: boolean }>
  ) => {
    const current = portalData.settings.uiTexts || {};
    const existing = current[key] || { ar: '', en: '', th: '', visible: true };
    updateSettings({
      uiTexts: {
        ...current,
        [key]: {
          ...existing,
          ...patch,
        },
      },
    });
  };

  const updateItemTranslationField = (
    itemId: string,
    patch: Partial<PortalContentItem>
  ) => {
    onUpdatePortalData({
      ...portalData,
      items: portalData.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    });
  };

  const PORTAL_SETTINGS_TR_ROWS = useMemo(
    () =>
      [
        { label: 'اسم المؤسسة / الأكاديمية', arKey: 'academyName', enKey: 'academyNameEn', thKey: 'academyNameTh' },
        { label: 'نص صورة الواجهة الرئيسية (Tagline)', arKey: 'academyTagline', enKey: 'academyTaglineEn', thKey: 'academyTaglineTh' },
        { label: 'العنوان الرئيسي (Hero Title)', arKey: 'heroTitle', enKey: 'heroTitleEn', thKey: 'heroTitleTh' },
        { label: 'النص الترحيبي (Hero Subtitle)', arKey: 'heroSubtitle', enKey: 'heroSubtitleEn', thKey: 'heroSubtitleTh' },
        { label: 'نص شريط التنبيه العلوي', arKey: 'announcementText', enKey: 'announcementTextEn', thKey: 'announcementTextTh' },
        { label: 'عنوان بانر المرحلة التمهيدية (للمشترك)', arKey: 'stage1BannerTitle', enKey: 'stage1BannerTitleEn', thKey: 'stage1BannerTitleTh' },
        { label: 'نص بانر المرحلة التمهيدية (للمشترك)', arKey: 'stage1BannerBody', enKey: 'stage1BannerBodyEn', thKey: 'stage1BannerBodyTh' },
      ] as const,
    []
  );

  const missingPortalTrCount = useMemo(() => {
    let missing = 0;
    PORTAL_UI_TEXT_METADATA.forEach((m) => {
      const e = portalData.settings.uiTexts?.[m.key];
      if (e?.ar?.trim() && (!e.en?.trim() || !e.th?.trim())) missing++;
    });
    PORTAL_SETTINGS_TR_ROWS.forEach((r) => {
      const ar = String((portalData.settings as any)[r.arKey] || '').trim();
      const en = String((portalData.settings as any)[r.enKey] || '').trim();
      const th = String((portalData.settings as any)[r.thKey] || '').trim();
      if (ar && (!en || !th)) missing++;
    });
    portalData.items.forEach((it) => {
      const pairs: [keyof PortalContentItem, keyof PortalContentItem, keyof PortalContentItem][] = [
        ['title', 'titleEn', 'titleTh'],
        ['subtitle', 'subtitleEn', 'subtitleTh'],
        ['badgeText', 'badgeTextEn', 'badgeTextTh'],
        ['description', 'descriptionEn', 'descriptionTh'],
        ['linkLabel', 'linkLabelEn', 'linkLabelTh'],
        ['metaPrimary', 'metaPrimaryEn', 'metaPrimaryTh'],
        ['metaSecondary', 'metaSecondaryEn', 'metaSecondaryTh'],
        ['duration', 'durationEn', 'durationTh'],
        ['startDate', 'startDateEn', 'startDateTh'],
        ['instructor', 'instructorEn', 'instructorTh'],
      ];
      pairs.forEach(([arK, enK, thK]) => {
        const ar = String(it[arK] || '').trim();
        const en = String(it[enK] || '').trim();
        const th = String(it[thK] || '').trim();
        if (ar && (!en || !th)) missing++;
      });
      (it.syllabus || []).forEach((line, idx) => {
        if (line?.trim() && (!it.syllabusEn?.[idx]?.trim() || !it.syllabusTh?.[idx]?.trim())) {
          missing++;
        }
      });
    });
    return missing;
  }, [portalData, PORTAL_SETTINGS_TR_ROWS]);

  const handleTranslateUiText = async (uiKey: string, sourceText: string) => {
    if (!sourceText.trim()) return;
    setTranslatingPortalKey(`ui_${uiKey}`);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      const cur = portalData.settings.uiTexts?.[uiKey];
      updateUiTextEntry(uiKey, {
        ar: cur?.ar || sourceText,
        en: res.en || cur?.en || '',
        th: res.th || cur?.th || '',
      });
    } finally {
      setTranslatingPortalKey(null);
    }
  };

  const handleTranslateSettingRow = async (arKey: string, enKey: string, thKey: string, sourceText: string) => {
    if (!sourceText.trim()) return;
    setTranslatingPortalKey(`set_${arKey}`);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      updateSettings({
        [enKey]: res.en || (portalData.settings as any)[enKey] || '',
        [thKey]: res.th || (portalData.settings as any)[thKey] || '',
      } as any);
    } finally {
      setTranslatingPortalKey(null);
    }
  };

  const handleTranslateItemField = async (
    item: PortalContentItem,
    arKey: keyof PortalContentItem,
    enKey: keyof PortalContentItem,
    thKey: keyof PortalContentItem
  ) => {
    const sourceText = String(item[arKey] || '').trim();
    if (!sourceText) return;
    setTranslatingPortalKey(`item_${item.id}_${String(arKey)}`);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      updateItemTranslationField(item.id, {
        [enKey]: res.en || (item[enKey] as string) || '',
        [thKey]: res.th || (item[thKey] as string) || '',
      } as any);
    } finally {
      setTranslatingPortalKey(null);
    }
  };

  const handleTranslateItemSyllabus = async (item: PortalContentItem) => {
    const lines = item.syllabus || [];
    const queue = lines
      .map((line, idx) => ({ id: `syl_${idx}`, text: (line || '').trim() }))
      .filter((q) => Boolean(q.text));
    if (queue.length === 0) return;
    setTranslatingPortalKey(`item_${item.id}_syllabus`);
    try {
      const res = await translateBatchWithAI(queue, geminiApiKey);
      const nextEn = lines.map((l, idx) => res[`syl_${idx}`]?.en || item.syllabusEn?.[idx] || '');
      const nextTh = lines.map((l, idx) => res[`syl_${idx}`]?.th || item.syllabusTh?.[idx] || '');
      updateItemTranslationField(item.id, {
        syllabusEn: nextEn,
        syllabusTh: nextTh,
      });
    } finally {
      setTranslatingPortalKey(null);
    }
  };

  const handleBatchTranslateMissingPortal = async () => {
    const queue: { id: string; text: string }[] = [];
    PORTAL_UI_TEXT_METADATA.forEach((m) => {
      const e = portalData.settings.uiTexts?.[m.key];
      if (e?.ar?.trim() && (!e.en?.trim() || !e.th?.trim())) {
        queue.push({ id: `ui::${m.key}`, text: e.ar.trim() });
      }
    });
    PORTAL_SETTINGS_TR_ROWS.forEach((r) => {
      const ar = String((portalData.settings as any)[r.arKey] || '').trim();
      const en = String((portalData.settings as any)[r.enKey] || '').trim();
      const th = String((portalData.settings as any)[r.thKey] || '').trim();
      if (ar && (!en || !th)) {
        queue.push({ id: `set::${r.arKey}`, text: ar });
      }
    });
    const itemPairs: [keyof PortalContentItem, keyof PortalContentItem, keyof PortalContentItem][] = [
      ['title', 'titleEn', 'titleTh'],
      ['subtitle', 'subtitleEn', 'subtitleTh'],
      ['badgeText', 'badgeTextEn', 'badgeTextTh'],
      ['description', 'descriptionEn', 'descriptionTh'],
      ['linkLabel', 'linkLabelEn', 'linkLabelTh'],
      ['metaPrimary', 'metaPrimaryEn', 'metaPrimaryTh'],
      ['metaSecondary', 'metaSecondaryEn', 'metaSecondaryTh'],
      ['duration', 'durationEn', 'durationTh'],
      ['startDate', 'startDateEn', 'startDateTh'],
      ['instructor', 'instructorEn', 'instructorTh'],
    ];
    portalData.items.forEach((it) => {
      itemPairs.forEach(([arK, enK, thK]) => {
        const ar = String(it[arK] || '').trim();
        const en = String(it[enK] || '').trim();
        const th = String(it[thK] || '').trim();
        if (ar && (!en || !th)) {
          queue.push({ id: `it::${it.id}::${String(arK)}`, text: ar });
        }
      });
      (it.syllabus || []).forEach((line, idx) => {
        if (line?.trim() && (!it.syllabusEn?.[idx]?.trim() || !it.syllabusTh?.[idx]?.trim())) {
          queue.push({ id: `syl::${it.id}::${idx}`, text: line.trim() });
        }
      });
    });

    if (queue.length === 0) {
      setBanner({ success: true, text: 'جميع نصوص البوابة العامة والبرامج مترجمة بالفعل!' });
      return;
    }

    setBatchTranslatingPortal(true);
    try {
      const results: Record<string, { th: string; en: string }> = {};
      for (let i = 0; i < queue.length; i += 20) {
        const partial = await translateBatchWithAI(queue.slice(i, i + 20), geminiApiKey);
        Object.assign(results, partial);
      }

      const nextUiTexts = { ...(portalData.settings.uiTexts || {}) };
      PORTAL_UI_TEXT_METADATA.forEach((m) => {
        const tr = results[`ui::${m.key}`];
        if (tr && nextUiTexts[m.key]) {
          nextUiTexts[m.key] = {
            ...nextUiTexts[m.key],
            en: nextUiTexts[m.key].en?.trim() || tr.en || '',
            th: nextUiTexts[m.key].th?.trim() || tr.th || '',
          };
        }
      });

      const nextSettings: any = { ...portalData.settings, uiTexts: nextUiTexts };
      PORTAL_SETTINGS_TR_ROWS.forEach((r) => {
        const tr = results[`set::${r.arKey}`];
        if (tr) {
          nextSettings[r.enKey] = String(nextSettings[r.enKey] || '').trim() || tr.en || '';
          nextSettings[r.thKey] = String(nextSettings[r.thKey] || '').trim() || tr.th || '';
        }
      });

      const nextItems = portalData.items.map((it) => {
        const patch: any = {};
        itemPairs.forEach(([arK, enK, thK]) => {
          const tr = results[`it::${it.id}::${String(arK)}`];
          if (tr) {
            patch[enK] = String(it[enK] || '').trim() || tr.en || '';
            patch[thK] = String(it[thK] || '').trim() || tr.th || '';
          }
        });
        if (Array.isArray(it.syllabus) && it.syllabus.length > 0) {
          patch.syllabusEn = it.syllabus.map(
            (_, idx) => it.syllabusEn?.[idx]?.trim() || results[`syl::${it.id}::${idx}`]?.en || ''
          );
          patch.syllabusTh = it.syllabus.map(
            (_, idx) => it.syllabusTh?.[idx]?.trim() || results[`syl::${it.id}::${idx}`]?.th || ''
          );
        }
        return { ...it, ...patch };
      });

      onUpdatePortalData({
        ...portalData,
        settings: nextSettings,
        items: nextItems,
      });
      setBanner({
        success: true,
        text: `تمت ترجمة ${Object.keys(results).length} نصاً تلقائياً بالذكاء الاصطناعي. اضغط «حفظ ومزامنة الترجمات في الشيت» للاعتماد.`,
      });
    } finally {
      setBatchTranslatingPortal(false);
    }
  };

  const moveSectionOrder = (idx: number, delta: number) => {
    const list = [...portalData.settings.sections].sort((a, b) => a.sortOrder - b.sortOrder);
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const temp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = temp;
    const renumbered = list.map((s, i) => ({ ...s, sortOrder: i + 1 }));
    updateSettings({ sections: renumbered });
  };

  const sectionItems = useMemo(
    () =>
      portalData.items
        .filter((it) => it.section === activeContentSection)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [portalData.items, activeContentSection]
  );

  const handleSaveEditingItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.title.trim()) return;

    let finalized = { ...editingItem };
    if (finalized.section === 'gallery') {
      const cleanArr = (finalized.galleryImages || [])
        .map((u) => u.trim())
        .filter(Boolean);
      const primary = finalized.mediaUrl?.trim() || cleanArr[0] || '';
      const mergedArr = cleanArr.length > 0 ? cleanArr : primary ? [primary] : [];
      finalized.galleryImages = mergedArr;
      finalized.mediaUrl = mergedArr[0] || primary;
    }

    const exists = portalData.items.some((x) => x.id === finalized.id);
    const nextItems = exists
      ? portalData.items.map((x) => (x.id === finalized.id ? finalized : x))
      : [...portalData.items, finalized];
    const nextData: PortalPublicData = { ...portalData, items: nextItems };
    onUpdatePortalData(nextData);
    setEditingItem(null);
    setGalleryUrlDraft('');
  };

  const handleMoveItem = (itemId: string, delta: number) => {
    const list = [...sectionItems];
    const idx = list.findIndex((i) => i.id === itemId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const temp = list[idx];
    list[idx] = list[target];
    list[target] = temp;
    const reorderedMap = new Map(list.map((it, i) => [it.id, i + 1]));
    onUpdatePortalData({
      ...portalData,
      items: portalData.items.map((it) =>
        reorderedMap.has(it.id) ? { ...it, sortOrder: reorderedMap.get(it.id)! } : it
      ),
    });
  };

  const openQuestionForEdit = (q: RegistrationQuestion) => {
    setOptionsDraft((q.options || []).join('\n'));
    setOptionsEnDraft((q.optionsEn || []).join('\n'));
    setOptionsThDraft((q.optionsTh || []).join('\n'));
    setEditingQuestion({ ...q });
  };

  const handleAutoTranslateEditingQuestion = async () => {
    if (!editingQuestion || translatingQuestion) return;
    const queue: { id: string; text: string }[] = [];
    if (editingQuestion.label?.trim()) {
      queue.push({ id: 'label', text: editingQuestion.label.trim() });
    }
    if (editingQuestion.description?.trim()) {
      queue.push({ id: 'description', text: editingQuestion.description.trim() });
    }
    if (editingQuestion.placeholder?.trim()) {
      queue.push({ id: 'placeholder', text: editingQuestion.placeholder.trim() });
    }
    const optLines =
      editingQuestion.type === 'select'
        ? optionsDraft
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    optLines.forEach((line, idx) => {
      queue.push({ id: `opt_${idx}`, text: line });
    });

    if (queue.length === 0) {
      setBanner({ success: false, text: 'اكتب نص السؤال أو الوصف بالعربية أولاً قبل الترجمة.' });
      return;
    }

    setTranslatingQuestion(true);
    try {
      const results = await translateBatchWithAI(queue, geminiApiKey);
      setEditingQuestion((prev) =>
        prev
          ? {
              ...prev,
              labelEn: results.label?.en || prev.labelEn || '',
              labelTh: results.label?.th || prev.labelTh || '',
              descriptionEn: results.description?.en || prev.descriptionEn || '',
              descriptionTh: results.description?.th || prev.descriptionTh || '',
              placeholderEn: results.placeholder?.en || prev.placeholderEn || '',
              placeholderTh: results.placeholder?.th || prev.placeholderTh || '',
            }
          : prev
      );
      if (optLines.length > 0) {
        const curEn = optionsEnDraft.split('\n');
        const curTh = optionsThDraft.split('\n');
        setOptionsEnDraft(
          optLines.map((_, idx) => results[`opt_${idx}`]?.en || curEn[idx]?.trim() || '').join('\n')
        );
        setOptionsThDraft(
          optLines.map((_, idx) => results[`opt_${idx}`]?.th || curTh[idx]?.trim() || '').join('\n')
        );
      }
      setBanner({
        success: true,
        text: 'تمت ترجمة السؤال والوصف والتلميح والخيارات تلقائياً إلى الإنجليزية والتايلندية. يمكنك مراجعتها ثم الضغط على «اعتماد السؤال».',
      });
    } catch {
      setBanner({ success: false, text: 'تعذر إتمام الترجمة الآلية حالياً. حاول مرة أخرى.' });
    } finally {
      setTranslatingQuestion(false);
    }
  };

  const handleBatchTranslateMissingQuestions = async () => {
    if (batchTranslatingQuestions) return;
    const queue: { id: string; text: string }[] = [];
    questions.forEach((q) => {
      if (q.label?.trim() && (!q.labelEn?.trim() || !q.labelTh?.trim())) {
        queue.push({ id: `q::${q.id}::label`, text: q.label.trim() });
      }
      if (q.description?.trim() && (!q.descriptionEn?.trim() || !q.descriptionTh?.trim())) {
        queue.push({ id: `q::${q.id}::description`, text: q.description.trim() });
      }
      if (q.placeholder?.trim() && (!q.placeholderEn?.trim() || !q.placeholderTh?.trim())) {
        queue.push({ id: `q::${q.id}::placeholder`, text: q.placeholder.trim() });
      }
      if (q.type === 'select' && Array.isArray(q.options)) {
        q.options.forEach((opt, idx) => {
          if (opt?.trim() && (!q.optionsEn?.[idx]?.trim() || !q.optionsTh?.[idx]?.trim())) {
            queue.push({ id: `q::${q.id}::opt::${idx}`, text: opt.trim() });
          }
        });
      }
    });

    if (queue.length === 0) {
      setBanner({ success: true, text: 'جميع الأسئلة وأوصافها مترجمة بالفعل إلى الإنجليزية والتايلندية!' });
      return;
    }

    setBatchTranslatingQuestions(true);
    try {
      const results: Record<string, { th: string; en: string }> = {};
      for (let i = 0; i < queue.length; i += 20) {
        const partial = await translateBatchWithAI(queue.slice(i, i + 20), geminiApiKey);
        Object.assign(results, partial);
      }

      const nextList = questions.map((q) => {
        const lTr = results[`q::${q.id}::label`];
        const dTr = results[`q::${q.id}::description`];
        const pTr = results[`q::${q.id}::placeholder`];
        const nextOptsEn =
          q.type === 'select' && Array.isArray(q.options)
            ? q.options.map((_, idx) => q.optionsEn?.[idx]?.trim() || results[`q::${q.id}::opt::${idx}`]?.en || '')
            : q.optionsEn;
        const nextOptsTh =
          q.type === 'select' && Array.isArray(q.options)
            ? q.options.map((_, idx) => q.optionsTh?.[idx]?.trim() || results[`q::${q.id}::opt::${idx}`]?.th || '')
            : q.optionsTh;
        return {
          ...q,
          labelEn: q.labelEn?.trim() || lTr?.en || undefined,
          labelTh: q.labelTh?.trim() || lTr?.th || undefined,
          descriptionEn: q.descriptionEn?.trim() || dTr?.en || undefined,
          descriptionTh: q.descriptionTh?.trim() || dTr?.th || undefined,
          placeholderEn: q.placeholderEn?.trim() || pTr?.en || undefined,
          placeholderTh: q.placeholderTh?.trim() || pTr?.th || undefined,
          optionsEn: nextOptsEn,
          optionsTh: nextOptsTh,
        };
      });
      onUpdateQuestions(nextList);
      setBanner({
        success: true,
        text: `تمت ترجمة ${Object.keys(results).length} عنصراً من الأسئلة تلقائياً. اضغط «حفظ ومزامنة الأسئلة» لحفظها في الشيت.`,
      });
    } catch {
      setBanner({ success: false, text: 'حدث خطأ أثناء الترجمة الجماعية للأسئلة.' });
    } finally {
      setBatchTranslatingQuestions(false);
    }
  };

  const handleSaveEditingQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingQuestion || !editingQuestion.label.trim()) return;
    const cleanOptions =
      editingQuestion.type === 'select'
        ? optionsDraft
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    const enLines = optionsEnDraft.split('\n').map((s) => s.trim());
    const thLines = optionsThDraft.split('\n').map((s) => s.trim());
    const cleanOptionsEn =
      cleanOptions && enLines.some(Boolean)
        ? cleanOptions.map((_, idx) => enLines[idx] || '')
        : undefined;
    const cleanOptionsTh =
      cleanOptions && thLines.some(Boolean)
        ? cleanOptions.map((_, idx) => thLines[idx] || '')
        : undefined;
    const finalized: RegistrationQuestion = {
      ...editingQuestion,
      options: cleanOptions,
      optionsEn: cleanOptionsEn,
      optionsTh: cleanOptionsTh,
    };
    const exists = questions.some((q) => q.id === finalized.id);
    const nextList = exists
      ? questions.map((q) => (q.id === finalized.id ? finalized : q))
      : [...questions, finalized];
    onUpdateQuestions(nextList);
    setEditingQuestion(null);
  };

  const handleMoveQuestion = (qId: string, delta: number) => {
    const list = [...questions].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const idx = list.findIndex((q) => q.id === qId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const temp = list[idx];
    list[idx] = list[target];
    list[target] = temp;
    onUpdateQuestions(list.map((q, i) => ({ ...q, sortOrder: i + 1 })));
  };

  const handleTransferStudent = async (sub: RegistrationSubmissionRecord) => {
    const chosenProgId =
      transferProgramMap[sub.registrationId] ||
      programs.find((p) => p.id !== portalData.settings.stage1DefaultProgramId)?.id ||
      sub.programId;
    const progObj = programs.find((p) => p.id === chosenProgId);
    const targetProgName = progObj?.name || chosenProgId;
    const progClassrooms = getClassroomsForProg(chosenProgId);
    const defaultCls = progClassrooms.find((c) => c.isDefault) || progClassrooms[0];
    const chosenClsId =
      transferClassroomMap[sub.registrationId] ||
      (sub.programId === chosenProgId ? sub.classroomId : '') ||
      defaultCls?.id ||
      '';
    const clsObj = progClassrooms.find((c) => c.id === chosenClsId);
    const isStage1 = chosenProgId === portalData.settings.stage1DefaultProgramId;

    setTransferringId(sub.registrationId);
    setBanner(null);
    try {
      const res = await transferRegistrationStageInSheets(webhookUrl, {
        registrationId: sub.registrationId,
        studentName: sub.studentName,
        targetProgramId: chosenProgId,
        targetProgramName: targetProgName,
        targetClassroomId: chosenClsId,
        targetClassroomName: clsObj?.name || '',
        stage: isStage1 ? 'stage1_default' : 'stage2_assigned',
        accountStatus: 'مفعّل',
        adminNotes:
          transferNotesMap[sub.registrationId] !== undefined
            ? transferNotesMap[sub.registrationId]
            : sub.adminNotes,
        notifyStudentTelegram: portalData.settings.notifyStudentTelegramOnTransfer,
      });

      setBanner({
        success: res.success,
        text: res.tgNotifiedStudent
          ? `${res.message} (تم إرسال إشعار القبول والترقية للمشترك عبر تيليغرام)`
          : res.message,
      });

      await loadSubmissions();
      if (onRefreshRegistrants) onRefreshRegistrants();
    } finally {
      setTransferringId(null);
    }
  };

  const handleTogglePauseStudent = async (sub: RegistrationSubmissionRecord) => {
    const nextPaused = sub.stage !== 'paused';
    setTransferringId(sub.registrationId);
    try {
      const progObj = programs.find((p) => p.id === sub.programId || p.name === sub.programId);
      const clsList = getClassroomsForProg(progObj?.id || sub.programId);
      const clsObj = clsList.find((c) => c.id === sub.classroomId || c.name === sub.classroomId) || clsList[0];
      const res = await transferRegistrationStageInSheets(webhookUrl, {
        registrationId: sub.registrationId,
        studentName: sub.studentName,
        targetProgramId: progObj?.id || sub.programId,
        targetProgramName: progObj?.name || sub.programId,
        targetClassroomId: clsObj?.id || sub.classroomId,
        targetClassroomName: clsObj?.name || '',
        stage: nextPaused
          ? 'paused'
          : sub.programId === portalData.settings.stage1DefaultProgramId
          ? 'stage1_default'
          : 'stage2_assigned',
        accountStatus: nextPaused ? 'معطّل' : 'مفعّل',
        notifyStudentTelegram: false,
      });
      setBanner({ success: res.success, text: res.message });
      await loadSubmissions();
      if (onRefreshRegistrants) onRefreshRegistrants();
    } finally {
      setTransferringId(null);
    }
  };

  const handleConfirmDeleteSub = async (sub: RegistrationSubmissionRecord) => {
    setBusy(true);
    try {
      const res = await deleteRegistrationSubmissionInSheets(
        webhookUrl,
        sub.registrationId,
        sub.rowIndex
      );
      setBanner({ success: res.success, text: res.message });
      setConfirmDeleteId(null);
      await loadSubmissions();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateProgramReq = async (
    req: ProgramRequestRecord,
    nextStatus: ProgramRequestStatus
  ) => {
    const linkedCard = (portalData.items || []).find(
      (it) => it.section === 'programs' && it.id === req.targetProgramCardId
    );
    const chosenProgId =
      reqTargetMap[req.requestId] ||
      req.targetProgramId ||
      linkedCard?.targetProgramId ||
      programs.find((p) => p.id !== portalData.settings.stage1DefaultProgramId)?.id ||
      programs[0]?.id ||
      '';
    const progObj = programs.find((p) => p.id === chosenProgId);
    const chosenProgName = progObj?.name || req.targetProgramTitle;
    const progClassrooms = getClassroomsForProg(chosenProgId);
    const defaultCls = progClassrooms.find((c) => c.isDefault) || progClassrooms[0];
    const chosenClsId =
      reqClassroomMap[req.requestId] ||
      req.targetClassroomId ||
      linkedCard?.targetClassroomId ||
      defaultCls?.id ||
      '';
    const clsObj = progClassrooms.find((c) => c.id === chosenClsId);

    setProcessingReqId(req.requestId);
    setBanner(null);
    try {
      const res = await updateProgramRequestStatusInSheets(webhookUrl, {
        requestId: req.requestId,
        rowIndex: req.rowIndex,
        registrationId: req.registrationId,
        studentName: req.studentName,
        status: nextStatus,
        targetProgramId: chosenProgId,
        targetProgramName: chosenProgName,
        targetClassroomId: chosenClsId,
        targetClassroomName: clsObj?.name || '',
        adminNotes:
          reqNotesMap[req.requestId] !== undefined ? reqNotesMap[req.requestId] : req.adminNotes,
        notifyStudentTelegram:
          nextStatus === 'approved' && portalData.settings.notifyStudentTelegramOnTransfer !== false,
      });

      setBanner({
        success: res.success,
        text: res.tgNotifiedStudent
          ? `${res.message} (تم إشعار المشترك على تيليغرام ونقله للبرنامج)`
          : res.message,
      });

      await Promise.all([loadProgramRequests(), loadSubmissions(), loadRegistrants()]);
      if (onRefreshRegistrants) onRefreshRegistrants();
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleConfirmDeleteProgramReq = async (req: ProgramRequestRecord) => {
    setBusy(true);
    try {
      const res = await deleteProgramRequestInSheets(webhookUrl, req.requestId, req.rowIndex);
      setBanner({ success: res.success, text: res.message });
      setConfirmDeleteReqId(null);
      await loadProgramRequests();
    } finally {
      setBusy(false);
    }
  };

  const copyTextWithBadge = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const registrationUrl = buildRegistrationShareUrl();
  const accessUrl = buildAccessShareUrl();

  return (
    <div className="space-y-4 font-cairo">
      {/* Section Header & Sub-Tabs (hidden in focused quick-control mode) */}
      {!quickFocusSection && (
      <>
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              إدارة البوابة العامة والتسجيل وبرامج الالتحاق
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              وحدة معزولة بالكامل لإدارة الواجهة العامة، قنوات التواصل، الترجمات وإظهار الأزرار،
              أسئلة التسجيل (<code className="font-mono text-emerald-800">أسئلة_التسجيل</code>)،
              المرحلة 1 و 2 (<code className="font-mono text-emerald-800">طلبات_التسجيل</code>)،
              وطلبات البرامج (<code className="font-mono text-emerald-800">طلبات_البرامج</code>).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyTextWithBadge('header_access', accessUrl)}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === 'header_access' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            <span>
              {copiedKey === 'header_access' ? 'تم نسخ رابط الدخول الموحد!' : 'نسخ رابط الدخول والتسجيل الموحد'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => copyTextWithBadge('header_reg', registrationUrl)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === 'header_reg' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>
              {copiedKey === 'header_reg' ? 'تم نسخ رابط التسجيل!' : 'نسخ رابط التسجيل المباشر'}
            </span>
          </button>

          {onPreviewPublicPortal && (
            <button
              type="button"
              onClick={onPreviewPublicPortal}
              className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة البوابة العامة</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs Navigation (All isolated within PortalAdminManager) */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab('submissions')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'submissions'
              ? 'bg-emerald-800 text-white border-emerald-800'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>طلبات التسجيل والمرحلة 1 ({stageCounts.total})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('programRequests')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'programRequests'
              ? 'bg-emerald-800 text-white border-emerald-800'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          <span>
            طلبات البرامج ({reqCounts.pending > 0 ? `${reqCounts.pending} جديد` : reqCounts.total})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('content')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'content'
              ? 'bg-emerald-800 text-white border-emerald-800'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>محتوى البوابة وقنوات التواصل</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('translations')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'translations'
              ? 'bg-emerald-800 text-white border-emerald-800'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Languages className="w-4 h-4" />
          <span>النصوص والأزرار والترجمة</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('questions')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'questions'
              ? 'bg-emerald-800 text-white border-emerald-800'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          <span>أسئلة استمارة التسجيل ({questions.length})</span>
        </button>

        {false && (
        <button
          type="button"
          onClick={() => setSubTab('store')}
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2 border cursor-pointer transition-colors ${
            subTab === 'store'
              ? 'bg-emerald-900 text-white border-emerald-900'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          <span>المتجر وتسويق البرامج</span>
        </button>
        )}
      </div>
      </>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
            banner.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 1: SUBMISSIONS & TWO-STAGE PROMOTION + ONBOARDING SETTINGS
         ================================================================ */}
      {subTab === 'submissions' && (
        <div className="space-y-5">
          {quickFocusSection !== 'submissions' && (
          <>
          {/* Standalone Unified Access & Direct Registration Link Bar + Language Links + OG Preview Images */}
          <div className="bg-emerald-50/70 rounded-2xl p-3.5 sm:p-4 border border-emerald-200 space-y-3">
            {/* 1. Unified Access Link */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs text-emerald-950 font-bold min-w-0">
                  <Share2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="shrink-0">رابط الدخول والتسجيل الموحد (خيار جديد + دخول المشتركين):</span>
                  <code
                    dir="ltr"
                    className="px-2 py-1 rounded-lg bg-white border border-emerald-200 font-mono text-[11px] truncate max-w-[260px] sm:max-w-md"
                  >
                    {accessUrl}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyTextWithBadge('sub_access_bar', accessUrl)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  {copiedKey === 'sub_access_bar' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'sub_access_bar' ? 'تم النسخ!' : 'نسخ التلقائي (حسب الجهاز)'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pr-6">
                <span className="text-[11px] font-bold text-emerald-900/80">نسخ بلغة محددة:</span>
                {(
                  [
                    { lang: 'ar' as SupportedLang, label: '🇸🇦 عربي' },
                    { lang: 'th' as SupportedLang, label: '🇹🇭 تايلاندي' },
                    { lang: 'en' as SupportedLang, label: '🇬🇧 إنجليزي' },
                  ] as const
                ).map((item) => {
                  const key = `sub_access_${item.lang}`;
                  const urlWithLang = buildAccessShareUrl(item.lang);
                  return (
                    <button
                      key={item.lang}
                      type="button"
                      onClick={() => copyTextWithBadge(key, urlWithLang)}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === key ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3 text-emerald-700" />}
                      <span>{copiedKey === key ? 'تم النسخ!' : item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Direct Registration Link */}
            <div className="space-y-2 pt-2.5 border-t border-emerald-200/70">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs text-emerald-900 font-bold min-w-0">
                  <Link2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="shrink-0">رابط استمارة التسجيل المباشر فقط:</span>
                  <code
                    dir="ltr"
                    className="px-2 py-1 rounded-lg bg-white border border-emerald-200 font-mono text-[11px] truncate max-w-[260px] sm:max-w-md"
                  >
                    {registrationUrl}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyTextWithBadge('sub_reg_bar', registrationUrl)}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  {copiedKey === 'sub_reg_bar' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'sub_reg_bar' ? 'تم النسخ!' : 'نسخ التلقائي (حسب الجهاز)'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pr-6">
                <span className="text-[11px] font-bold text-emerald-900/80">نسخ بلغة محددة:</span>
                {(
                  [
                    { lang: 'ar' as SupportedLang, label: '🇸🇦 عربي' },
                    { lang: 'th' as SupportedLang, label: '🇹🇭 تايلاندي' },
                    { lang: 'en' as SupportedLang, label: '🇬🇧 إنجليزي' },
                  ] as const
                ).map((item) => {
                  const key = `sub_reg_${item.lang}`;
                  const urlWithLang = buildRegistrationShareUrl(item.lang);
                  return (
                    <button
                      key={item.lang}
                      type="button"
                      onClick={() => copyTextWithBadge(key, urlWithLang)}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === key ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3 text-emerald-700" />}
                      <span>{copiedKey === key ? 'تم النسخ!' : item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. OpenGraph Social Preview Images (Static or Animated GIF) */}
            <div className="pt-3 border-t border-emerald-200/70 space-y-2.5">
              {isDevPreviewOrigin() && (
                <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-[11px] font-bold text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    تنبيه: أنت تستخدم رابط معاينة التطوير الخاص الآن. لإظهار الصور في محادثات LINE وتيليغرام وواتساب، انسخ الروابط من الدومين العام المنشور للمنصة.
                  </span>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-950">
                  <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>صور معاينة الروابط في تطبيقات التواصل (تُحوَّل تلقائياً لرابط .jpg خفيف أقل من 4MB لظهورها في LINE / Telegram / WhatsApp)</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleSavePortal()}
                  disabled={busy}
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>{busy ? 'جاري الحفظ...' : 'حفظ صور المعاينة في الشيت'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(
                  [
                    {
                      field: 'accessShareImageUrl' as const,
                      title: 'صورة معاينة الرابط الموحد (?share=access)',
                      val: portalData.settings.accessShareImageUrl || '',
                    },
                    {
                      field: 'registerShareImageUrl' as const,
                      title: 'صورة معاينة استمارة التسجيل (?share=register)',
                      val: portalData.settings.registerShareImageUrl || '',
                    },
                  ] as const
                ).map((cfg) => {
                  const resolvedThumb = cfg.val ? getDirectImageUrl(cfg.val) : '';
                  const isUploadingThis = uploadingShareImgField === cfg.field;
                  return (
                    <div
                      key={cfg.field}
                      className="bg-white rounded-xl p-3 border border-emerald-200/80 space-y-2"
                    >
                      <div className="text-[11px] font-extrabold text-slate-800">{cfg.title}</div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={cfg.val}
                          onChange={(e) => updateSettings({ [cfg.field]: e.target.value })}
                          placeholder="https://... (.jpg / .png / .gif)"
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] font-mono"
                        />
                        <label className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0">
                          {isUploadingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>{isUploadingThis ? 'رفع...' : 'رفع / GIF'}</span>
                          <input
                            type="file"
                            accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                            disabled={Boolean(uploadingShareImgField)}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) void handleUploadSharePreviewImage(cfg.field, f);
                            }}
                          />
                        </label>
                      </div>
                      {resolvedThumb ? (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <img
                            src={resolvedThumb}
                            alt={cfg.title}
                            referrerPolicy="no-referrer"
                            className="h-12 w-20 rounded-lg object-cover border border-slate-200 bg-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => updateSettings({ [cfg.field]: '' })}
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>مسح</span>
                          </button>
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-500">
                          في حال تركه فارغاً، ستُستخدم صورة الواجهة الرئيسية تلقائياً عند المشاركة.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Two-Stage Onboarding & Telegram & Welcome Email Settings Card */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  إعدادات المرحلة الأولى والربط مع تيليغرام والبريد الإلكتروني
                </h3>
                <p className="text-xs text-slate-500">
                  يحدد البرنامج الافتراضي للدخول الفوري، وإرسال رسالة البريد بالرقم التسجيلي للمشترك.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSavePortal()}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'جاري الحفظ...' : 'حفظ الإعدادات في الشيت'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  البرنامج الافتراضي (المرحلة 1 فور التسجيل):
                </label>
                <select
                  value={portalData.settings.stage1DefaultProgramId}
                  onChange={(e) => updateSettings({ stage1DefaultProgramId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  {programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  اسم مستخدم بوت تيليغرام (لرابط الدخول المباشر بعد التسجيل):
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={portalData.settings.telegramBotUsername}
                  onChange={(e) =>
                    updateSettings({ telegramBotUsername: e.target.value.replace(/^@/, '') })
                  }
                  placeholder="my_academy_bot"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  بريد الإدارة لاستلام نسخة من طلبات التسجيل (اختياري):
                </label>
                <input
                  type="email"
                  dir="ltr"
                  value={portalData.settings.adminNotificationEmail || ''}
                  onChange={(e) => updateSettings({ adminNotificationEmail: e.target.value })}
                  placeholder="admin@example.com"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  عنوان شريط الترحيب لمشترك المرحلة الأولى:
                </label>
                <input
                  type="text"
                  value={portalData.settings.stage1BannerTitle}
                  onChange={(e) => updateSettings({ stage1BannerTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">
                  نص الإرشادات التمهيدية لمشترك المرحلة الأولى:
                </label>
                <input
                  type="text"
                  value={portalData.settings.stage1BannerBody}
                  onChange={(e) => updateSettings({ stage1BannerBody: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs font-bold text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={portalData.settings.sendStudentWelcomeEmail !== false}
                  onChange={(e) => updateSettings({ sendStudentWelcomeEmail: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>إرسال بريد ترحيبي للمشترك يحتوي رقم الـ ID ورابط تيليغرام فور التسجيل</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={portalData.settings.notifyAdminTelegramOnRegister !== false}
                  onChange={(e) =>
                    updateSettings({ notifyAdminTelegramOnRegister: e.target.checked })
                  }
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>إرسال إشعار فوري للإدارة عبر تيليغرام عند تسجيل متقدم جديد</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={portalData.settings.notifyStudentTelegramOnTransfer !== false}
                  onChange={(e) =>
                    updateSettings({ notifyStudentTelegramOnTransfer: e.target.checked })
                  }
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>إشعار المشترك عبر تيليغرام عند تحويله إلى برنامج المرحلة الثانية</span>
              </label>
            </div>

            {/* Registration ID Mode + Email Diagnostics Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
              {/* Random 7-digit ID config */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                  <Hash className="w-4 h-4 text-emerald-700" />
                  <span>نظام توليد رقم التسجيل (ID المشترك)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600">نمط الأرقام:</label>
                    <select
                      value={portalData.settings.registrationIdMode || 'random'}
                      onChange={(e) =>
                        updateSettings({
                          registrationIdMode: e.target.value as 'random' | 'sequential',
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                    >
                      <option value="random">عشوائي غير متسلسل (موصى به)</option>
                      <option value="sequential">تسلسلي تصاعدي (1001, 1002...)</option>
                    </select>
                  </div>
                  {(portalData.settings.registrationIdMode || 'random') === 'random' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600">عدد الخانات:</label>
                      <select
                        value={portalData.settings.registrationIdLength || 7}
                        onChange={(e) =>
                          updateSettings({
                            registrationIdLength: Number(e.target.value) || 7,
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                      >
                        <option value={7}>7 أرقام عشوائية (مثال: 4829174)</option>
                        <option value={6}>6 أرقام عشوائية (مثال: 592814)</option>
                        <option value={5}>5 أرقام عشوائية (مثال: 73915)</option>
                      </select>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  يتم التحقق تلقائياً من عدم تكرار الرقم العشوائي في ورقتي <code className="font-mono">ID registrants</code> و<code className="font-mono">طلبات_التسجيل</code>.
                </p>
              </div>

              {/* Email Diagnostics & Permissions Helper */}
              <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-sky-950">
                    <Mail className="w-4 h-4 text-sky-700" />
                    <span>تشخيص واختبار إرسال البريد الإلكتروني</span>
                  </div>
                  {emailDiagResult?.remainingQuota !== undefined && (
                    <span className="text-[10px] font-extrabold text-sky-800 bg-white px-2 py-0.5 rounded-lg border border-sky-200 tabular-nums">
                      الرصيد اليومي: {emailDiagResult.remainingQuota}
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    dir="ltr"
                    value={testEmailTarget}
                    onChange={(e) => setTestEmailTarget(e.target.value)}
                    placeholder="أدخل بريداً لاختبار وصول الرسالة..."
                    className="flex-1 px-3 py-2 rounded-xl border border-sky-200 bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleRunEmailTest}
                    disabled={testingEmail}
                    className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {testingEmail ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>إرسال بريد اختباري</span>
                  </button>
                </div>

                {emailDiagResult && (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] font-bold leading-relaxed ${
                      emailDiagResult.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                        : 'bg-rose-50 border-rose-200 text-rose-900'
                    }`}
                  >
                    {emailDiagResult.message}
                  </div>
                )}

                <p className="text-[11px] text-sky-900/80 leading-relaxed">
                  لتفعيل البريد في حساب Google أول مرة: افتح <strong>Extensions → Apps Script</strong> وشغّل دالة{' '}
                  <code className="font-mono bg-white px-1 rounded">authorizeAndTestEmailGS</code> ثم انشر{' '}
                  <strong>Deploy → Manage Deployments → New Version</strong>.
                </p>
              </div>
            </div>
          </div>
          </>
          )}

          {/* Submissions List */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: `الكل (${stageCounts.total})` },
                    { key: 'stage1_default', label: `المرحلة 1 · القسم الافتراضي (${stageCounts.s1})` },
                    { key: 'stage2_assigned', label: `المرحلة 2 · تم التحويل (${stageCounts.s2})` },
                    { key: 'paused', label: `معلّق / موقوف (${stageCounts.paused})` },
                    { key: 'similar', label: `بيانات متشابهة (${stageCounts.similar})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setStageFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                      stageFilter === tab.key
                        ? tab.key === 'similar'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-slate-900 text-white border-slate-900'
                        : tab.key === 'similar' && stageCounts.similar > 0
                        ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-60">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="ابحث بالاسم أو رقم ID أو الهاتف..."
                    className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                <button
                  type="button"
                  onClick={loadSubmissions}
                  disabled={loadingSubmissions}
                  className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSubmissions ? 'animate-spin' : ''}`} />
                  <span>تحديث</span>
                </button>
              </div>
            </div>

            {filteredSubmissions.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="text-sm font-bold text-slate-700">
                  لا توجد طلبات تسجيل مطابقة للعرض حالياً
                </div>
                <p className="text-xs text-slate-500">
                  بمجرد تعبئة استمارة التسجيل من البوابة العامة ستظهر السجلات هنا جاهزة للمراجعة
                  والتحويل.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubmissions.map((sub) => {
                  const currentProgObj = programs.find((p) => p.id === sub.programId);
                  const selectedTarget =
                    transferProgramMap[sub.registrationId] ||
                    programs.find((p) => p.id !== portalData.settings.stage1DefaultProgramId)?.id ||
                    sub.programId;
                  const subSimMatches = getMatchesForSubmission(sub);

                  return (
                    <div
                      key={`${sub.registrationId}-${sub.rowIndex || sub.submittedAt}`}
                      className={`p-4 sm:p-5 rounded-2xl border space-y-3.5 ${
                        subSimMatches.length > 0
                          ? 'border-amber-300 bg-amber-50/25'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold tabular-nums">
                            ID: {sub.registrationId}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {sub.studentName}
                          </span>
                          <span className="text-xs text-slate-500 font-medium">
                            {sub.submittedAt}
                          </span>
                          {subSimMatches.length > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 text-[11px] font-extrabold">
                              ⚠️ تشابه بيانات ({subSimMatches.length})
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                          <span
                            className={`px-2.5 py-1 rounded-lg border ${
                              sub.stage === 'stage2_assigned'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                : sub.stage === 'paused'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-900 border-amber-200'
                            }`}
                          >
                            {sub.status ||
                              (sub.stage === 'stage2_assigned'
                                ? `المرحلة 2 · ${currentProgObj?.name || sub.programId}`
                                : 'المرحلة 1 · القسم الافتراضي')}
                          </span>
                        </div>
                      </div>

                      {subSimMatches.length > 0 && (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="space-y-1 text-xs text-amber-950">
                            <div className="font-extrabold">
                              تنبيه تشابه بيانات مع مشترك/طلب آخر:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {subSimMatches.map((m, mi) => (
                                <span
                                  key={`${m.targetId}_${mi}`}
                                  className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-[11px] font-bold"
                                >
                                  {m.targetName} (ID: {m.targetId}) — {m.reasonLabels.join('، ')}
                                </span>
                              ))}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDismissSubmissionSimilarity(subSimMatches)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-center"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تم الاطلاع (تجاهل التنبيه)</span>
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                        <div className="lg:col-span-5 space-y-1.5 text-slate-700">
                          {sub.phone && (
                            <div>
                              <span className="font-bold text-slate-500">الهاتف: </span>
                              <span dir="ltr" className="font-mono font-bold">
                                {sub.phone}
                              </span>
                            </div>
                          )}
                          {sub.email && (
                            <div>
                              <span className="font-bold text-slate-500">البريد: </span>
                              <span>{sub.email}</span>
                            </div>
                          )}
                          {sub.telegramUsername && (
                            <div className="flex items-center gap-1.5">
                              <Bot className="w-3.5 h-3.5 text-sky-600" />
                              <span className="font-bold text-sky-800 dir-ltr">
                                {sub.telegramUsername}
                              </span>
                            </div>
                          )}
                          {sub.deviceId && (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <Smartphone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              <span className="font-bold text-slate-500">الجهاز:</span>
                              <span dir="ltr" className="font-mono text-slate-800 truncate max-w-[160px]" title={sub.deviceId}>
                                {sub.deviceId}
                              </span>
                              {blockedDevicesSet.has(sub.deviceId.trim().toLowerCase()) && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-extrabold">
                                  محظور
                                </span>
                              )}
                            </div>
                          )}
                          {sub.location && (
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="font-bold text-slate-500">الموقع:</span>
                              <span className="text-slate-800 font-semibold">{sub.location}</span>
                            </div>
                          )}

                          {sub.attachments && sub.attachments.length > 0 && (
                            <div className="pt-1 flex flex-wrap gap-2">
                              {sub.attachments.map((att, aIdx) => (
                                <a
                                  key={aIdx}
                                  href={sanitizeExternalUrl(att.url)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 text-emerald-800 font-bold inline-flex items-center gap-1.5"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span className="truncate max-w-[140px]">
                                    {att.questionLabel || 'مرفق Drive'}
                                  </span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/80 p-3 space-y-1">
                          {Object.entries(sub.answers || {}).map(([qLabel, ansVal]) => (
                            <div key={qLabel} className="text-xs leading-relaxed">
                              <span className="font-bold text-slate-500">{qLabel}: </span>
                              <span className="font-semibold text-slate-900 break-words">
                                {String(ansVal).startsWith('http') ? (
                                  <a
                                    href={sanitizeExternalUrl(String(ansVal))}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-indigo-700 hover:underline"
                                  >
                                    فتح الرابط المرفق
                                  </a>
                                ) : (
                                  ansVal
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          <select
                            value={selectedTarget}
                            onChange={(e) => {
                              setTransferProgramMap((p) => ({
                                ...p,
                                [sub.registrationId]: e.target.value,
                              }));
                              setTransferClassroomMap((p) => {
                                const copy = { ...p };
                                delete copy[sub.registrationId];
                                return copy;
                              });
                            }}
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold min-w-[190px]"
                          >
                            {programs.map((prog) => (
                              <option key={prog.id} value={prog.id}>
                                {prog.name}
                                {prog.id === portalData.settings.stage1DefaultProgramId
                                  ? ' (الافتراضي)'
                                  : ''}
                              </option>
                            ))}
                          </select>

                          {getClassroomsForProg(selectedTarget).length > 1 && (
                            <select
                              value={
                                transferClassroomMap[sub.registrationId] ||
                                (sub.programId === selectedTarget ? sub.classroomId : '') ||
                                getClassroomsForProg(selectedTarget).find((c) => c.isDefault)?.id ||
                                getClassroomsForProg(selectedTarget)[0]?.id ||
                                ''
                              }
                              onChange={(e) =>
                                setTransferClassroomMap((p) => ({
                                  ...p,
                                  [sub.registrationId]: e.target.value,
                                }))
                              }
                              className="px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/70 text-xs font-bold text-indigo-950 min-w-[150px]"
                            >
                              {getClassroomsForProg(selectedTarget).map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                  {cls.name}
                                </option>
                              ))}
                            </select>
                          )}

                          <input
                            type="text"
                            value={
                              transferNotesMap[sub.registrationId] !== undefined
                                ? transferNotesMap[sub.registrationId]
                                : sub.adminNotes || ''
                            }
                            onChange={(e) =>
                              setTransferNotesMap((p) => ({
                                ...p,
                                [sub.registrationId]: e.target.value,
                              }))
                            }
                            placeholder="ملاحظة إدارية (اختياري)..."
                            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs flex-1 min-w-[160px]"
                          />

                          <button
                            type="button"
                            onClick={() => handleTransferStudent(sub)}
                            disabled={transferringId === sub.registrationId}
                            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            <span>
                              {transferringId === sub.registrationId
                                ? 'جاري التحويل...'
                                : 'تحويل وترقية إلى البرنامج'}
                            </span>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {sub.deviceId && (
                            <button
                              type="button"
                              onClick={() => void handleToggleBlockSubDevice(sub.deviceId, sub.studentName)}
                              className={`px-2.5 py-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                blockedDevicesSet.has(sub.deviceId.trim().toLowerCase())
                                  ? 'bg-rose-600 text-white border-rose-600 hover:bg-rose-700'
                                  : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                              }`}
                              title="منع التسجيل من هذا الجهاز مستقبلاً بصمت"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>
                                {blockedDevicesSet.has(sub.deviceId.trim().toLowerCase())
                                  ? 'إلغاء منع الجهاز'
                                  : 'منع هذا الجهاز'}
                              </span>
                            </button>
                          )}

                          {(sub.phone || sub.email || sub.telegramUsername) && (
                            <button
                              type="button"
                              onClick={() => void handleToggleBlockSubContacts(sub)}
                              className={`px-2.5 py-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                isSubContactsBlocked(sub)
                                  ? 'bg-rose-700 text-white border-rose-700 hover:bg-rose-800'
                                  : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                              }`}
                              title="منع التسجيل بهذا الهاتف أو البريد أو معرف التواصل بصمت"
                            >
                              <ShieldOff className="w-3.5 h-3.5" />
                              <span>
                                {isSubContactsBlocked(sub) ? 'إلغاء منع البيانات' : 'منع هذه البيانات'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleTogglePauseStudent(sub)}
                            disabled={transferringId === sub.registrationId}
                            className="px-3 py-2 rounded-xl bg-white hover:bg-amber-50 text-amber-900 border border-slate-300 text-xs font-bold cursor-pointer"
                          >
                            {sub.stage === 'paused' ? 'إعادة التفعيل' : 'تعليق مؤقت'}
                          </button>

                          {confirmDeleteId === sub.registrationId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteSub(sub)}
                                className="px-2.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sub.registrationId)}
                              className="p-2 rounded-xl text-rose-700 hover:bg-rose-50 border border-slate-200 cursor-pointer"
                              title="حذف الطلب"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 2: PROGRAM ENROLLMENT REQUESTS (ورقة: "طلبات_البرامج")
         ================================================================ */}
      {subTab === 'programRequests' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                طلبات التحاق المشتركين بالبرامج (ورقة طلبات_البرامج)
              </h3>
              <p className="text-xs text-slate-500">
                الطلبات الواردة من بطاقات البرامج أو الروابط المستقلة بعد تحقق النظام من اسم ورقم ID
                المشترك.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void loadProgramRequests(true);
                void loadRegistrants();
              }}
              disabled={loadingProgramRequests}
              className="px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingProgramRequests ? 'animate-spin' : ''}`} />
              <span>{loadingProgramRequests ? 'جاري التحديث...' : 'تحديث من الشيت'}</span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { key: 'all', label: `الكل (${reqCounts.total})` },
                  { key: 'pending', label: `قيد المراجعة (${reqCounts.pending})` },
                  { key: 'approved', label: `تم الاعتماد والنقل (${reqCounts.approved})` },
                  { key: 'rejected', label: `مؤجل / مرفوض (${reqCounts.rejected})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setReqFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    reqFilter === tab.key
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reqSearch}
                onChange={(e) => setReqSearch(e.target.value)}
                placeholder="بحث باسم المشترك أو ID أو البرنامج..."
                className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          {filteredProgramRequests.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-50 border border-slate-200 text-center space-y-2">
              <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-bold text-slate-700">
                لا توجد طلبات برامج في هذه القائمة حالياً
              </div>
              <p className="text-xs text-slate-500">
                عندما يضغط مشترك مسجل على «طلب الالتحاق بالبرنامج» أو يزور رابط البرنامج المستقل
                ويؤكد بياناته، سيصل طلبه هنا للمراجعة والاعتماد.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProgramRequests.map((req) => {
                const selectedProgId =
                  reqTargetMap[req.requestId] ||
                  req.targetProgramId ||
                  programs.find((p) => p.id !== portalData.settings.stage1DefaultProgramId)?.id ||
                  programs[0]?.id ||
                  '';

                return (
                  <div
                    key={req.requestId}
                    className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-mono text-xs font-extrabold tabular-nums">
                          ID: {req.registrationId}
                        </span>
                        <span className="text-sm font-extrabold text-slate-900">
                          {req.studentName}
                        </span>
                        <span className="text-xs font-mono text-slate-500">{req.requestId}</span>
                        <span className="text-xs text-slate-500">{req.requestedAt}</span>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold ${
                          req.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                            : req.status === 'rejected'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                        }`}
                      >
                        {req.statusLabel ||
                          (req.status === 'approved'
                            ? 'تم الاعتماد والنقل'
                            : req.status === 'rejected'
                            ? 'مؤجل / مرفوض'
                            : 'قيد المراجعة')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                        <div className="text-slate-500 font-bold">البرنامج المطلوب الالتحاق به:</div>
                        <div className="font-extrabold text-emerald-900 text-sm">
                          {req.targetProgramTitle}
                        </div>
                        {req.currentProgramId && (
                          <div className="text-[11px] text-slate-500">
                            القسم السابق وقت الطلب: <span className="font-bold">{req.currentProgramId}</span>
                          </div>
                        )}
                        {(() => {
                          const regNorm = normalizeDigits(req.registrationId);
                          if (!regNorm || regNorm === 'NEW') {
                            return (
                              <div className="text-[11px] text-amber-700 font-bold">
                                متقدم جديد (لم يُصدر له رقم ID بعد في ID registrants)
                              </div>
                            );
                          }
                          const liveReg = registrants.find((r) => normalizeDigits(r.id) === regNorm);
                          if (!liveReg) {
                            return registrants.length > 0 ? (
                              <div className="text-[11px] text-rose-700 font-bold">
                                غير موجود حالياً في قائمة ID registrants
                              </div>
                            ) : null;
                          }
                          const liveProg = programs.find(
                            (p) =>
                              p.id === liveReg.programId ||
                              p.name.trim().toLowerCase() === String(liveReg.programId || '').trim().toLowerCase()
                          );
                          const liveCls = courseClassrooms.find(
                            (c) =>
                              c.id === liveReg.classroomId ||
                              c.name.trim().toLowerCase() === String(liveReg.classroomId || '').trim().toLowerCase()
                          );
                          const progLabel = liveProg?.name || liveReg.programId || 'البرنامج الافتراضي';
                          const clsLabel = liveCls?.name || liveReg.classroomId || 'الفصل الأساسي';
                          return (
                            <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span>
                                مسجّل حالياً في ID registrants: {progLabel} · {clsLabel}
                              </span>
                            </div>
                          );
                        })()}
                        {(req.source === 'store' || req.paymentMethod || req.phone) && (
                          <div className="text-[11px] text-amber-800 font-bold flex flex-wrap gap-2 pt-1">
                            {req.source === 'store' && <span>وارد من المتجر</span>}
                            {req.phone && <span dir="ltr" className="font-mono">جوال: {req.phone}</span>}
                            {req.pricePaid !== undefined && (
                              <span>
                                الرسوم: {req.pricePaid > 0 ? `${req.pricePaid} ${resolvedStoreData.settings.currency}` : 'مجاني'}
                              </span>
                            )}
                            {req.bankReference && <span>مرجع الحوالة: {req.bankReference}</span>}
                          </div>
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1">
                        <div className="text-slate-500 font-bold">ملاحظة المشترك:</div>
                        <div className="text-slate-800 font-medium">
                          {req.studentNote ? req.studentNote : '— لم يضف المشترك ملاحظة —'}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200/70 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2 flex-1">
                        <select
                          value={selectedProgId}
                          onChange={(e) => {
                            setReqTargetMap((p) => ({ ...p, [req.requestId]: e.target.value }));
                            setReqClassroomMap((p) => {
                              const copy = { ...p };
                              delete copy[req.requestId];
                              return copy;
                            });
                          }}
                          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold min-w-[190px]"
                        >
                          {programs.map((prog) => (
                            <option key={prog.id} value={prog.id}>
                              {prog.name}
                            </option>
                          ))}
                        </select>

                        {getClassroomsForProg(selectedProgId).length > 1 && (
                          <select
                            value={
                              reqClassroomMap[req.requestId] ||
                              req.targetClassroomId ||
                              getClassroomsForProg(selectedProgId).find((c) => c.isDefault)?.id ||
                              getClassroomsForProg(selectedProgId)[0]?.id ||
                              ''
                            }
                            onChange={(e) =>
                              setReqClassroomMap((p) => ({ ...p, [req.requestId]: e.target.value }))
                            }
                            className="px-3 py-2 rounded-xl border border-indigo-300 bg-indigo-50/70 text-xs font-bold text-indigo-950 min-w-[150px]"
                          >
                            {getClassroomsForProg(selectedProgId).map((cls) => (
                              <option key={cls.id} value={cls.id}>
                                {cls.name}
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          type="text"
                          value={
                            reqNotesMap[req.requestId] !== undefined
                              ? reqNotesMap[req.requestId]
                              : req.adminNotes || ''
                          }
                          onChange={(e) =>
                            setReqNotesMap((p) => ({ ...p, [req.requestId]: e.target.value }))
                          }
                          placeholder="ملاحظة إدارية..."
                          className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs flex-1 min-w-[150px]"
                        />

                        <button
                          type="button"
                          onClick={() => handleUpdateProgramReq(req, 'approved')}
                          disabled={processingReqId === req.requestId}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                          <span>
                            {processingReqId === req.requestId
                              ? 'جاري الاعتماد...'
                              : 'اعتماد ونقل المشترك للبرنامج'}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateProgramReq(req, 'rejected')}
                          disabled={processingReqId === req.requestId}
                          className="px-3 py-2 rounded-xl bg-white hover:bg-amber-50 text-amber-900 border border-slate-300 text-xs font-bold cursor-pointer"
                        >
                          تأجيل / رفض
                        </button>

                        {confirmDeleteReqId === req.requestId ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteProgramReq(req)}
                              className="px-2.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReqId(null)}
                              className="px-2.5 py-2 rounded-xl bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteReqId(req.requestId)}
                            className="p-2 rounded-xl text-rose-700 hover:bg-rose-50 border border-slate-200 cursor-pointer"
                            title="حذف الطلب"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================
          SUB-TAB 3: PUBLIC PORTAL CMS & SOCIAL CHANNELS
         ================================================================ */}
      {subTab === 'content' && (
        <div className="space-y-5">
          {/* Cloud Actions Bar */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-bold text-slate-600">
              عدّل بيانات البوابة التعريفية وأقسامها وقنوات التواصل، ثم اضغط حفظ للمزامنة مع ورقة{' '}
              <code className="font-mono text-emerald-800">محتوى_البوابة_العامة</code>.
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePullPortal}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>سحب من الشيت</span>
              </button>
              <button
                type="button"
                onClick={() => handleSavePortal()}
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ ومزامنة البوابة العامة</span>
              </button>
            </div>
          </div>

          {/* Identity, Hero, Hero Overlay & Contact Details */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
              الهوية، القسم الترحيبي، نص صورة الواجهة، ومعلومات التواصل
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">اسم المؤسسة / الأكاديمية:</label>
                <input
                  type="text"
                  value={portalData.settings.academyName}
                  onChange={(e) => updateSettings({ academyName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">شعار المؤسسة (رابط الصورة اختياري):</label>
                <input
                  type="text"
                  dir="ltr"
                  value={portalData.settings.logoUrl || ''}
                  onChange={(e) => updateSettings({ logoUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">العنوان الرئيسي في الواجهة (Hero Title):</label>
                <input
                  type="text"
                  value={portalData.settings.heroTitle}
                  onChange={(e) => updateSettings({ heroTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">صورة الواجهة الرئيسية (رابط الصورة):</label>
                <input
                  type="text"
                  dir="ltr"
                  value={portalData.settings.heroMediaUrl || ''}
                  onChange={(e) => updateSettings({ heroMediaUrl: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              {/* Hero Image Overlay Tagline Control */}
              <div className="md:col-span-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-800">
                    النص الظاهر داخل صورة الواجهة الرئيسية (Tagline Overlay):
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={portalData.settings.showHeroOverlay !== false}
                      onChange={(e) => updateSettings({ showHeroOverlay: e.target.checked })}
                    />
                    <span>إظهار الشريط النصي فوق صورة الواجهة</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={portalData.settings.academyTagline}
                  onChange={(e) => updateSettings({ academyTagline: e.target.value })}
                  placeholder="منهجية تدريبية متدرجة..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-bold text-slate-700">النص الترحيبي للواجهة (Hero Subtitle):</label>
                <textarea
                  rows={2}
                  value={portalData.settings.heroSubtitle}
                  onChange={(e) => updateSettings({ heroSubtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                <div className="md:col-span-4 flex items-center gap-2">
                  <input
                    id="ann-enabled"
                    type="checkbox"
                    checked={portalData.settings.announcementEnabled}
                    onChange={(e) => updateSettings({ announcementEnabled: e.target.checked })}
                  />
                  <label htmlFor="ann-enabled" className="text-xs font-bold text-slate-800 cursor-pointer">
                    تفعيل شريط التنبيه العلوي:
                  </label>
                </div>
                <div className="md:col-span-4">
                  <input
                    type="text"
                    value={portalData.settings.announcementText}
                    onChange={(e) => updateSettings({ announcementText: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div className="md:col-span-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-extrabold text-slate-800 mb-2">
                  بيانات التواصل الأساسية (أي حقل تتركه فارغاً يتم إخفاء بطاقته تلقائياً من الصفحة العامة)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">الهاتف:</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={portalData.settings.contactPhone}
                      onChange={(e) => updateSettings({ contactPhone: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">البريد الإلكتروني:</label>
                    <input
                      type="email"
                      dir="ltr"
                      value={portalData.settings.contactEmail}
                      onChange={(e) => updateSettings({ contactEmail: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">العنوان / المقر (اتركه فارغاً للأونلاين):</label>
                    <input
                      type="text"
                      value={portalData.settings.contactAddress}
                      onChange={(e) => updateSettings({ contactAddress: e.target.value })}
                      placeholder="فارغ = مخفي في الصفحة"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">أوقات الدوام:</label>
                    <input
                      type="text"
                      value={portalData.settings.contactHours}
                      onChange={(e) => updateSettings({ contactHours: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Dynamic Social Channels Manager */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-start gap-2.5">
                <Share2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    قنوات التواصل الاجتماعي (فيسبوك / إنستغرام / يوتيوب / لاين / وغيرها)
                  </h3>
                  <p className="text-xs text-slate-500">
                    تظهر القنوات التي تحتوي على رابط ومفعّلة في قسم «تواصل معنا» وفي الشريط السفلي
                    للصفحة.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { appName: 'Facebook', iconKey: 'facebook' },
                    { appName: 'Instagram', iconKey: 'instagram' },
                    { appName: 'YouTube', iconKey: 'youtube' },
                    { appName: 'LINE', iconKey: 'line' },
                    { appName: 'WhatsApp', iconKey: 'whatsapp' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.iconKey}
                    type="button"
                    onClick={() => addSocialChannel(preset)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-emerald-700" />
                    <span>{preset.appName}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => addSocialChannel()}
                  className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>قناة مخصصة</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {[...(portalData.settings.socialChannels || [])]
                .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                .map((ch, idx, arr) => (
                  <div
                    key={ch.id}
                    className="p-3 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
                      <div className="lg:col-span-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateSocialChannel(ch.id, { enabled: !ch.enabled })}
                          className={`p-1.5 rounded-lg cursor-pointer shrink-0 ${
                            ch.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-500'
                          }`}
                          title={ch.enabled ? 'إخفاء القناة' : 'إظهار القناة'}
                        >
                          {ch.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>

                        <input
                          type="text"
                          value={ch.appName}
                          onChange={(e) => updateSocialChannel(ch.id, { appName: e.target.value })}
                          placeholder="اسم التطبيق"
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                        />
                      </div>

                      <div className="lg:col-span-3">
                        <select
                          value={ch.iconKey}
                          onChange={(e) =>
                            updateSocialChannel(ch.id, {
                              iconKey: e.target.value as PortalSocialIconKey,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                        >
                          {Object.entries(SOCIAL_ICON_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="lg:col-span-4 space-y-1.5">
                        <input
                          type="url"
                          dir="ltr"
                          value={ch.url}
                          onChange={(e) => updateSocialChannel(ch.id, { url: e.target.value })}
                          placeholder="https://... (اتركه فارغاً لإخفاء القناة)"
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                        />
                        {ch.iconKey === 'custom' && (
                          <input
                            type="url"
                            dir="ltr"
                            value={ch.iconUrl || ''}
                            onChange={(e) => updateSocialChannel(ch.id, { iconUrl: e.target.value })}
                            placeholder="رابط صورة الأيقونة المخصصة (PNG/SVG)"
                            className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-[11px]"
                          />
                        )}
                      </div>

                      <div className="lg:col-span-2 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSocialChannel(idx, -1)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={() => moveSocialChannel(idx, 1)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSocialChannel(ch.id)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Independent per-placement visibility toggles */}
                    <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200/70 text-[11px] font-bold text-slate-700">
                      <span className="text-slate-500">أماكن الظهور:</span>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ch.showInContact !== false}
                          onChange={(e) =>
                            updateSocialChannel(ch.id, { showInContact: e.target.checked })
                          }
                          className="accent-emerald-700"
                        />
                        <span>في قسم تواصل معنا</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ch.showInFooter !== false}
                          onChange={(e) =>
                            updateSocialChannel(ch.id, { showInFooter: e.target.checked })
                          }
                          className="accent-emerald-700"
                        />
                        <span>في الشريط السفلي (أيقونة فقط)</span>
                      </label>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Sections Visibility & Ordering */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              ترتيب وإظهار أقسام الصفحة التعريفية
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {[...portalData.settings.sections]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((sec, idx, arr) => (
                  <div
                    key={sec.key}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => {
                          const next = portalData.settings.sections.map((s) =>
                            s.key === sec.key ? { ...s, enabled: !s.enabled } : s
                          );
                          updateSettings({ sections: next });
                        }}
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          sec.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-500'
                        }`}
                        title={sec.enabled ? 'إخفاء القسم' : 'إظهار القسم'}
                      >
                        {sec.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <span className="text-xs font-bold text-slate-800 truncate">{sec.label}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSectionOrder(idx, -1)}
                        className="p-1 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === arr.length - 1}
                        onClick={() => moveSectionOrder(idx, 1)}
                        className="p-1 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Section Cards Manager */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['about', 'gallery', 'videos'] as const).map((secKey) => (
                  <button
                    key={secKey}
                    type="button"
                    onClick={() => {
                      setActiveContentSection(secKey);
                      setEditingItem(null);
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      activeContentSection === secKey
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {CONTENT_SECTION_LABELS[secKey]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const defaultAction: PortalItemActionType = 'none';
                  setGalleryUrlDraft('');
                  setEditingItem({
                    id: `pitem_${Date.now()}`,
                    section: activeContentSection,
                    title: '',
                    subtitle: '',
                    description: '',
                    mediaUrl: '',
                    galleryImages: activeContentSection === 'gallery' ? [] : undefined,
                    thumbnailUrl: '',
                    linkUrl: '',
                    linkLabel: '',
                    badgeText: '',
                    metaPrimary: '',
                    metaSecondary: '',
                    actionType: defaultAction,
                    enabled: true,
                    sortOrder: sectionItems.length + 1,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة بطاقة جديدة</span>
              </button>
            </div>

            {editingItem && (
              <form
                onSubmit={handleSaveEditingItem}
                className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">
                    تحرير بطاقة في: {CONTENT_SECTION_LABELS[activeContentSection]}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={editingItem.title}
                    onChange={(e) => setEditingItem({ ...editingItem, title: e.target.value })}
                    placeholder="العنوان الرئيسي *"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={editingItem.subtitle || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, subtitle: e.target.value })}
                    placeholder="عنوان فرعي (اختياري)"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />

                  {editingItem.section !== 'gallery' && (
                    <input
                      type="text"
                      dir="ltr"
                      value={editingItem.mediaUrl || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, mediaUrl: e.target.value })}
                      placeholder={
                        editingItem.section === 'videos'
                          ? 'رابط الفيديو (YouTube / Google Drive / MP4)'
                          : 'رابط صورة أو وسائط (URL / Drive)'
                      }
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  )}

                  {editingItem.section === 'videos' && (
                    <input
                      type="text"
                      dir="ltr"
                      value={editingItem.thumbnailUrl || ''}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, thumbnailUrl: e.target.value })
                      }
                      placeholder="رابط صورة مصغرة أو GIF متحركة (تلقائي ليوتيوب إن تُرك فارغاً)"
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  )}

                  {editingItem.section === 'programs' && (
                    <input
                      type="text"
                      dir="ltr"
                      value={editingItem.chatThumbnailUrl || ''}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, chatThumbnailUrl: e.target.value })
                      }
                      placeholder="صورة مصغّرة مخصصة لتطبيقات المحادثة (.jpg — اختياري)"
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                    />
                  )}

                  <input
                    type="text"
                    value={editingItem.badgeText || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, badgeText: e.target.value })}
                    placeholder="تصنيف مختصر (مثال: ٠١ · المنهجية)"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />

                  <input
                    type="text"
                    value={editingItem.linkLabel || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, linkLabel: e.target.value })}
                    placeholder={
                      editingItem.section === 'videos'
                        ? 'نص الزر أسفل الفيديو (اتركه فارغاً للاكتفاء بالضغط على الصورة)'
                        : 'نص الزر على البطاقة (اتركه فارغاً لإخفاء الزر)'
                    }
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editingItem.metaPrimary || ''}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, metaPrimary: e.target.value })
                      }
                      placeholder="تفصيل 1"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                    <input
                      type="text"
                      value={editingItem.metaSecondary || ''}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, metaSecondary: e.target.value })
                      }
                      placeholder="تفصيل 2"
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>

                  {/* Action Config for About */}
                  {editingItem.section === 'about' && (
                    <>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600">
                          وظيفة الزر عند الضغط:
                        </label>
                        <select
                          value={editingItem.actionType || 'none'}
                          onChange={(e) =>
                            setEditingItem({
                              ...editingItem,
                              actionType: e.target.value as PortalItemActionType,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                        >
                          {Object.entries(ACTION_TYPE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                      </div>

                      {(editingItem.actionType === 'external_url' ||
                        editingItem.actionType === 'scroll_section') && (
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-600">
                            {editingItem.actionType === 'scroll_section'
                              ? 'معرّف القسم في الصفحة (#portal-programs ...)'
                              : 'الرابط الخارجي (https://...)'}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={editingItem.linkUrl || ''}
                            onChange={(e) =>
                              setEditingItem({ ...editingItem, linkUrl: e.target.value })
                            }
                            placeholder={
                              editingItem.actionType === 'scroll_section'
                                ? '#portal-programs'
                                : 'https://...'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {/* Multi-Image Slider Editor for Gallery */}
                  {editingItem.section === 'gallery' && (
                    <div className="md:col-span-2 p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                      <div className="text-xs font-extrabold text-slate-800">
                        صور السلايدر في هذه البطاقة ({(editingItem.galleryImages || []).length} صور)
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="url"
                          dir="ltr"
                          value={galleryUrlDraft}
                          onChange={(e) => setGalleryUrlDraft(e.target.value)}
                          placeholder="الصق رابط صورة جديدة لإضافتها إلى المعرض..."
                          className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = galleryUrlDraft.trim();
                            if (!val) return;
                            const nextArr = [...(editingItem.galleryImages || []), val];
                            setEditingItem({
                              ...editingItem,
                              galleryImages: nextArr,
                              mediaUrl: nextArr[0],
                            });
                            setGalleryUrlDraft('');
                          }}
                          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer shrink-0"
                        >
                          + إضافة صورة
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {(editingItem.galleryImages || []).map((imgU, gIdx) => (
                          <div
                            key={`${imgU}-${gIdx}`}
                            className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                          >
                            <img
                              src={getDirectImageUrl(imgU)}
                              alt={`صورة ${gIdx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                            <input
                              type="text"
                              dir="ltr"
                              value={imgU}
                              onChange={(e) => {
                                const nextArr = [...(editingItem.galleryImages || [])];
                                nextArr[gIdx] = e.target.value;
                                setEditingItem({
                                  ...editingItem,
                                  galleryImages: nextArr,
                                  mediaUrl: nextArr[0] || '',
                                });
                              }}
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const nextArr = (editingItem.galleryImages || []).filter(
                                  (_, i) => i !== gIdx
                                );
                                setEditingItem({
                                  ...editingItem,
                                  galleryImages: nextArr,
                                  mediaUrl: nextArr[0] || '',
                                });
                              }}
                              className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <textarea
                    rows={2}
                    value={editingItem.description}
                    onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                    placeholder="الوصف التفصيلي..."
                    className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    اعتماد البطاقة (ثم اضغط حفظ لمزامنة الشيت)
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {sectionItems.map((it, idx) => (
                  <div
                    key={it.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {it.mediaUrl ? (
                        <img
                          src={getDirectImageUrl(it.mediaUrl)}
                          alt={it.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : null}
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          {it.title}
                          {it.section === 'gallery' &&
                            Array.isArray(it.galleryImages) &&
                            it.galleryImages.length > 1 && (
                              <span className="mr-2 text-[11px] text-emerald-800">
                                ({it.galleryImages.length} صور)
                              </span>
                            )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{it.description}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveItem(it.id, -1)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === sectionItems.length - 1}
                        onClick={() => handleMoveItem(it.id, 1)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGalleryUrlDraft('');
                          setEditingItem({
                            ...it,
                            galleryImages:
                              it.section === 'gallery'
                                ? it.galleryImages && it.galleryImages.length > 0
                                  ? [...it.galleryImages]
                                  : it.mediaUrl
                                  ? [it.mediaUrl]
                                  : []
                                : it.galleryImages,
                          });
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdatePortalData({
                            ...portalData,
                            items: portalData.items.filter((x) => x.id !== it.id),
                          });
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 4: TEXTS, BUTTON VISIBILITY & TRANSLATIONS (Isolated)
         ================================================================ */}
      {subTab === 'translations' && (
        <div className="space-y-5">
          {/* Save Banner + Batch AI Translate */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                قسم الترجمة والتحكم الكامل بنصوص وأزرار البوابة العامة والبرامج
              </h3>
              <p className="text-xs text-slate-500">
                خاص بالبوابة العامة وبطاقات البرامج — يمكنك إظهار أو إخفاء أي زر وتعديل نصوصه وترجمتها بالذكاء الاصطناعي في مكان واحد.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={batchTranslatingPortal || missingPortalTrCount === 0}
                onClick={handleBatchTranslateMissingPortal}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {batchTranslatingPortal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {batchTranslatingPortal
                    ? 'جاري الترجمة بالذكاء الاصطناعي...'
                    : `ترجمة الناقص بالذكاء الاصطناعي (${missingPortalTrCount})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSavePortal()}
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{busy ? 'جاري الحفظ...' : 'حفظ ومزامنة الترجمات في الشيت'}</span>
              </button>
            </div>
          </div>

          {/* Two Clear Sub-Tabs: Static UI Texts vs Dynamic Content (with live untranslated badges) */}
          {(() => {
            const isMissingTri = (ar?: string, en?: string, th?: string) =>
              Boolean(String(ar || '').trim()) &&
              (!String(en || '').trim() || !String(th || '').trim());

            const staticMissingCount = PORTAL_UI_TEXT_METADATA.reduce((acc, m) => {
              const e = portalData.settings.uiTexts?.[m.key];
              return acc + (e && isMissingTri(e.ar, e.en, e.th) ? 1 : 0);
            }, 0);

            const settingsMissingCount = PORTAL_SETTINGS_TR_ROWS.reduce((acc, r) => {
              const ar = String((portalData.settings as any)[r.arKey] || '');
              const en = String((portalData.settings as any)[r.enKey] || '');
              const th = String((portalData.settings as any)[r.thKey] || '');
              return acc + (isMissingTri(ar, en, th) ? 1 : 0);
            }, 0);

            const sectionMissingMap: Record<'about' | 'programs' | 'gallery' | 'videos', number> = {
              about: 0,
              programs: 0,
              gallery: 0,
              videos: 0,
            };
            portalData.items.forEach((it) => {
              const pairs: Array<[keyof PortalContentItem, keyof PortalContentItem, keyof PortalContentItem]> = [
                ['title', 'titleEn', 'titleTh'],
                ['subtitle', 'subtitleEn', 'subtitleTh'],
                ['badgeText', 'badgeTextEn', 'badgeTextTh'],
                ['description', 'descriptionEn', 'descriptionTh'],
                ['linkLabel', 'linkLabelEn', 'linkLabelTh'],
                ['metaPrimary', 'metaPrimaryEn', 'metaPrimaryTh'],
                ['metaSecondary', 'metaSecondaryEn', 'metaSecondaryTh'],
                ['duration', 'durationEn', 'durationTh'],
                ['startDate', 'startDateEn', 'startDateTh'],
                ['instructor', 'instructorEn', 'instructorTh'],
              ];
              let itemMiss = 0;
              pairs.forEach(([a, e, t]) => {
                if (isMissingTri(String(it[a] || ''), String(it[e] || ''), String(it[t] || ''))) {
                  itemMiss += 1;
                }
              });
              if (it.section in sectionMissingMap) {
                sectionMissingMap[it.section as keyof typeof sectionMissingMap] += itemMiss;
              }
            });

            const dynamicMissingCount =
              settingsMissingCount +
              sectionMissingMap.about +
              sectionMissingMap.programs +
              sectionMissingMap.gallery +
              sectionMissingMap.videos;

            return (
              <div className="bg-white rounded-3xl p-3 border border-slate-200/80 shadow-xs flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTransSubMode('static')}
                    className={`px-4 py-2 rounded-2xl text-xs font-extrabold border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      transSubMode === 'static'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>1. النصوص الثابتة (الأزرار والواجهة)</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        staticMissingCount > 0
                          ? transSubMode === 'static'
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-amber-100 text-amber-800'
                          : transSubMode === 'static'
                            ? 'bg-emerald-500 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {staticMissingCount > 0 ? `ناقص ${staticMissingCount}` : 'مكتمل ✓'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTransSubMode('dynamic')}
                    className={`px-4 py-2 rounded-2xl text-xs font-extrabold border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      transSubMode === 'dynamic'
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>2. النصوص المتغيرة (الهوية والمحتوى الجديد)</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        dynamicMissingCount > 0
                          ? transSubMode === 'dynamic'
                            ? 'bg-amber-300 text-slate-950'
                            : 'bg-amber-100 text-amber-800'
                          : transSubMode === 'dynamic'
                            ? 'bg-emerald-500 text-white'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {dynamicMissingCount > 0 ? `ناقص ${dynamicMissingCount}` : 'مكتمل ✓'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowOnlyUntranslatedPortal((v) => !v)}
                  className={`px-3.5 py-2 rounded-2xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    showOnlyUntranslatedPortal
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>{showOnlyUntranslatedPortal ? 'يعرض غير المترجم فقط' : 'عرض غير المترجم فقط'}</span>
                </button>
              </div>
            );
          })()}

          {/* 1. Static UI Buttons & Headings (uiTexts) */}
          {transSubMode === 'static' && (
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
              1. نصوص وأزرار الواجهة الرئيسية وبطاقات البرامج (إظهار / إخفاء + ترجمة)
            </h4>

            <div className="space-y-2.5">
              {PORTAL_UI_TEXT_METADATA.filter((meta) => {
                if (!showOnlyUntranslatedPortal) return true;
                const e = portalData.settings.uiTexts?.[meta.key];
                return Boolean(e?.ar?.trim()) && (!e?.en?.trim() || !e?.th?.trim());
              }).map((meta) => {
                const entry = portalData.settings.uiTexts?.[meta.key] || {
                  ar: '',
                  en: '',
                  th: '',
                  visible: true,
                };
                const isVis = entry.visible !== false;
                const isAiBusy = translatingPortalKey === `ui_${meta.key}`;
                return (
                  <div
                    key={meta.key}
                    className="p-3 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 font-bold text-[11px]">
                          {meta.group}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{meta.key}</span>
                        {meta.isButton && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                            زر تفاعلي
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!entry.ar?.trim() || isAiBusy}
                          onClick={() => handleTranslateUiText(meta.key, entry.ar)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          {isAiBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>ترجمة تلقائية</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateUiTextEntry(meta.key, { visible: !isVis })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                            isVis
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isVis ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          <span>{isVis ? 'ظاهر' : 'مخفي'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={entry.ar}
                        onChange={(e) => updateUiTextEntry(meta.key, { ar: e.target.value })}
                        placeholder="النص بالعربية"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={entry.en}
                        onChange={(e) => updateUiTextEntry(meta.key, { en: e.target.value })}
                        placeholder="English Text"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                      <input
                        type="text"
                        value={entry.th}
                        onChange={(e) => updateUiTextEntry(meta.key, { th: e.target.value })}
                        placeholder="ข้อความภาษาไทย"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* 2. Academy Identity, Hero & Stage 1 Banner Translations (Dynamic) */}
          {transSubMode === 'dynamic' && (
          <>
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-100">
              بيانات الهوية والقسم الترحيبي والمرحلة التمهيدية
            </h4>

            <div className="space-y-3">
              {PORTAL_SETTINGS_TR_ROWS.filter((row) => {
                if (!showOnlyUntranslatedPortal) return true;
                const ar = String((portalData.settings as any)[row.arKey] || '').trim();
                const en = String((portalData.settings as any)[row.enKey] || '').trim();
                const th = String((portalData.settings as any)[row.thKey] || '').trim();
                return Boolean(ar) && (!en || !th);
              }).map((row) => {
                const arVal = String((portalData.settings as any)[row.arKey] || '');
                const isBusyRow = translatingPortalKey === `set_${row.arKey}`;
                return (
                  <div
                    key={row.arKey}
                    className="p-3 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-slate-800">{row.label}</div>
                      <button
                        type="button"
                        disabled={!arVal.trim() || isBusyRow}
                        onClick={() =>
                          handleTranslateSettingRow(row.arKey, row.enKey, row.thKey, arVal)
                        }
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {isBusyRow ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        <span>ترجمة تلقائية</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={arVal}
                        onChange={(e) => updateSettings({ [row.arKey]: e.target.value } as any)}
                        placeholder="العربية"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={(portalData.settings as any)[row.enKey] || ''}
                        onChange={(e) => updateSettings({ [row.enKey]: e.target.value } as any)}
                        placeholder="English"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                      <input
                        type="text"
                        value={(portalData.settings as any)[row.thKey] || ''}
                        onChange={(e) => updateSettings({ [row.thKey]: e.target.value } as any)}
                        placeholder="ภาษาไทย"
                        className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Dynamic Cards & Programs Translations */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <h4 className="text-sm font-extrabold text-slate-900">
                3. ترجمة البطاقات والبرامج والأزرار داخل الأقسام (محتوى_البوابة_العامة)
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(['about', 'programs', 'gallery', 'videos'] as const).map((secKey) => (
                  <button
                    key={secKey}
                    type="button"
                    onClick={() => setTransItemSection(secKey)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                      transItemSection === secKey
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {CONTENT_SECTION_LABELS[secKey]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {portalData.items
                .filter((it) => it.section === transItemSection)
                .filter((it) => {
                  if (!showOnlyUntranslatedPortal) return true;
                  const checks: Array<[keyof PortalContentItem, keyof PortalContentItem, keyof PortalContentItem]> = [
                    ['title', 'titleEn', 'titleTh'],
                    ['subtitle', 'subtitleEn', 'subtitleTh'],
                    ['badgeText', 'badgeTextEn', 'badgeTextTh'],
                    ['description', 'descriptionEn', 'descriptionTh'],
                    ['linkLabel', 'linkLabelEn', 'linkLabelTh'],
                    ['metaPrimary', 'metaPrimaryEn', 'metaPrimaryTh'],
                    ['metaSecondary', 'metaSecondaryEn', 'metaSecondaryTh'],
                    ['duration', 'durationEn', 'durationTh'],
                    ['startDate', 'startDateEn', 'startDateTh'],
                    ['instructor', 'instructorEn', 'instructorTh'],
                  ];
                  return checks.some(([a, e, t]) => {
                    const av = String(it[a] || '').trim();
                    const ev = String(it[e] || '').trim();
                    const tv = String(it[t] || '').trim();
                    return Boolean(av) && (!ev || !tv);
                  });
                })
                .map((it) => {
                  const baseFieldRows: {
                    label: string;
                    arKey: keyof PortalContentItem;
                    enKey: keyof PortalContentItem;
                    thKey: keyof PortalContentItem;
                    enPh: string;
                    thPh: string;
                    alwaysShow?: boolean;
                  }[] = [
                    { label: 'العنوان', arKey: 'title', enKey: 'titleEn', thKey: 'titleTh', enPh: 'Title (EN)', thPh: 'ชื่อเรื่อง (TH)', alwaysShow: true },
                    { label: 'العنوان الفرعي', arKey: 'subtitle', enKey: 'subtitleEn', thKey: 'subtitleTh', enPh: 'Subtitle (EN)', thPh: 'คำบรรยายย่อย (TH)', alwaysShow: it.section === 'programs' },
                    { label: 'الوسم / الشارة', arKey: 'badgeText', enKey: 'badgeTextEn', thKey: 'badgeTextTh', enPh: 'Badge (EN)', thPh: 'ป้ายกำกับ (TH)', alwaysShow: it.section === 'programs' },
                    { label: 'الوصف التفصيلي', arKey: 'description', enKey: 'descriptionEn', thKey: 'descriptionTh', enPh: 'Description (EN)', thPh: 'รายละเอียด (TH)', alwaysShow: true },
                    { label: 'نص الزر على البطاقة', arKey: 'linkLabel', enKey: 'linkLabelEn', thKey: 'linkLabelTh', enPh: 'Button Label (EN)', thPh: 'ข้อความปุ่ม (TH)', alwaysShow: true },
                    { label: 'تفصيل 1', arKey: 'metaPrimary', enKey: 'metaPrimaryEn', thKey: 'metaPrimaryTh', enPh: 'Meta 1 (EN)', thPh: 'ข้อมูล 1 (TH)' },
                    { label: 'تفصيل 2', arKey: 'metaSecondary', enKey: 'metaSecondaryEn', thKey: 'metaSecondaryTh', enPh: 'Meta 2 (EN)', thPh: 'ข้อมูล 2 (TH)' },
                    ...(it.section === 'programs'
                      ? [
                          { label: 'المدة الزمنية للبرنامج', arKey: 'duration' as const, enKey: 'durationEn' as const, thKey: 'durationTh' as const, enPh: 'Duration (EN)', thPh: 'ระยะเวลา (TH)', alwaysShow: true },
                          { label: 'تاريخ البدء', arKey: 'startDate' as const, enKey: 'startDateEn' as const, thKey: 'startDateTh' as const, enPh: 'Start Date (EN)', thPh: 'วันเริ่มเรียน (TH)', alwaysShow: true },
                          { label: 'اسم المدرب / المشرف', arKey: 'instructor' as const, enKey: 'instructorEn' as const, thKey: 'instructorTh' as const, enPh: 'Instructor (EN)', thPh: 'ผู้สอน (TH)', alwaysShow: true },
                        ]
                      : []),
                  ];

                  const isSylBusy = translatingPortalKey === `item_${it.id}_syllabus`;

                  return (
                    <div
                      key={it.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/60">
                        <div className="text-xs font-extrabold text-emerald-900">{it.title}</div>
                        {it.slug && (
                          <span className="text-[10px] font-mono text-slate-400">{it.slug}</span>
                        )}
                      </div>

                      {baseFieldRows.map((fr) => {
                        const arVal = String(it[fr.arKey] || '');
                        const enVal = String(it[fr.enKey] || '');
                        const thVal = String(it[fr.thKey] || '');
                        if (!fr.alwaysShow && !arVal.trim() && !enVal.trim() && !thVal.trim()) {
                          return null;
                        }
                        const isBusyField = translatingPortalKey === `item_${it.id}_${String(fr.arKey)}`;
                        return (
                          <div key={String(fr.arKey)} className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-600">{fr.label}</span>
                              <button
                                type="button"
                                disabled={!arVal.trim() || isBusyField}
                                onClick={() => handleTranslateItemField(it, fr.arKey, fr.enKey, fr.thKey)}
                                className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              >
                                {isBusyField ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3 h-3" />
                                )}
                                <span>ترجمة</span>
                              </button>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                              <input
                                type="text"
                                value={arVal}
                                onChange={(e) =>
                                  updateItemTranslationField(it.id, { [fr.arKey]: e.target.value } as any)
                                }
                                placeholder={`${fr.label} (AR)`}
                                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                value={enVal}
                                onChange={(e) =>
                                  updateItemTranslationField(it.id, { [fr.enKey]: e.target.value } as any)
                                }
                                placeholder={fr.enPh}
                                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                              />
                              <input
                                type="text"
                                value={thVal}
                                onChange={(e) =>
                                  updateItemTranslationField(it.id, { [fr.thKey]: e.target.value } as any)
                                }
                                placeholder={fr.thPh}
                                className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                              />
                            </div>
                          </div>
                        );
                      })}

                      {it.section === 'programs' && Array.isArray(it.syllabus) && it.syllabus.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/70 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-slate-700">
                              محاور البرنامج (سطر لكل محور)
                            </span>
                            <button
                              type="button"
                              disabled={isSylBusy}
                              onClick={() => handleTranslateItemSyllabus(it)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              {isSylBusy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>ترجمة المحاور تلقائياً</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                            <textarea
                              rows={3}
                              value={(it.syllabus || []).join('\n')}
                              onChange={(e) =>
                                updateItemTranslationField(it.id, {
                                  syllabus: e.target.value.split('\n'),
                                })
                              }
                              placeholder="المحاور بالعربية (سطر لكل محور)"
                              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                            />
                            <textarea
                              rows={3}
                              dir="ltr"
                              value={(it.syllabusEn || []).join('\n')}
                              onChange={(e) =>
                                updateItemTranslationField(it.id, {
                                  syllabusEn: e.target.value.split('\n'),
                                })
                              }
                              placeholder="Syllabus items (EN, one per line)"
                              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                            />
                            <textarea
                              rows={3}
                              value={(it.syllabusTh || []).join('\n')}
                              onChange={(e) =>
                                updateItemTranslationField(it.id, {
                                  syllabusTh: e.target.value.split('\n'),
                                })
                              }
                              placeholder="เนื้อหาหลักสูตร (TH, 1 บรรทัดต่อข้อ)"
                              className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
          </>
          )}
        </div>
      )}

      {/* ================================================================
          SUB-TAB 5: DYNAMIC REGISTRATION QUESTIONS (أسئلة_التسجيل)
         ================================================================ */}
      {subTab === 'questions' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200/80 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                محرر أسئلة استمارة التسجيل (ورقة أسئلة_التسجيل)
              </h3>
              <p className="text-xs text-slate-500">
                أضف أو رتّب الأسئلة التي تملؤها الطالبات والطلاب (البريد الإلكتروني إلزامي افتراضياً
                لإرسال رقم الـ ID).
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePullQuestions}
                disabled={busy}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                <span>سحب من الشيت</span>
              </button>

              <button
                type="button"
                onClick={handleBatchTranslateMissingQuestions}
                disabled={batchTranslatingQuestions || busy}
                className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {batchTranslatingQuestions ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>ترجمة الأسئلة الناقصة آلياً</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOptionsDraft('');
                  setOptionsEnDraft('');
                  setOptionsThDraft('');
                  setEditingQuestion({
                    id: `q_${Date.now()}`,
                    label: '',
                    description: '',
                    type: 'text',
                    required: false,
                    enabled: true,
                    sortOrder: questions.length + 1,
                  });
                }}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>سؤال جديد</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveQuestions()}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ ومزامنة الأسئلة</span>
              </button>
            </div>
          </div>

          {editingQuestion && (
            <form
              onSubmit={handleSaveEditingQuestion}
              className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                  تحرير سؤال التسجيل والوصف والترجمة
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAutoTranslateEditingQuestion}
                    disabled={translatingQuestion}
                    className="px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {translatingQuestion ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>ترجمة آلية (EN / TH)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingQuestion(null)}
                    className="p-1 text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">نص السؤال بالعربية *</label>
                  <input
                    type="text"
                    required
                    value={editingQuestion.label}
                    onChange={(e) => setEditingQuestion({ ...editingQuestion, label: e.target.value })}
                    placeholder="نص السؤال بالعربية *"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">نوع الحقل</label>
                  <select
                    value={editingQuestion.type}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        type: e.target.value as RegistrationQuestionType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">السؤال بالإنجليزية</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingQuestion.labelEn || ''}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, labelEn: e.target.value })
                    }
                    placeholder="Question in English (optional)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600">السؤال بالتايلندية</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingQuestion.labelTh || ''}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, labelTh: e.target.value })
                    }
                    placeholder="คำถามภาษาไทย (ไม่บังคับ)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>

                {/* نص الوصف / الإرشاد داخل الاستمارة */}
                <div className="md:col-span-2 p-3 rounded-xl bg-white border border-slate-200 space-y-2.5">
                  <div className="text-[11px] font-extrabold text-emerald-900">
                    نص الوصف / الإرشاد للمتقدم (يظهر داخل صندوق السؤال في الاستمارة)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <textarea
                      rows={2}
                      value={editingQuestion.description || ''}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, description: e.target.value })
                      }
                      placeholder="الوصف / الإرشاد بالعربية (اختياري)"
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50/50 text-xs"
                    />
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={editingQuestion.descriptionEn || ''}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, descriptionEn: e.target.value })
                      }
                      placeholder="Helper description in English"
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50/50 text-xs"
                    />
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={editingQuestion.descriptionTh || ''}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, descriptionTh: e.target.value })
                      }
                      placeholder="คำอธิบายเพิ่มเติมภาษาไทย"
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50/50 text-xs"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={editingQuestion.placeholder || ''}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, placeholder: e.target.value })
                    }
                    placeholder="نص التلميح داخل الحقل (عربي)"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={editingQuestion.placeholderEn || ''}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, placeholderEn: e.target.value })
                    }
                    placeholder="Placeholder (English)"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={editingQuestion.placeholderTh || ''}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, placeholderTh: e.target.value })
                    }
                    placeholder="Placeholder (Thai)"
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>

                <input
                  type="text"
                  dir="ltr"
                  value={editingQuestion.guideUrl || ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, guideUrl: e.target.value })
                  }
                  placeholder="رابط توضيحي اختياري (https://...)"
                  className="md:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                />

                {editingQuestion.type === 'select' && (
                  <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <textarea
                      rows={3}
                      value={optionsDraft}
                      onChange={(e) => setOptionsDraft(e.target.value)}
                      placeholder="الخيارات بالعربية (كل خيار في سطر)..."
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                    <textarea
                      rows={3}
                      dir="ltr"
                      value={optionsEnDraft}
                      onChange={(e) => setOptionsEnDraft(e.target.value)}
                      placeholder="Options in English (line by line)..."
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                    <textarea
                      rows={3}
                      dir="ltr"
                      value={optionsThDraft}
                      onChange={(e) => setOptionsThDraft(e.target.value)}
                      placeholder="ตัวเลือกภาษาไทย (ทีละบรรทัด)..."
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-4 text-xs font-bold">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.required}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, required: e.target.checked })
                      }
                    />
                    <span>حقل إلزامي</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingQuestion.enabled !== false}
                      onChange={(e) =>
                        setEditingQuestion({ ...editingQuestion, enabled: e.target.checked })
                      }
                    />
                    <span>مفعّل في الاستمارة</span>
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingQuestion(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    اعتماد السؤال
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {[...questions]
              .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
              .map((q, idx, arr) => (
                <div
                  key={q.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-xs sm:text-sm font-extrabold text-slate-900">
                      <span className="font-mono text-emerald-700 ml-1.5">{idx + 1}.</span>
                      {q.label}
                      {q.required && (
                        <span className="text-[11px] font-bold text-rose-600 mr-2">· إلزامي</span>
                      )}
                    </div>
                    {q.description && (
                      <div className="text-[11px] text-slate-600">{q.description}</div>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>
                        النوع: {QUESTION_TYPE_LABELS[q.type]} ·{' '}
                        {q.enabled === false ? 'مخفي' : 'ظاهر في الاستمارة'}
                      </span>
                      <span className="text-emerald-700 font-bold">
                        {q.labelEn ? '✓ EN' : '· EN'}
                      </span>
                      <span className="text-emerald-700 font-bold">
                        {q.labelTh ? '✓ TH' : '· TH'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveQuestion(q.id, -1)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === arr.length - 1}
                      onClick={() => handleMoveQuestion(q.id, 1)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuestionForEdit(q)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-indigo-700 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateQuestions(questions.filter((x) => x.id !== q.id))}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ================================================================
          SUB-TAB 6: INTEGRATED STORE & UNIFIED PROGRAM MARKETING (المتجر)
         ================================================================ */}
      {subTab === 'store' && (
        <StoreAdminManager
          storeData={resolvedStoreData}
          onUpdateStoreData={handleStoreChange}
          portalData={portalData}
          onUpdatePortalData={onUpdatePortalData}
          programs={programs}
          courseClassrooms={courseClassrooms}
          registrants={registrants}
          programRequests={programRequests}
          loadingProgramRequests={loadingProgramRequests}
          onRefreshProgramRequests={() => loadProgramRequests(false)}
          onRefreshRegistrants={() => {
            loadRegistrants();
            onRefreshRegistrants?.();
          }}
          webhookUrl={webhookUrl}
          geminiApiKey={geminiApiKey}
          onOpenStorePreview={onOpenStorePreview}
        />
      )}
    </div>
  );
};
