import React, { useState, useEffect } from 'react';
import { DrawingTemplate, LessonDifficulty, LessonStep } from '../types/drawing';
import { sheetService } from '../services/sheetService';
import { audioService } from '../services/audioService';
import { formatDirectImageUrl, extractDriveFileId } from '../utils/urlHelper';
import { DEFAULT_MAX_RETRIES } from '../bridge/retryLimit';
import { StepMakerModal } from './StepMakerModal';
import {
  ArrowRight,
  Database,
  RefreshCw,
  Plus,
  Trash2,
  Edit3,
  Eye,
  Volume2,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  Search,
  Sparkles,
  Save,
  Info,
  FolderOpen,
  Image as ImageIcon,
  Table,
  Repeat,
  Compass,
  Footprints,
  Layers,
  Camera,
  CameraOff,
  Crown,
  Upload,
  RotateCcw,
  Share2,
  Loader2,
  X
} from 'lucide-react';
import { BoardStyle, GuideColor } from '../types/drawing';
import { GUIDE_COLORS } from '../data/drawingTemplates';
import {
  ARRewardTier,
  AR_REWARD_PRESETS,
  AR_INTRO_ID,
  getDefaultARRewards,
  getDefaultARIntroReward,
  normalizeARRewardTiers,
  normalizeSingleARReward,
  encodeARRewardsShareParam
} from '../services/arRewardsService';

interface SettingsViewProps {
  onBackToWhiteboard: () => void;
  templates: DrawingTemplate[];
  onUpdateTemplates: (newTemplates: DrawingTemplate[]) => void;
  boardStyle?: BoardStyle;
  onSelectBoardStyle?: (style: BoardStyle) => void;
  guideColor?: GuideColor;
  onSelectGuideColor?: (color: GuideColor) => void;
  templateOpacity?: number;
  onChangeTemplateOpacity?: (opacity: number) => void;
  saveArCameraPhoto?: boolean;
  onToggleSaveArCameraPhoto?: (val: boolean) => void;
  arRewards?: ARRewardTier[];
  onUpdateARRewards?: (tiers: ARRewardTier[]) => boolean | void;
  arIntroReward?: ARRewardTier;
  onUpdateARIntroReward?: (intro: ARRewardTier) => boolean | void;
  onPreviewARReward?: (tier: ARRewardTier) => void;
  onPreviewLesson?: (lesson: DrawingTemplate) => void;
  embedded?: boolean;
  webhookUrl?: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  onBackToWhiteboard,
  templates,
  onUpdateTemplates,
  boardStyle = 'white',
  onSelectBoardStyle,
  guideColor = 'yellow',
  onSelectGuideColor,
  templateOpacity = 0.35,
  onChangeTemplateOpacity,
  saveArCameraPhoto = true,
  onToggleSaveArCameraPhoto,
  arRewards = [],
  onUpdateARRewards,
  arIntroReward,
  onUpdateARIntroReward,
  onPreviewARReward,
  onPreviewLesson,
  embedded = false,
  webhookUrl,
}) => {
  // Tabs: 'lessons' | 'table' | 'board' | 'ar_rewards'
  const [activeTab, setActiveTab] = useState<'lessons' | 'table' | 'board' | 'ar_rewards'>('lessons');

  const [draftARRewards, setDraftARRewards] = useState<ARRewardTier[]>(() =>
    arRewards.length > 0 ? arRewards : getDefaultARRewards()
  );
  const [draftARIntro, setDraftARIntro] = useState<ARRewardTier>(() =>
    arIntroReward ? normalizeSingleARReward({ ...arIntroReward, id: AR_INTRO_ID }, 0, AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0]) : getDefaultARIntroReward()
  );
  const [hasUnsavedARChanges, setHasUnsavedARChanges] = useState(false);
  const [isSyncingARCloud, setIsSyncingARCloud] = useState(false);
  const [uploadingTierId, setUploadingTierId] = useState<string | null>(null);
  const [arSaveNotice, setArSaveNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
    needsScriptUpdate?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!hasUnsavedARChanges && arRewards.length > 0) {
      setDraftARRewards(arRewards);
    }
  }, [arRewards, hasUnsavedARChanges]);

  useEffect(() => {
    if (!hasUnsavedARChanges && arIntroReward) {
      setDraftARIntro(normalizeSingleARReward({ ...arIntroReward, id: AR_INTRO_ID }, 0, AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0]));
    }
  }, [arIntroReward, hasUnsavedARChanges]);

  const normalizeTiers = (tiers: ARRewardTier[]): ARRewardTier[] =>
    normalizeARRewardTiers(tiers);

  const handleSaveARRewards = async (
    tiersToSave?: ARRewardTier[],
    introToSave?: ARRewardTier
  ): Promise<boolean> => {
    const normalized = normalizeTiers(tiersToSave || draftARRewards);
    const normalizedIntro = normalizeSingleARReward(
      { ...(introToSave || draftARIntro), id: AR_INTRO_ID, minScore: 0, maxScore: 0 },
      0,
      AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0]
    );

    setDraftARRewards(normalized);
    setDraftARIntro(normalizedIntro);
    if (!onUpdateARRewards) return false;

    const saved = onUpdateARRewards(normalized);
    const savedIntro = onUpdateARIntroReward ? onUpdateARIntroReward(normalizedIntro) : true;
    if (saved === false || savedIntro === false) {
      audioService.playErrorSound();
      setArSaveNotice({
        type: 'error',
        text: '⚠️ تعذر الحفظ في ذاكرة المتصفح! قد يكون حجم الصورة المرفوعة كبيراً جداً.'
      });
      return false;
    }

    setHasUnsavedARChanges(false);

    // Sync to Google Sheets ('AR Rewards' sheet) so all devices & browsers receive edits automatically
    if (sheetUrl.trim()) {
      setIsSyncingARCloud(true);
      const cloudRes = await sheetService.saveARRewardsToSheet(normalized, normalizedIntro);
      setIsSyncingARCloud(false);

      if (cloudRes.success) {
        if (cloudRes.rewards && cloudRes.rewards.length > 0) {
          const syncedTiers = normalizeARRewardTiers(cloudRes.rewards);
          setDraftARRewards(syncedTiers);
          onUpdateARRewards(syncedTiers);
        }
        if (cloudRes.introReward) {
          setDraftARIntro(cloudRes.introReward);
          onUpdateARIntroReward?.(cloudRes.introReward);
        }
        audioService.playSuccessSound();
        setArSaveNotice({
          type: 'success',
          text: '✅ تم الحفظ والمزامنة في ورقة «AR Rewards» في Google Sheets لتظهر على جميع الأجهزة والمتصفحات!'
        });
        return true;
      }

      if (cloudRes.needsScriptUpdate) {
        audioService.playChime(520, 0.14);
        setArSaveNotice({
          type: 'warning',
          needsScriptUpdate: true,
          text: '⚠️ تم الحفظ على هذا الجهاز فقط! لمزامنة التعديلات تلقائياً مع باقي الأجهزة عبر ورقة «AR Rewards»، انسخ كود Apps Script المحدّث من تبويب «إعدادات ربط Google Sheets» الرئيسي وأعد نشره كـ (إصدار جديد).'
        });
        return true;
      }

      audioService.playChime(500, 0.12);
      setArSaveNotice({
        type: 'warning',
        text: `⚠️ تم الحفظ على هذا الجهاز، لكن تعذرت المزامنة مع الشيت: ${cloudRes.error || 'تحقق من الاتصال'}`
      });
      return true;
    }

    audioService.playSuccessSound();
    setArSaveNotice({
      type: 'success',
      text: '✅ تم حفظ إعدادات مكافآت الواقع المعزز على هذا الجهاز!'
    });
    return true;
  };

  const handleFetchARRewardsFromSheet = async () => {
    if (!sheetUrl.trim()) {
      setArSaveNotice({ type: 'error', text: 'يرجى ضبط رابط Google Sheets أولاً' });
      return;
    }
    setIsSyncingARCloud(true);
    setArSaveNotice(null);
    const res = await sheetService.fetchARRewardsFromSheet();
    setIsSyncingARCloud(false);

    if (res.success && (res.rewards.length > 0 || res.introReward)) {
      if (res.rewards.length > 0) {
        const normalized = normalizeARRewardTiers(res.rewards);
        setDraftARRewards(normalized);
        onUpdateARRewards?.(normalized);
      }
      if (res.introReward) {
        setDraftARIntro(res.introReward);
        onUpdateARIntroReward?.(res.introReward);
      }
      setHasUnsavedARChanges(false);
      audioService.playSuccessSound();
      setArSaveNotice({
        type: 'success',
        text: `✅ تم جلب إعدادات صورة البداية ومستويات المكافآت من ورقة «AR Rewards» وتطبيقها!`
      });
    } else if (res.success && res.rewards.length === 0) {
      setArSaveNotice({
        type: 'warning',
        text: 'ورقة «AR Rewards» موجودة ولكنها فارغة حالياً — اضغط «حفظ ومزامنة مع الشيت» لرفع إعداداتك إليها.'
      });
    } else if (res.needsScriptUpdate) {
      setArSaveNotice({
        type: 'warning',
        needsScriptUpdate: true,
        text: '⚠️ كود Apps Script الحالي على الشيت قديم ولا يحتوي على ورقة «AR Rewards» بعد.'
      });
    } else {
      setArSaveNotice({
        type: 'error',
        text: res.error || 'تعذر جلب إعدادات المكافآت من الشيت'
      });
    }
  };

  const handleCopyARShareLink = async () => {
    const normalized = normalizeTiers(draftARRewards);
    const normalizedIntro = normalizeSingleARReward(
      { ...draftARIntro, id: AR_INTRO_ID, minScore: 0, maxScore: 0 },
      0,
      AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0]
    );
    const { token, skippedLocalImages } = encodeARRewardsShareParam(normalized, normalizedIntro);
    const shareUrl = `${window.location.origin}${window.location.pathname}?ar=${token}#/`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      audioService.playSuccessSound();
      setArSaveNotice({
        type: skippedLocalImages ? 'warning' : 'success',
        text: skippedLocalImages
          ? '🔗 تم نسخ رابط المشاركة المباشر للسبورة! (ملاحظة: الصور المرفوعة من الجهاز تحتاج حفظها في الشيت أو رابط خارجي لتظهر بالرابط).'
          : '🔗 تم نسخ رابط المشاركة المباشر! سيفتح مباشرة على السبورة الرئيسية ويطبّق تعديلاتك فوراً في أي متصفح.'
      });
    } catch {
      setArSaveNotice({
        type: 'error',
        text: 'تعذر النسخ التلقائي للحافظة، تأكد من السماح بالنسخ في المتصفح.'
      });
    }
  };

  const handleUpdateTier = (tierId: string, updater: (t: ARRewardTier) => ARRewardTier) => {
    if (tierId === AR_INTRO_ID) {
      setDraftARIntro(prev => updater(prev));
    } else {
      setDraftARRewards(prev => prev.map(t => (t.id === tierId ? updater(t) : t)));
    }
    setHasUnsavedARChanges(true);
    setArSaveNotice(null);
  };

  const handleAddRewardTier = () => {
    const preset = AR_REWARD_PRESETS[3] || AR_REWARD_PRESETS[0];
    const newTier: ARRewardTier = {
      id: `tier_${Date.now()}`,
      title: preset.defaultTitle,
      minScore: 50,
      maxScore: 59,
      presetId: preset.id,
      imageUrl: preset.imageUrl,
      scaleRatio: preset.defaultScaleRatio,
      offsetYRatio: preset.defaultOffsetYRatio,
      enabled: true,
    };
    setDraftARRewards(prev => [...prev, newTier]);
    setHasUnsavedARChanges(true);
    setArSaveNotice(null);
    audioService.playChime(520, 0.1);
  };

  const handleDeleteRewardTier = (tierId: string) => {
    setDraftARRewards(prev => prev.filter(t => t.id !== tierId));
    setHasUnsavedARChanges(true);
    setArSaveNotice(null);
  };

  const handleUploadRewardImage = (tierId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const img = new Image();
      img.onload = async () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const optimizedPng = c.toDataURL('image/png');

        // Display locally right away so preview updates immediately
        handleUpdateTier(tierId, t => ({
          ...t,
          presetId: undefined,
          imageUrl: optimizedPng,
        }));

        if (sheetUrl.trim()) {
          setUploadingTierId(tierId);
          const uploadRes = await sheetService.uploadARRewardImage(tierId, optimizedPng);
          setUploadingTierId(null);

          if (uploadRes.success && uploadRes.imageUrl) {
            handleUpdateTier(tierId, t => ({
              ...t,
              presetId: undefined,
              imageUrl: uploadRes.imageUrl!,
            }));
            audioService.playSuccessSound();
            setArSaveNotice({
              type: 'success',
              text: '✅ تم رفع الصورة إلى مجلد Google Drive ووضع رابطها في الحقل! اضغط «حفظ ومزامنة مع الشيت» لتثبيتها لجميع الأجهزة.'
            });
            return;
          }

          if (uploadRes.needsScriptUpdate) {
            audioService.playChime(580, 0.12);
            setArSaveNotice({
              type: 'warning',
              needsScriptUpdate: true,
              text: '⚠️ تم عرض الصورة محلياً؛ ولرفعها تلقائياً إلى مجلد Drive المخصص حدّث كود Apps Script من قسم «إعدادات ربط Google Sheets» الرئيسي كـ (إصدار جديد).'
            });
            return;
          }
        }

        audioService.playChime(600, 0.12);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  };

  // Sheet connection states
  const [sheetUrl, setSheetUrl] = useState<string>(() => (webhookUrl || '').trim() || sheetService.getStoredSheetUrl());

  useEffect(() => {
    const clean = (webhookUrl || '').trim();
    if (clean) {
      sheetService.setOverrideUrl(clean);
      setSheetUrl(clean);
    }
  }, [webhookUrl]);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'success' | 'error'>(
    sheetService.getStoredSheetUrl() ? 'idle' : 'error'
  );
  const [statusMessage, setStatusMessage] = useState<string>('');

  // Lesson Management: Topic & Category states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('');

  // Add / Edit Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<DrawingTemplate | null>(null);
  const [originalTitle, setOriginalTitle] = useState<string>('');

  // Step Maker Modal state
  const [stepMakerLesson, setStepMakerLesson] = useState<DrawingTemplate | null>(null);

  // Form Fields
  const [formTopic, setFormTopic] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formAudioText, setFormAudioText] = useState('');
  const [formRepeatCount, setFormRepeatCount] = useState<number>(1);
  const [formDifficulty, setFormDifficulty] = useState<LessonDifficulty>('سهل');
  const [formHideDots, setFormHideDots] = useState<boolean>(false);
  const [formHideImage, setFormHideImage] = useState<boolean>(false);
  const [formHideAr, setFormHideAr] = useState<boolean>(false);
  const [formMaxRetries, setFormMaxRetries] = useState<number>(DEFAULT_MAX_RETRIES);
  const [formSteps, setFormSteps] = useState<LessonStep[]>([]);
  const [formStepsData, setFormStepsData] = useState<string>('');

  // Extract unique topics from templates
  const topics = Array.from(
    new Set(templates.map(t => (t.topic || 'خط النسخ (الأساسيات)').trim()))
  ).filter(Boolean);

  // Default selectedTopic to first available topic
  useEffect(() => {
    if (topics.length > 0 && (!selectedTopic || !topics.includes(selectedTopic))) {
      setSelectedTopic(topics[0]);
    }
  }, [topics, selectedTopic]);

  // Lessons belonging to the selected topic
  const currentTopicLessons = templates.filter(
    t => (t.topic || 'خط النسخ (الأساسيات)').trim() === selectedTopic
  );

  // Extract unique categories within the selected topic
  const categoriesInTopic = Array.from(
    new Set(currentTopicLessons.map(t => (t.category || 'حروف').trim()))
  ).filter(Boolean);

  // Default selectedCategory to first available category in topic
  useEffect(() => {
    if (categoriesInTopic.length > 0) {
      if (!selectedCategory || !categoriesInTopic.includes(selectedCategory)) {
        setSelectedCategory(categoriesInTopic[0]);
      }
    } else {
      setSelectedCategory('حروف');
    }
  }, [selectedTopic, categoriesInTopic, selectedCategory]);

  // All registered categories across the whole system
  const allKnownCategories = Array.from(
    new Set([
      'حروف',
      'كلمات',
      'رسمة',
      'أشكال وزخرفة',
      ...templates.map(t => (t.category || '').trim())
    ])
  ).filter(Boolean);

  // Initial connection test
  useEffect(() => {
    if (sheetUrl) {
      handleTestConnection();
    }
  }, []);

  // Test connection and sync from sheet
  const handleTestConnection = async () => {
    if (!sheetUrl.trim()) {
      setConnectionStatus('error');
      setStatusMessage('يرجى إدخال رابط تطبيق ويب Google Apps Script');
      return;
    }

    setIsConnecting(true);
    setStatusMessage('جاري الاتصال بـ Google Sheets...');
    sheetService.setStoredSheetUrl(sheetUrl);

    const result = await sheetService.fetchLessonsFromSheet();
    if (result.success) {
      setConnectionStatus('success');
      if (result.lessons.length > 0) {
        onUpdateTemplates(result.lessons);
        setStatusMessage(`تم الاتصال بنجاح! تم جلب ومزامنة ${result.lessons.length} درساً عبر الهيكل الأفقي.`);
        audioService.speakArabic('تمت مزامنة الدروس من جدول البيانات بنجاح');
      } else {
        setStatusMessage('تم الاتصال بنجاح! جدول البيانات متصل ولكنه فارغ حالياً.');
      }

      // Also refresh AR Rewards + entrance reward silently if no local edits are pending
      if (!hasUnsavedARChanges) {
        const arRes = await sheetService.fetchARRewardsFromSheet();
        if (arRes.success && (arRes.rewards.length > 0 || arRes.introReward)) {
          if (arRes.rewards.length > 0) {
            const normalized = normalizeARRewardTiers(arRes.rewards);
            setDraftARRewards(normalized);
            onUpdateARRewards?.(normalized);
          }
          if (arRes.introReward) {
            setDraftARIntro(arRes.introReward);
            onUpdateARIntroReward?.(arRes.introReward);
          }
        }
      }
    } else {
      setConnectionStatus('error');
      setStatusMessage(result.error || 'فشل الاتصال بالشيت.');
    }
    setIsConnecting(false);
  };

  // Bulk sync current in-memory lessons to sheet
  const handleSyncAllToSheet = async () => {
    if (!sheetUrl.trim()) {
      alert('يرجى إدخال رابط تطبيق الويب أولاً');
      return;
    }

    setIsConnecting(true);
    setStatusMessage('جاري رفع ومزامنة كافة الدروس إلى ورقة ArabicLessons...');

    const res = await sheetService.syncAllLessonsToSheet(templates);
    setIsConnecting(false);

    if (res.success) {
      setConnectionStatus('success');
      setStatusMessage(`تم حفظ وتحديث ${templates.length} درساً في الشيت أفقياً بنجاح!`);
      audioService.speakArabic('تم حفظ الدروس في جدول البيانات بنجاح');
    } else {
      setConnectionStatus('error');
      setStatusMessage(res.error || 'فشلت المزامنة');
    }
  };

  // Delete a lesson
  const handleDeleteLesson = async (lesson: DrawingTemplate) => {
    const confirm = window.confirm(`هل أنت متأكد من حذف الدرس "${lesson.title}"؟`);
    if (!confirm) return;

    const newTemplates = templates.filter(t => t.id !== lesson.id);
    onUpdateTemplates(newTemplates);
    sheetService.saveLocalTemplates(newTemplates);

    if (sheetUrl.trim()) {
      await sheetService.deleteLessonFromSheet(
        lesson.topic || 'خط النسخ',
        lesson.title,
        lesson.imageUrl
      );
    }
    audioService.speakArabic('تم حذف الدرس');
  };

  // Open modal for editing
  const handleOpenEdit = (tpl: DrawingTemplate) => {
    setEditingTemplate(tpl);
    setOriginalTitle(tpl.title);
    setFormTopic(tpl.topic || 'خط النسخ');
    setFormCategory(tpl.category || 'حروف');
    setFormImageUrl(tpl.imageUrl || '');
    setFormTitle(tpl.title);
    setFormAudioText(tpl.arabicAudioText || tpl.title);
    setFormRepeatCount(Number(tpl.repeatCount) || 1);
    setFormDifficulty(tpl.difficulty || 'سهل');
    setFormHideDots(!!tpl.hideDots);
    setFormHideImage(!!tpl.hideImage);
    setFormHideAr(!!tpl.hideAr);
    setFormMaxRetries(
      typeof tpl.maxRetries === 'number' && !isNaN(tpl.maxRetries)
        ? tpl.maxRetries
        : tpl.allowRetry === false
        ? 0
        : DEFAULT_MAX_RETRIES
    );
    setFormSteps(tpl.steps || []);
    setFormStepsData(tpl.stepsData || (tpl.steps ? JSON.stringify(tpl.steps) : ''));
    setIsAddModalOpen(true);
  };

  // Open modal for adding
  const handleOpenAdd = () => {
    setEditingTemplate(null);
    setOriginalTitle('');
    setFormTopic(selectedTopic || 'خط النسخ');
    setFormCategory(selectedCategory || 'حروف');
    setFormImageUrl('');
    setFormTitle('');
    setFormAudioText('');
    setFormRepeatCount(1);
    setFormDifficulty('سهل');
    setFormHideDots(false);
    setFormHideImage(false);
    setFormHideAr(false);
    setFormMaxRetries(DEFAULT_MAX_RETRIES);
    setFormSteps([]);
    setFormStepsData('');
    setIsAddModalOpen(true);
  };

  // Save lesson (Add or Edit)
  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTopic.trim()) {
      alert('يرجى تحديد أو إدخال الموضوع');
      return;
    }
    if (!formCategory.trim()) {
      alert('يرجى تحديد أو إدخال الفئة');
      return;
    }
    if (!formTitle.trim()) {
      alert('يرجى إدخال عنوان الصورة / اسم الدرس');
      return;
    }

    const directImg = formatDirectImageUrl(formImageUrl.trim());

    const lessonData: DrawingTemplate = {
      id: editingTemplate ? editingTemplate.id : `lesson_${Date.now()}`,
      topic: formTopic.trim(),
      category: formCategory.trim(),
      imageUrl: directImg || formImageUrl.trim(),
      title: formTitle.trim(),
      arabicAudioText: formAudioText.trim() || formTitle.trim(),
      repeatCount: Number(formRepeatCount) || 1,
      difficulty: formDifficulty,
      hideDots: formHideDots,
      hideImage: formHideImage,
      hideAr: formHideAr,
      allowRetry: formMaxRetries !== 0,
      maxRetries: formMaxRetries,
      svgData: editingTemplate?.svgData || '',
      steps: formSteps,
      stepsData: formStepsData || (formSteps.length > 0 ? JSON.stringify(formSteps) : '')
    };

    let updatedList: DrawingTemplate[];
    if (editingTemplate) {
      updatedList = templates.map(t => t.id === editingTemplate.id ? lessonData : t);
    } else {
      updatedList = [lessonData, ...templates];
    }

    onUpdateTemplates(updatedList);
    sheetService.saveLocalTemplates(updatedList);

    setSelectedTopic(lessonData.topic || formTopic.trim());
    setSelectedCategory(lessonData.category || formCategory.trim());

    setIsAddModalOpen(false);

    if (sheetUrl.trim()) {
      setIsConnecting(true);
      await sheetService.saveLessonToSheet(lessonData, originalTitle);
      setIsConnecting(false);
    }

    audioService.speakArabic('تم حفظ الدرس بنجاح');
  };

  // Quick admin toggle to show/hide AR camera mode for a specific lesson
  const handleToggleLessonAr = async (tpl: DrawingTemplate) => {
    const nextTpl: DrawingTemplate = { ...tpl, hideAr: !tpl.hideAr };
    const updatedList = templates.map(t => (t.id === tpl.id ? nextTpl : t));
    onUpdateTemplates(updatedList);
    sheetService.saveLocalTemplates(updatedList);
    if (sheetUrl.trim()) {
      setIsConnecting(true);
      await sheetService.saveLessonToSheet(nextTpl, nextTpl.title);
      setIsConnecting(false);
    }
  };

  // Save updated steps from StepMakerModal
  const handleSaveStepsFromModal = async (updatedLesson: DrawingTemplate) => {
    // If the Add/Edit form is currently open, sync steps directly to form state
    if (isAddModalOpen) {
      setFormSteps(updatedLesson.steps || []);
      setFormStepsData(updatedLesson.stepsData || (updatedLesson.steps ? JSON.stringify(updatedLesson.steps) : ''));
    }

    const updatedList = templates.map(t => t.id === updatedLesson.id ? updatedLesson : t);
    onUpdateTemplates(updatedList);
    sheetService.saveLocalTemplates(updatedList);

    if (sheetUrl.trim()) {
      setIsConnecting(true);
      await sheetService.saveLessonToSheet(updatedLesson, updatedLesson.title);
      setIsConnecting(false);
    }
  };

  // Filter lessons for current topic and category
  const displayedLessons = currentTopicLessons
    .filter(t => (t.category || 'حروف').trim() === selectedCategory)
    .filter(t => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        (t.arabicAudioText && t.arabicAudioText.toLowerCase().includes(q))
      );
    });

  const previewDirectUrl = formatDirectImageUrl(formImageUrl);
  const detectedDriveId = extractDriveFileId(formImageUrl);

  return (
    <div className={embedded ? 'w-full bg-slate-950 text-slate-100 font-cairo flex flex-col rounded-3xl overflow-hidden border border-slate-800 shadow-lg' : 'min-h-screen w-full bg-slate-950 text-slate-100 font-cairo flex flex-col'}>
      {/* Top Header */}
      <header className={embedded ? 'border-b border-slate-800 bg-slate-900/95 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3' : 'h-16 border-b border-slate-800 bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between sticky top-0 z-40'}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-yellow-600 flex items-center justify-center text-slate-950 font-bold text-xl shadow-lg shadow-amber-500/20">
            ض
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
              <span>إدارة تمرين الكتابة والسبورة والواقع المعزز</span>
              <span className="text-xs font-normal px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20">
                لوحة المعلم
              </span>
            </h1>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              إدارة دروس الخط العربي، صانع خطوات الحرف، مكافآت AR، وورقتي ArabicLessons و answers 4
            </p>
          </div>
        </div>

        {/* Open / Back to Whiteboard (auto-saves any pending AR reward edits before leaving) */}
        <button
          type="button"
          onClick={() => {
            if (hasUnsavedARChanges) {
              handleSaveARRewards();
            }
            onBackToWhiteboard();
          }}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer"
        >
          <span>{hasUnsavedARChanges ? 'حفظ والانتقال لتمرين الكتابة' : embedded ? 'الانتقال لتمرين الكتابة' : 'العودة إلى السبورة'}</span>
          <ArrowRight className="w-4 h-4 rotate-180" />
        </button>
      </header>

      {/* Main Container */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 flex flex-col gap-6">

        {/* Tabs Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 gap-3">
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1">
            <button
              onClick={() => setActiveTab('lessons')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'lessons'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              <span>إدارة وتعديل الدروس ({templates.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('table')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'table'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <Table className="w-4 h-4" />
              <span>ورقة الدروس (جدول الشيت)</span>
            </button>

            <button
              onClick={() => setActiveTab('board')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'board'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>إعدادات وخلفيات السبورة</span>
            </button>

            <button
              onClick={() => setActiveTab('ar_rewards')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'ar_rewards'
                  ? 'bg-amber-500 text-slate-950 shadow-md'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-300'
              }`}
            >
              <Crown className="w-4 h-4" />
              <span>مكافآت الواقع المعزز AR</span>
            </button>
          </div>
        </div>

        {/* ======================= TAB 1: LESSONS MANAGEMENT (LIST VIEW) ======================= */}
        {activeTab === 'lessons' && (
          <div className="space-y-6">

            {/* TOPIC SELECTOR & TOOLBAR */}
            <div className="p-4 sm:p-5 bg-slate-900 rounded-2xl border border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Topic Dropdown */}
                <div className="flex items-center gap-3 flex-1">
                  <div className="flex items-center gap-2 text-amber-400 font-bold text-xs sm:text-sm shrink-0">
                    <FolderOpen className="w-4 h-4" />
                    <span>الموضوع:</span>
                  </div>
                  <select
                    value={selectedTopic}
                    onChange={(e) => setSelectedTopic(e.target.value)}
                    className="w-full max-w-xs px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-bold text-xs sm:text-sm focus:outline-hidden focus:border-amber-500 cursor-pointer"
                  >
                    {topics.map(top => (
                      <option key={top} value={top}>{top}</option>
                    ))}
                  </select>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTestConnection}
                    disabled={isConnecting || !sheetUrl.trim()}
                    title="مزامنة من الشيت"
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">مزامنة من الشيت</span>
                  </button>

                  <button
                    onClick={handleOpenAdd}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة درس جديد</span>
                  </button>
                </div>
              </div>

              {/* Category Tabs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                  <span className="text-xs text-slate-400 shrink-0 font-medium ml-1">الفئات:</span>
                  {categoriesInTopic.map(cat => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : 'bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800'
                      }`}
                    >
                      <span>{cat}</span>
                      <span className="mr-1.5 text-[10px] opacity-75">
                        ({currentTopicLessons.filter(l => (l.category || 'حروف').trim() === cat).length})
                      </span>
                    </button>
                  ))}
                </div>

                {/* Search */}
                <div className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="بحث في دروس هذه الفئة..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pr-8 pl-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* LESSONS LIST VIEW (With Crisp White Thumbnail Background for Black Calligraphy) */}
            <div className="flex flex-col gap-3">
              {displayedLessons.map((tpl) => {
                const directUrl = formatDirectImageUrl(tpl.imageUrl);
                const stepsCount = tpl.steps?.length || 0;

                return (
                  <div
                    key={tpl.id}
                    className="group p-3 sm:p-4 bg-slate-900/90 rounded-2xl border border-slate-800 hover:border-amber-500/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md"
                  >
                    {/* Right side: Thumbnail on CRISP WHITE BACKGROUND + Info (RTL) */}
                    <div className="flex items-center gap-3.5 min-w-0">
                      {/* White Background Thumbnail Box for Black Calligraphy Artwork */}
                      <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-2xl border border-slate-300 shadow-inner flex items-center justify-center p-2 shrink-0 overflow-hidden group-hover:scale-105 transition-transform">
                        {directUrl ? (
                          <img
                            src={directUrl}
                            alt={tpl.title}
                            className="max-h-full max-w-full object-contain filter drop-shadow"
                            crossOrigin="anonymous"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : tpl.svgData ? (
                          <div
                            className="w-full h-full flex items-center justify-center text-slate-950 [&>svg]:max-h-full [&>svg]:max-w-full [&>svg]:w-auto [&>svg]:h-auto"
                            dangerouslySetInnerHTML={{ __html: tpl.svgData }}
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-slate-400" />
                        )}
                      </div>

                      {/* Title & Badges */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-bold text-sm sm:text-base text-slate-100 group-hover:text-amber-400 transition-colors">
                            {tpl.title}
                          </h3>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-amber-400 font-bold border border-slate-700">
                            {tpl.difficulty || 'سهل'}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700 flex items-center gap-1">
                            <Repeat className="w-2.5 h-2.5" />
                            <span>تكرار: {tpl.repeatCount || 1}</span>
                          </span>
                          {/* Retries badge */}
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                            (tpl.maxRetries ?? DEFAULT_MAX_RETRIES) === 0
                              ? 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                              : (tpl.maxRetries ?? DEFAULT_MAX_RETRIES) < 0
                              ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30'
                              : 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                          }`}>
                            {(tpl.maxRetries ?? DEFAULT_MAX_RETRIES) === 0
                              ? 'منع الإعادة'
                              : (tpl.maxRetries ?? DEFAULT_MAX_RETRIES) < 0
                              ? 'إعادة: ∞'
                              : `إعادة: ${tpl.maxRetries ?? DEFAULT_MAX_RETRIES}`}
                          </span>
                          {/* Steps badge */}
                          {stepsCount > 0 ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/30 flex items-center gap-1">
                              <Footprints className="w-2.5 h-2.5" />
                              <span>{stepsCount} خطوات مرقمة</span>
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-400 border border-slate-700/60">
                              بدون خطوات محددة
                            </span>
                          )}
                          {tpl.hideAr && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-bold flex items-center gap-1">
                              <CameraOff className="w-2.5 h-2.5" />
                              <span>AR مخفي</span>
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-400 mt-1 truncate">
                          {tpl.arabicAudioText || 'النطق مطابق للعنوان'}
                        </p>
                      </div>
                    </div>

                    {/* Left side: Step Maker Button + Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      {/* 1. Step Maker Studio Button (صانع خطوات الحرف) */}
                      <button
                        onClick={() => setStepMakerLesson(tpl)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-bold transition-all cursor-pointer active:scale-95"
                        title="تحديد خطوات كتابة الحرف ونقاط الانطلاق وسهام الاتجاه"
                      >
                        <Footprints className="w-3.5 h-3.5" />
                        <span>صانع الخطوات ({stepsCount})</span>
                      </button>

                      {/* 2. Audio Speak */}
                      <button
                        onClick={() => audioService.speakArabic(tpl.arabicAudioText || tpl.title)}
                        title="سماع النطق الصوتي"
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-400 cursor-pointer transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>

                      {/* 2.4 Toggle AR visibility for this lesson (Admin only) */}
                      <button
                        type="button"
                        onClick={() => void handleToggleLessonAr(tpl)}
                        title={tpl.hideAr ? 'إظهار وضع AR لهذا الدرس للمشترك' : 'إخفاء وضع AR لهذا الدرس عن المشترك'}
                        className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                          tpl.hideAr
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                            : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
                        }`}
                      >
                        {tpl.hideAr ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                        <span className="hidden md:inline">{tpl.hideAr ? 'AR مخفي' : 'AR ظاهر'}</span>
                      </button>

                      {/* 2.5 Preview Lesson */}
                      {onPreviewLesson && (
                        <button
                          onClick={() => onPreviewLesson(tpl)}
                          title="معاينة هذا الدرس"
                          className="p-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/30 cursor-pointer transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      )}

                      {/* 3. Edit */}
                      <button
                        onClick={() => handleOpenEdit(tpl)}
                        title="تعديل بيانات الدرس"
                        className="p-2 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 cursor-pointer transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {/* 4. Delete */}
                      <button
                        onClick={() => handleDeleteLesson(tpl)}
                        title="حذف الدرس"
                        className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500 hover:text-white text-rose-400 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {displayedLessons.length === 0 && (
              <div className="p-12 text-center text-slate-400 bg-slate-900/50 rounded-2xl border border-slate-800 space-y-3">
                <BookOpen className="w-8 h-8 mx-auto text-slate-500" />
                <p className="text-sm font-bold text-slate-300">
                  لا توجد دروس مسجلة في الفئة &quot;{selectedCategory}&quot; ضمن موضوع &quot;{selectedTopic}&quot;
                </p>
                <p className="text-xs text-slate-500">
                  اضغط على زر &quot;إضافة درس جديد&quot; بالأعلى لبدء تسجيل أول درس.
                </p>
              </div>
            )}

          </div>
        )}

        {/* ======================= TAB 2: SHEET LESSONS TABLE VIEW (ورقة الدروس) ======================= */}
        {activeTab === 'table' && (
          <div className="space-y-4">
            <div className="p-4 sm:p-5 bg-slate-900 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm sm:text-base text-amber-400 flex items-center gap-2">
                  <Table className="w-5 h-5" />
                  <span>جدول ورقة الدروس المسجلة في Google Sheets</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  عرض شامل لكافة الدروس عبر ورقة ArabicLessons الأفقية ({templates.length} درس مسجل)
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleTestConnection}
                  disabled={isConnecting || !sheetUrl.trim()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isConnecting ? 'animate-spin' : ''}`} />
                  <span>تحديث الجدول</span>
                </button>

                <button
                  onClick={handleSyncAllToSheet}
                  disabled={isConnecting || !sheetUrl.trim()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 text-xs font-bold cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ ومزامنة الشيت</span>
                </button>
              </div>
            </div>

            {/* Responsive Table */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-950 border-b border-slate-800 text-slate-300 font-bold">
                    <tr>
                      <th className="p-3.5">#</th>
                      <th className="p-3.5">الموضوع (A)</th>
                      <th className="p-3.5">الفئة (B)</th>
                      <th className="p-3.5">الصورة (C)</th>
                      <th className="p-3.5">عنوان الدرس (D)</th>
                      <th className="p-3.5">نص القراءة الآلية (E)</th>
                      <th className="p-3.5">التكرار (F)</th>
                      <th className="p-3.5">المستوى (G)</th>
                      <th className="p-3.5">خطوات الحرف</th>
                      <th className="p-3.5 text-center">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {templates.map((l, idx) => {
                      const directUrl = formatDirectImageUrl(l.imageUrl);
                      const stepsCount = l.steps?.length || 0;
                      return (
                        <tr key={l.id || idx} className="hover:bg-slate-850/60 transition-colors">
                          <td className="p-3.5 text-slate-400 font-mono">{idx + 1}</td>
                          <td className="p-3.5 font-bold text-amber-400">{l.topic || 'خط النسخ'}</td>
                          <td className="p-3.5 text-slate-200">
                            <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px]">
                              {l.category || 'حروف'}
                            </span>
                          </td>
                          <td className="p-3.5">
                            {/* Crisp White Thumbnail in Table */}
                            <div className="w-12 h-12 bg-white rounded-xl border border-slate-300 shadow-inner flex items-center justify-center p-1 overflow-hidden">
                              {directUrl ? (
                                <img
                                  src={directUrl}
                                  alt={l.title}
                                  className="max-h-full max-w-full object-contain filter drop-shadow"
                                  crossOrigin="anonymous"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display = 'none';
                                  }}
                                />
                              ) : (
                                <ImageIcon className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                          </td>
                          <td className="p-3.5 font-bold text-slate-100">{l.title}</td>
                          <td className="p-3.5 text-slate-400 max-w-[180px] truncate">
                            {l.arabicAudioText || l.title}
                          </td>
                          <td className="p-3.5 font-mono text-amber-400">{l.repeatCount || 1}</td>
                          <td className="p-3.5">
                            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-bold text-[10px]">
                              {l.difficulty || 'سهل'}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <button
                              onClick={() => setStepMakerLesson(l)}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 text-[11px] font-bold cursor-pointer"
                            >
                              <Footprints className="w-3 h-3" />
                              <span>{stepsCount > 0 ? `${stepsCount} خطوات` : 'إضافة خطوات'}</span>
                            </button>
                          </td>
                          <td className="p-3.5">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleToggleLessonAr(l)}
                                title={l.hideAr ? 'إظهار وضع AR للمشترك' : 'إخفاء وضع AR عن المشترك'}
                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                  l.hideAr
                                    ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/30'
                                    : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
                                }`}
                              >
                                {l.hideAr ? <CameraOff className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                              </button>
                              {onPreviewLesson && (
                                <button
                                  onClick={() => onPreviewLesson(l)}
                                  className="p-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 border border-emerald-500/30 cursor-pointer"
                                  title="معاينة هذا الدرس"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenEdit(l)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-300 cursor-pointer"
                                title="تعديل"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteLesson(l)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500 hover:text-white text-rose-400 cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ======================= TAB 3: WHITEBOARD SETTINGS & BACKGROUNDS ======================= */}
        {activeTab === 'board' && (
          <div className="space-y-6">
            
            {/* Header Card */}
            <div className="p-5 sm:p-6 bg-slate-900/90 rounded-2xl border border-slate-800 shadow-xl space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-100">
                    إعدادات وخلفيات السبورة الافتراضية
                  </h3>
                  <p className="text-xs text-slate-400">
                    تخصيص نوع خلفية السبورة، ولون خطوط الشف الدليلية، ومستوى الشفافية أثناء تدريب الطلاب.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* Left Column: Board Settings Controls */}
              <div className="space-y-5">
                
                {/* 1. Background Style Selection */}
                <div className="p-5 bg-slate-900 rounded-2xl border border-slate-800 space-y-3.5">
                  <label className="block text-xs sm:text-sm font-bold text-amber-400">
                    ١. نوع وخلفية السبورة:
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    
                    {/* سبورة بيضاء */}
                    <button
                      type="button"
                      onClick={() => onSelectBoardStyle && onSelectBoardStyle('white')}
                      className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-3 transition-all cursor-pointer ${
                        boardStyle === 'white'
                          ? 'bg-slate-100 text-slate-950 border-white shadow-lg ring-2 ring-amber-400'
                          : 'bg-slate-950/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-lg bg-white border border-slate-400 shrink-0 shadow-xs" />
                      <div className="text-right">
                        <div>سبورة بيضاء</div>
                        <div className="text-[10px] opacity-75 font-normal">افتراضية صافية</div>
                      </div>
                    </button>

                    {/* سبورة داكنة */}
                    <button
                      type="button"
                      onClick={() => onSelectBoardStyle && onSelectBoardStyle('dark')}
                      className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-3 transition-all cursor-pointer ${
                        boardStyle === 'dark'
                          ? 'bg-slate-950 text-amber-400 border-amber-400 shadow-lg ring-2 ring-amber-400'
                          : 'bg-slate-950/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-lg bg-slate-950 border border-slate-700 shrink-0 shadow-xs" />
                      <div className="text-right">
                        <div>سبورة داكنة</div>
                        <div className="text-[10px] opacity-75 font-normal">حبر ذهبي وأبيض</div>
                      </div>
                    </button>

                    {/* سبورة خضراء */}
                    <button
                      type="button"
                      onClick={() => onSelectBoardStyle && onSelectBoardStyle('green')}
                      className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-3 transition-all cursor-pointer ${
                        boardStyle === 'green'
                          ? 'bg-emerald-950 text-emerald-300 border-emerald-400 shadow-lg ring-2 ring-emerald-400'
                          : 'bg-slate-950/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-lg bg-emerald-900 border border-emerald-600 shrink-0 shadow-xs" />
                      <div className="text-right">
                        <div>سبورة خضراء</div>
                        <div className="text-[10px] opacity-75 font-normal">لوح مدرسي تقليدي</div>
                      </div>
                    </button>

                    {/* ميزان الخط */}
                    <button
                      type="button"
                      onClick={() => onSelectBoardStyle && onSelectBoardStyle('grid')}
                      className={`p-3.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-3 transition-all cursor-pointer ${
                        boardStyle === 'grid'
                          ? 'bg-amber-100 text-amber-950 border-amber-500 shadow-lg ring-2 ring-amber-400'
                          : 'bg-slate-950/80 hover:bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-lg bg-amber-50 border border-amber-300 flex items-center justify-center text-xs text-amber-800 font-mono shrink-0 shadow-xs font-bold">#</span>
                      <div className="text-right">
                        <div>ميزان الخط والشبكة</div>
                        <div className="text-[10px] opacity-75 font-normal">خطوط شبكية مساعدة</div>
                      </div>
                    </button>

                  </div>
                </div>

                {/* 2. Guide Color */}
                <div className="p-5 bg-slate-900 rounded-2xl border border-slate-800 space-y-3.5">
                  <label className="block text-xs sm:text-sm font-bold text-amber-400">
                    ٢. لون الخط الدليلي للنموذج (للشف والتوجيه):
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {GUIDE_COLORS.map(g => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => onSelectGuideColor && onSelectGuideColor(g.id)}
                        className={`p-3 rounded-xl flex items-center gap-2.5 transition-all cursor-pointer border ${
                          guideColor === g.id
                            ? 'border-amber-400 bg-slate-800 shadow-md ring-2 ring-amber-400/50'
                            : 'border-slate-800 bg-slate-950 hover:bg-slate-800/60'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-slate-700 shadow-xs"
                          style={{ backgroundColor: g.hex }}
                        />
                        <span className="text-xs font-bold text-slate-200">{g.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Template Tracing Opacity */}
                <div className="p-5 bg-slate-900 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs sm:text-sm font-bold text-amber-400">
                      ٣. شفافية نموذج الشف والتتبع:
                    </label>
                    <span className="font-mono font-bold text-amber-400 text-xs px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20">
                      {Math.round(templateOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="0.8"
                    step="0.05"
                    value={templateOpacity}
                    onChange={(e) => onChangeTemplateOpacity && onChangeTemplateOpacity(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer h-2.5 bg-slate-950 rounded-lg"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>خفيف جداً (10% - للطلاب المتقدمين)</span>
                    <span>واضح جداً (80% - للمبتدئين)</span>
                  </div>
                </div>

                {/* 4. AR Composite Photo Privacy Toggle */}
                <div className="p-5 bg-slate-900 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                        <Camera className="w-4 h-4" />
                      </div>
                      <div>
                        <label className="block text-xs sm:text-sm font-bold text-amber-400">
                          ٤. حفظ لقطة الكاميرا والتاج في الواقع المعزز
                        </label>
                        <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                          عند تسجيل الإجابة بالواقع المعزز، يتم دمج صورة الكاميرا والتاج الملكي ونجوم التميز مع الرسمة (أو إخفاؤها للخصوصية).
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleSaveArCameraPhoto && onToggleSaveArCameraPhoto(!saveArCameraPhoto)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer shrink-0 ${
                        saveArCameraPhoto
                          ? 'bg-emerald-600 text-white border-emerald-400 shadow-md'
                          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                      }`}
                    >
                      {saveArCameraPhoto ? 'مفعّل ✓' : 'مغلق (الخط فقط)'}
                    </button>
                  </div>
                </div>

              </div>

              {/* Right Column: Live Interactive Preview */}
              <div className="p-5 bg-slate-900 rounded-2xl border border-slate-800 flex flex-col justify-between gap-4">
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-slate-200 mb-2 flex items-center gap-2">
                    <span>معاينة حية لشكل السبورة والخط</span>
                  </h4>
                  <p className="text-xs text-slate-400 mb-4">
                    هكذا ستظهر السبورة مع النموذج أثناء التدريب للطلاب:
                  </p>

                  <div
                    className={`w-full h-64 rounded-2xl border flex flex-col items-center justify-center p-4 relative overflow-hidden transition-all shadow-inner ${
                      boardStyle === 'white'
                        ? 'bg-slate-50 border-slate-300 text-slate-950'
                        : boardStyle === 'dark'
                        ? 'bg-slate-950 border-slate-800 text-slate-100'
                        : boardStyle === 'green'
                        ? 'bg-emerald-950 border-emerald-800 text-emerald-100'
                        : 'bg-[#faf8f5] border-amber-200 text-amber-950'
                    }`}
                  >
                    {/* Grid Pattern if grid selected */}
                    {boardStyle === 'grid' && (
                      <div
                        className="absolute inset-0 opacity-40 pointer-events-none"
                        style={{
                          backgroundImage: 'linear-gradient(#f59e0b 1px, transparent 1px), linear-gradient(90deg, #f59e0b 1px, transparent 1px)',
                          backgroundSize: '24px 24px'
                        }}
                      />
                    )}

                    {/* Simulated Template Guide */}
                    <div
                      className="font-serif text-7xl font-bold tracking-wider select-none transition-all duration-300"
                      style={{
                        opacity: templateOpacity,
                        color: GUIDE_COLORS.find(g => g.id === guideColor)?.hex || '#f59e0b'
                      }}
                    >
                      خط
                    </div>

                    <div className="mt-4 text-xs font-mono font-bold px-3 py-1 rounded-full bg-slate-900/80 text-amber-400 border border-slate-700 z-10">
                      خلفية: {boardStyle} • لون الدليل: {guideColor} • شفافية: {Math.round(templateOpacity * 100)}%
                    </div>
                  </div>
                </div>

                {/* Back to Whiteboard Action */}
                <button
                  type="button"
                  onClick={onBackToWhiteboard}
                  className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4 rotate-180" />
                  <span>تطبيق الإعدادات والعودة إلى السبورة</span>
                </button>
              </div>

            </div>

            {/* 4. Info Card: Three-Level Evaluation Logic */}
            <div className="p-5 sm:p-6 bg-slate-900/90 rounded-2xl border border-amber-500/25 shadow-xl space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Info className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-sm sm:text-base text-amber-400">
                    منطق التقييم في المستويات الثلاثة
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    تُحدد هذه القواعد تلقائياً حسب مستوى الدرس المختار عند التقييم والانتقال بين الخطوات.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-xs">
                {/* سهل */}
                <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/25 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-emerald-400">سهل</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold">
                      توجيهي مرن
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    يلتزم بنقطتي البداية والنهاية مع السماح بالانتقال للخطوة التالية حتى لو خرج القلم عن المسار (مع تنبيه إرشادي وتعديل الدرجة النهائية).
                  </p>
                </div>

                {/* متوسط */}
                <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/25 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-amber-400">متوسط</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold">
                      التزام بالمسار
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    يشترط نقطتي البداية والنهاية مع الالتزام المستمر بمسار الحرف دون انقطاع.
                  </p>
                </div>

                {/* متقدم */}
                <div className="p-4 rounded-2xl bg-rose-500/5 border border-rose-500/25 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-rose-400">متقدم</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30 font-bold">
                      إتقان كامل
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    يشترط البداية والنهاية + الالتزام بالمسار + تغطية سُمك الحرف بنسبة 75% على الأقل قبل إنهاء التمرين.
                  </p>
                </div>
              </div>
            </div>

          </div>
        )}

        {/* ======================= TAB 4B: AR HEAD REWARDS STUDIO (مكافآت الواقع المعزز AR) ======================= */}
        {activeTab === 'ar_rewards' && (
          <div className="space-y-6">
            {/* Header Card */}
            <div className="p-5 sm:p-6 bg-slate-900/90 rounded-2xl border border-slate-800 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Crown className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-100 flex flex-wrap items-center gap-2">
                    <span>إعدادات جوائز وصور الرأس في الواقع المعزز (AR)</span>
                    {hasUnsavedARChanges && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        تغييرات بانتظار الحفظ
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                    خصّص صور الإكسسوارات (تاج، عمامة، إكليل، قبعة، أو صورة PNG شفافة من جهازك) التي تظهر فوق رأس الطالب حسب درجته وتُحفظ مع صورته.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isSyncingARCloud}
                  onClick={() => {
                    void handleSaveARRewards();
                  }}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                    hasUnsavedARChanges
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 ring-2 ring-emerald-300/60 animate-pulse'
                      : 'bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40'
                  }`}
                >
                  {isSyncingARCloud ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{isSyncingARCloud ? 'جاري الحفظ والمزامنة...' : 'حفظ ومزامنة مع الشيت'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingARCloud}
                  onClick={handleFetchARRewardsFromSheet}
                  title="جلب إعدادات المكافآت المحفوظة في Google Sheets"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingARCloud ? 'animate-spin' : ''}`} />
                  <span>جلب من الشيت</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyARShareLink}
                  title="نسخ رابط يحتوي على إعدادات المكافآت لمشاركته فوراً مع أي جهاز آخر"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/35 text-xs font-bold cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>نسخ رابط المشاركة</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingARCloud}
                  onClick={() => {
                    const defaults = getDefaultARRewards();
                    const defaultIntro = getDefaultARIntroReward();
                    setDraftARRewards(defaults);
                    setDraftARIntro(defaultIntro);
                    void handleSaveARRewards(defaults, defaultIntro);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الافتراضي</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddRewardTier}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-md cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة مستوى جديد</span>
                </button>
              </div>
            </div>

            {arSaveNotice && (
              <div
                className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-lg animate-in fade-in duration-150 ${
                  arSaveNotice.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : arSaveNotice.type === 'warning'
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                }`}
              >
                <div className="flex items-start gap-2">
                  {arSaveNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                  ) : (
                    <AlertCircle className={`w-4 h-4 shrink-0 mt-0.5 ${arSaveNotice.type === 'warning' ? 'text-amber-400' : 'text-rose-400'}`} />
                  )}
                  <span className="leading-relaxed">{arSaveNotice.text}</span>
                </div>
                {arSaveNotice.needsScriptUpdate && (
                  <span className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold text-xs">
                    تحديث الكود من تبويب «إعدادات ربط Google Sheets» الرئيسي 📄
                  </span>
                )}
              </div>
            )}

            {/* Dedicated Entrance Head Image Card (Before Results / Independent of Score) */}
            <div
              className={`p-5 rounded-2xl border transition-all shadow-lg ${
                draftARIntro.enabled
                  ? 'bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/30 border-sky-500/40'
                  : 'bg-slate-900/50 border-slate-800 opacity-75'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 font-bold text-xs">
                    بداية الدخول
                  </span>
                  <div>
                    <div className="font-bold text-sm text-white">صورة بداية الدخول في الواقع المعزز (قبل ظهور الدرجات)</div>
                    <div className="text-[11px] text-slate-400">
                      تظهر تلقائياً عند دخول الطالب للواقع المعزز، وتختفي عند ظهور النتيجة لتُعرض صورة الدرجة بدلاً منها.
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onPreviewARReward && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await handleSaveARRewards(normalizeTiers(draftARRewards), draftARIntro);
                        if (ok) {
                          onPreviewARReward({ ...draftARIntro, id: AR_INTRO_ID, enabled: true });
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>معاينة البداية في AR ✨</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleUpdateTier(AR_INTRO_ID, t => ({ ...t, enabled: !t.enabled }))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                      draftARIntro.enabled
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {draftARIntro.enabled ? 'مفعّلة عند الدخول ✓' : 'معطّلة'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                {/* Mini Head Placement Preview */}
                <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-950 border border-slate-800 relative h-56 overflow-hidden">
                  <span className="absolute top-2 right-2.5 text-[10px] font-bold text-sky-300 bg-slate-900/90 px-2 py-0.5 rounded border border-sky-500/30">
                    معاينة بداية الدخول
                  </span>

                  <div className="relative mt-14 flex flex-col items-center">
                    <div
                      className="absolute flex flex-col items-center pointer-events-none transition-all duration-150"
                      style={{
                        width: `${Math.round(76 * draftARIntro.scaleRatio)}px`,
                        top: `${Math.round(draftARIntro.offsetYRatio * 52 - 36)}px`,
                      }}
                    >
                      {draftARIntro.title.trim() && (
                        <span className="mb-1 px-2 py-0.5 rounded-md bg-slate-900/95 border border-sky-400 text-sky-200 font-bold text-[10px] whitespace-nowrap shadow">
                          {draftARIntro.title}
                        </span>
                      )}
                      {draftARIntro.imageUrl ? (
                        <img
                          src={formatDirectImageUrl(draftARIntro.imageUrl) || draftARIntro.imageUrl}
                          alt={draftARIntro.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-auto max-h-24 object-contain drop-shadow-[0_2px_10px_rgba(56,189,248,0.45)]"
                        />
                      ) : null}
                    </div>

                    <div className="w-[76px] h-[90px] rounded-full bg-gradient-to-b from-slate-700 to-slate-800 border-2 border-slate-600 flex flex-col items-center justify-center shadow-inner">
                      <div className="flex gap-3 mb-2">
                        <span className="w-2 h-2 rounded-full bg-slate-400" />
                        <span className="w-2 h-2 rounded-full bg-slate-400" />
                      </div>
                      <div className="w-6 h-2.5 border-b-2 border-slate-400 rounded-b-full" />
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="lg:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-12">
                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                        العنوان الترحيبي الظاهر فوق الرأس قبل النتيجة (أو اتركه فارغاً للصورة فقط):
                      </label>
                      <input
                        type="text"
                        value={draftARIntro.title}
                        onChange={(e) => handleUpdateTier(AR_INTRO_ID, t => ({ ...t, title: e.target.value }))}
                        placeholder="مثلاً: 🌟 مستعد للكتابة بالواقع المعزز ✨"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-hidden focus:border-sky-400"
                      />
                    </div>
                  </div>

                  {/* Built-in Presets + Custom URL (Drive) + Upload to Drive */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-sky-300">
                        صورة بداية الدخول (تصميم جاهز أو رابط قوقل درايف أو رفع من الجهاز):
                      </label>
                      <label className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer ${uploadingTierId === AR_INTRO_ID ? 'opacity-70 pointer-events-none' : ''}`}>
                        {uploadingTierId === AR_INTRO_ID ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>{uploadingTierId === AR_INTRO_ID ? 'جاري الرفع لقوقل درايف...' : 'رفع صورة لقوقل درايف'}</span>
                        <input
                          type="file"
                          accept="image/png,image/webp,image/svg+xml,image/*"
                          className="hidden"
                          disabled={uploadingTierId === AR_INTRO_ID}
                          onChange={(e) => {
                            handleUploadRewardImage(AR_INTRO_ID, e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-950/85 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-bold text-slate-300">
                          رابط الصورة (يقبل روابط Google Drive أو رابط مباشر PNG):
                        </label>
                        {!draftARIntro.presetId && extractDriveFileId(draftARIntro.imageUrl) && (
                          <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>رابط Google Drive جاهز ✓</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          dir="ltr"
                          value={draftARIntro.presetId ? '' : (draftARIntro.imageUrl.startsWith('data:image/') ? '' : draftARIntro.imageUrl)}
                          onChange={(e) => {
                            const rawVal = e.target.value;
                            if (!rawVal.trim()) {
                              const fallbackPreset = AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0];
                              handleUpdateTier(AR_INTRO_ID, t => ({
                                ...t,
                                presetId: fallbackPreset.id,
                                imageUrl: fallbackPreset.imageUrl,
                              }));
                            } else {
                              const converted = formatDirectImageUrl(rawVal.trim()) || rawVal.trim();
                              handleUpdateTier(AR_INTRO_ID, t => ({
                                ...t,
                                presetId: undefined,
                                imageUrl: converted,
                              }));
                            }
                          }}
                          placeholder={
                            draftARIntro.presetId
                              ? 'مختار من التصاميم الجاهزة — أو الصق هنا رابط قوقل درايف...'
                              : draftARIntro.imageUrl.startsWith('data:image/')
                              ? 'صورة مرفوعة محلياً — أو الصق رابط قوقل درايف هنا'
                              : 'https://drive.google.com/file/d/.../view'
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-sky-300 placeholder-slate-500 focus:outline-hidden focus:border-sky-400"
                        />
                        {!draftARIntro.presetId && draftARIntro.imageUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              const fallbackPreset = AR_REWARD_PRESETS[4] || AR_REWARD_PRESETS[0];
                              handleUpdateTier(AR_INTRO_ID, t => ({
                                ...t,
                                presetId: fallbackPreset.id,
                                imageUrl: fallbackPreset.imageUrl,
                              }));
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold shrink-0 cursor-pointer"
                          >
                            مسح
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {AR_REWARD_PRESETS.map(preset => {
                        const selected = draftARIntro.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              handleUpdateTier(AR_INTRO_ID, t => ({
                                ...t,
                                presetId: preset.id,
                                imageUrl: preset.imageUrl,
                                scaleRatio: preset.defaultScaleRatio,
                                offsetYRatio: preset.defaultOffsetYRatio,
                              }))
                            }
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-2 cursor-pointer transition-all ${
                              selected
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200 ring-1 ring-sky-400/50'
                                : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <img src={preset.imageUrl} alt={preset.name} className="w-6 h-5 object-contain" />
                            <span>{preset.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Scale & Offset Sliders */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-300">حجم الصورة نسبةً للرأس:</span>
                        <span className="font-mono font-bold text-amber-400">
                          {Math.round(draftARIntro.scaleRatio * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.7}
                        max={2.2}
                        step={0.05}
                        value={draftARIntro.scaleRatio}
                        onChange={(e) =>
                          handleUpdateTier(AR_INTRO_ID, t => ({ ...t, scaleRatio: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-300">الإزاحة أعلى / أسفل الرأس:</span>
                        <span className="font-mono font-bold text-sky-400">
                          {draftARIntro.offsetYRatio > 0 ? `+${draftARIntro.offsetYRatio.toFixed(2)}` : draftARIntro.offsetYRatio.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-0.95}
                        max={0.45}
                        step={0.05}
                        value={draftARIntro.offsetYRatio}
                        onChange={(e) =>
                          handleUpdateTier(AR_INTRO_ID, t => ({ ...t, offsetYRatio: Number(e.target.value) }))
                        }
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Tiers Editor Cards Header */}
            <div className="flex items-center justify-between pt-2">
              <h4 className="text-xs sm:text-sm font-bold text-amber-300 flex items-center gap-2">
                <Crown className="w-4 h-4" />
                <span>صور المكافآت المرتبطة بالدرجات (تظهر وتبدّل صورة البداية فور ظهور النتيجة)</span>
              </h4>
            </div>

            {/* Tiers Editor Cards */}
            <div className="space-y-5">
              {draftARRewards.map((tier, idx) => (
                <div
                  key={tier.id}
                  className={`p-5 rounded-2xl border transition-all shadow-lg ${
                    tier.enabled
                      ? 'bg-slate-900/95 border-amber-500/30'
                      : 'bg-slate-900/50 border-slate-800 opacity-75'
                  }`}
                >
                  {/* Card Top Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 font-mono font-bold text-xs flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-sm text-white">{tier.title || 'مستوى مكافأة'}</span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-bold text-xs">
                        {tier.minScore}% – {tier.maxScore}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {onPreviewARReward && (
                        <button
                          type="button"
                          onClick={async () => {
                            const normalizedList = normalizeTiers(draftARRewards);
                            const ok = await handleSaveARRewards(normalizedList);
                            if (ok) {
                              const targetTier = normalizedList.find(t => t.id === tier.id) || tier;
                              onPreviewARReward({ ...targetTier, enabled: true });
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 flex items-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>معاينة في AR 👑</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleUpdateTier(tier.id, t => ({ ...t, enabled: !t.enabled }))}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                          tier.enabled
                            ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-slate-800 border-slate-700 text-slate-400'
                        }`}
                      >
                        {tier.enabled ? 'مفعّل ✓' : 'معطّل'}
                      </button>

                      {draftARRewards.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRewardTier(tier.id)}
                          title="حذف هذا المستوى"
                          className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500 text-rose-400 hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Card Content Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                    {/* Live Mini Head Placement Preview */}
                    <div className="lg:col-span-4 flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-950 border border-slate-800 relative h-56 overflow-hidden">
                      <span className="absolute top-2 right-2.5 text-[10px] font-bold text-slate-400 bg-slate-900/90 px-2 py-0.5 rounded border border-slate-800">
                        معاينة موضع الرأس
                      </span>

                      {/* Simulated Head Anchor Box */}
                      <div className="relative mt-14 flex flex-col items-center">
                        {/* Accessory Overlay positioned by scaleRatio and offsetYRatio */}
                        <div
                          className="absolute flex flex-col items-center pointer-events-none transition-all duration-150"
                          style={{
                            width: `${Math.round(76 * tier.scaleRatio)}px`,
                            top: `${Math.round(tier.offsetYRatio * 52 - 36)}px`,
                          }}
                        >
                          {tier.title.trim() && (
                            <span className="mb-1 px-2 py-0.5 rounded-md bg-slate-900/95 border border-amber-500 text-amber-300 font-bold text-[10px] whitespace-nowrap shadow">
                              {tier.title}
                            </span>
                          )}
                          {tier.imageUrl ? (
                            <img
                              src={formatDirectImageUrl(tier.imageUrl) || tier.imageUrl}
                              alt={tier.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-auto max-h-24 object-contain drop-shadow-[0_2px_10px_rgba(251,191,36,0.5)]"
                            />
                          ) : null}
                        </div>

                        {/* Silhouette Student Head */}
                        <div className="w-[76px] h-[90px] rounded-full bg-gradient-to-b from-slate-700 to-slate-800 border-2 border-slate-600 flex flex-col items-center justify-center shadow-inner">
                          <div className="flex gap-3 mb-2">
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                          </div>
                          <div className="w-6 h-2.5 border-b-2 border-slate-400 rounded-b-full" />
                        </div>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="lg:col-span-8 space-y-4">
                      {/* Title + Score Min/Max */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-bold text-amber-400 mb-1">
                            العنوان الظاهر فوق الرأس:
                          </label>
                          <input
                            type="text"
                            value={tier.title}
                            onChange={(e) => handleUpdateTier(tier.id, t => ({ ...t, title: e.target.value }))}
                            placeholder="مثلاً: 👑 بطل الخط العربي 🌟"
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-white focus:outline-hidden focus:border-amber-500"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-300 mb-1">
                            من درجة (%):
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={tier.minScore}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              handleUpdateTier(tier.id, t => ({ ...t, minScore: val }));
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-emerald-400 focus:outline-hidden focus:border-amber-500"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-bold text-slate-300 mb-1">
                            إلى درجة (%):
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={tier.maxScore}
                            onChange={(e) => {
                              const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              handleUpdateTier(tier.id, t => ({ ...t, maxScore: val }));
                            }}
                            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono font-bold text-sky-400 focus:outline-hidden focus:border-amber-500"
                          />
                        </div>
                      </div>

                      {/* Built-in Presets + Custom Image URL (Google Drive) + Direct Upload to Drive */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-amber-400">
                            اختر تصميماً جاهزاً أو ضع رابط صورة / ارفعها لقوقل درايف:
                          </label>
                          <label className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer ${uploadingTierId === tier.id ? 'opacity-70 pointer-events-none' : ''}`}>
                            {uploadingTierId === tier.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>{uploadingTierId === tier.id ? 'جاري الرفع لقوقل درايف...' : 'رفع صورة لقوقل درايف'}</span>
                            <input
                              type="file"
                              accept="image/png,image/webp,image/svg+xml,image/*"
                              className="hidden"
                              disabled={uploadingTierId === tier.id}
                              onChange={(e) => {
                                handleUploadRewardImage(tier.id, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>

                        {/* Image URL Field (Accepts Google Drive share links or direct image URLs) */}
                        <div className="p-2.5 rounded-xl bg-slate-950/85 border border-slate-800 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[11px] font-bold text-slate-300">
                              رابط الصورة (يقبل روابط Google Drive أو رابط مباشر PNG):
                            </label>
                            {!tier.presetId && extractDriveFileId(tier.imageUrl) && (
                              <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>رابط Google Drive جاهز ✓</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              type="url"
                              dir="ltr"
                              value={tier.presetId ? '' : (tier.imageUrl.startsWith('data:image/') ? '' : tier.imageUrl)}
                              onChange={(e) => {
                                const rawVal = e.target.value;
                                if (!rawVal.trim()) {
                                  const fallbackPreset = AR_REWARD_PRESETS[0];
                                  handleUpdateTier(tier.id, t => ({
                                    ...t,
                                    presetId: fallbackPreset.id,
                                    imageUrl: fallbackPreset.imageUrl,
                                  }));
                                } else {
                                  const converted = formatDirectImageUrl(rawVal.trim()) || rawVal.trim();
                                  handleUpdateTier(tier.id, t => ({
                                    ...t,
                                    presetId: undefined,
                                    imageUrl: converted,
                                  }));
                                }
                              }}
                              placeholder={
                                tier.presetId
                                  ? 'مختار من التصاميم الجاهزة بالأسفل — أو الصق هنا رابط قوقل درايف...'
                                  : tier.imageUrl.startsWith('data:image/')
                                  ? 'صورة مرفوعة محلياً (اضغط حفظ لرفعها، أو الصق رابط قوقل درايف هنا)'
                                  : 'https://drive.google.com/file/d/.../view'
                              }
                              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-mono text-sky-300 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
                            />
                            {!tier.presetId && tier.imageUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  const fallbackPreset = AR_REWARD_PRESETS[0];
                                  handleUpdateTier(tier.id, t => ({
                                    ...t,
                                    presetId: fallbackPreset.id,
                                    imageUrl: fallbackPreset.imageUrl,
                                  }));
                                }}
                                title="مسح الرابط والعودة لتصميم جاهز"
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold shrink-0 cursor-pointer"
                              >
                                مسح
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {AR_REWARD_PRESETS.map(preset => {
                            const selected = tier.presetId === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateTier(tier.id, t => ({
                                    ...t,
                                    presetId: preset.id,
                                    imageUrl: preset.imageUrl,
                                    scaleRatio: preset.defaultScaleRatio,
                                    offsetYRatio: preset.defaultOffsetYRatio,
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-2 cursor-pointer transition-all ${
                                  selected
                                    ? 'bg-amber-500/20 border-amber-400 text-amber-300 ring-1 ring-amber-400/50'
                                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                                }`}
                              >
                                <img src={preset.imageUrl} alt={preset.name} className="w-6 h-5 object-contain" />
                                <span>{preset.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Scale & Vertical Offset Sliders */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-300">حجم الصورة نسبةً للرأس:</span>
                            <span className="font-mono font-bold text-amber-400">
                              {Math.round(tier.scaleRatio * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.7}
                            max={2.2}
                            step={0.05}
                            value={tier.scaleRatio}
                            onChange={(e) =>
                              handleUpdateTier(tier.id, t => ({ ...t, scaleRatio: Number(e.target.value) }))
                            }
                            className="w-full accent-amber-500 cursor-pointer"
                          />
                        </div>

                        <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-300">الإزاحة أعلى / أسفل الرأس:</span>
                            <span className="font-mono font-bold text-sky-400">
                              {tier.offsetYRatio > 0 ? `+${tier.offsetYRatio.toFixed(2)}` : tier.offsetYRatio.toFixed(2)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-0.95}
                            max={0.45}
                            step={0.05}
                            value={tier.offsetYRatio}
                            onChange={(e) =>
                              handleUpdateTier(tier.id, t => ({ ...t, offsetYRatio: Number(e.target.value) }))
                            }
                            className="w-full accent-sky-400 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom Save Action Footer */}
            <div className="p-4 bg-slate-900/95 rounded-2xl border border-slate-800 shadow-xl flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-400">
                {hasUnsavedARChanges
                  ? 'لديك تعديلات غير محفوظة — اضغط «حفظ الإعدادات» لتطبيقها في الواقع المعزز.'
                  : 'جميع إعدادات مستويات المكافآت محفوظة وجاهزة للتطبيق في الواقع المعزز.'}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={isSyncingARCloud}
                  onClick={() => {
                    void handleSaveARRewards();
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                >
                  {isSyncingARCloud ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>{isSyncingARCloud ? 'جاري الحفظ والمزامنة...' : 'حفظ ومزامنة مع الشيت'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSyncingARCloud}
                  onClick={async () => {
                    if (await handleSaveARRewards()) {
                      onBackToWhiteboard();
                    }
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-60"
                >
                  <ArrowRight className="w-4 h-4 rotate-180" />
                  <span>حفظ والعودة للسبورة</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>

      {/* ======================= ADD / EDIT MODAL ======================= */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false);
          }}
        >
          <div className="relative w-full max-w-xl bg-slate-900 border border-slate-700/80 rounded-3xl shadow-2xl text-slate-100 max-h-[86dvh] flex flex-col overflow-hidden">
            {/* Sticky Header */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-800 bg-slate-900/95 flex items-center justify-between gap-3">
              <h2 className="text-base sm:text-lg font-bold text-amber-400 flex items-center gap-2">
                <Edit3 className="w-5 h-5" />
                <span>{editingTemplate ? 'تعديل بيانات الدرس' : 'إضافة درس خط عربي جديد'}</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveLesson} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs sm:text-sm">
              {/* Scrollable Form Body */}
              <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
              
              {/* 1. Topic input */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  ١. الموضوع (العامود A) *:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={formTopic}
                    onChange={(e) => setFormTopic(e.target.value)}
                    placeholder="مثال: خط النسخ، خط الرقعة، أساسيات الخط"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500"
                  />
                  {topics.length > 0 && (
                    <select
                      onChange={(e) => {
                        if (e.target.value) setFormTopic(e.target.value);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer shrink-0"
                    >
                      <option value="">اختيار مسجل...</option>
                      {topics.map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* 2. Category input */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  ٢. الفئة (العامود B) *:
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder="مثال: حروف، كلمات، رسمة، أشكال"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500"
                  />
                  <select
                    onChange={(e) => {
                      if (e.target.value) setFormCategory(e.target.value);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-slate-200 text-xs cursor-pointer shrink-0"
                  >
                    <option value="">اختيار مسجل...</option>
                    {allKnownCategories.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 3. Image URL */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  ٣. رابط الصورة (من Google Drive أو رابط مباشر) (العامود C):
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={formImageUrl}
                  onChange={(e) => setFormImageUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view?usp=sharing"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 font-mono text-xs focus:outline-hidden focus:border-amber-500"
                />

                {/* Live Preview with Crisp White Background */}
                {formImageUrl.trim() && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-4">
                    <div className="w-20 h-20 bg-white rounded-xl border border-slate-300 shadow-inner flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                      {previewDirectUrl ? (
                        <img
                          src={previewDirectUrl}
                          alt="معاينة"
                          crossOrigin="anonymous"
                          className="max-h-full max-w-full object-contain filter drop-shadow"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-400" />
                      )}
                    </div>
                    <div className="text-xs space-y-1">
                      <div className="text-amber-400 font-bold flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>معاينة الصورة المباشرة</span>
                      </div>
                      {detectedDriveId && (
                        <p className="text-[10px] text-slate-400 font-mono">
                          معرف درايف: {detectedDriveId}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-300">
                        تظهر الصورة بخلفية بيضاء نقية لرؤية الخطوط السوداء بوضوح تام.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Lesson Title */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  ٤. عنوان الصورة / اسم الدرس (العامود D) *:
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: حرف الألف، كلمة السلام، رسمة نخلة"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500"
                />
              </div>

              {/* 5. TTS Text */}
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  ٥. نص للقراءة الآلية (العامود E):
                </label>
                <input
                  type="text"
                  value={formAudioText}
                  onChange={(e) => setFormAudioText(e.target.value)}
                  placeholder="اتركه فارغاً ليقوم النظام بنطق عنوان الصورة تلقائياً"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500"
                />
              </div>

              {/* 6 & 7: Repeat Count & Difficulty */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    ٦. عدد التكرار (العامود F) *:
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={formRepeatCount}
                    onChange={(e) => setFormRepeatCount(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500 font-mono"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5">الافتراضي: 1 تكرار</p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    ٧. مستوى الدرس (العامود G) *:
                  </label>
                  <select
                    value={formDifficulty}
                    onChange={(e) => setFormDifficulty(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 text-xs focus:outline-hidden focus:border-amber-500 cursor-pointer"
                  >
                    <option value="سهل">سهل (المؤشرات كافية للاجتياز)</option>
                    <option value="متوسط">متوسط (يشترط الالتزام بمسار الحرف)</option>
                    <option value="متقدم">متقدم (يشترط المسار وسُمك الحرف 75%)</option>
                  </select>
                </div>
              </div>

              {/* أنماط التحدي الخاصة بالدرس (تحديد المعلم) */}
              <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-amber-500/20 space-y-2.5">
                <span className="block text-xs font-bold text-amber-400">
                  🎯 أنماط وتحديات إضافية للدرس (اختياري للمعلم):
                </span>
                <div className="flex flex-col sm:flex-row gap-3 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={formHideDots}
                      onChange={(e) => setFormHideDots(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 focus:ring-amber-500"
                    />
                    <span>إخفاء نقاط البداية والنهاية (بدون مؤشرات ملونة)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={formHideImage}
                      onChange={(e) => setFormHideImage(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 focus:ring-amber-500"
                    />
                    <span>إخفاء صورة الحرف (اختبار الذاكرة التام على سبورة بيضاء)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-rose-200 hover:text-white">
                    <input
                      type="checkbox"
                      checked={formHideAr}
                      onChange={(e) => setFormHideAr(e.target.checked)}
                      className="rounded border-rose-500/60 text-rose-500 focus:ring-rose-500"
                    />
                    <span>إخفاء وضع الواقع المعزز (AR) عن المشترك لهذا الدرس</span>
                  </label>
                </div>
              </div>

              {/* Max Retries Per Student */}
              <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-sky-500/25 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-sky-300">
                    🔄 عدد محاولات إعادة التمرين بعد تسجيل الدرجة (افتراضياً {DEFAULT_MAX_RETRIES}):
                  </span>
                  <span className="text-[11px] font-bold text-amber-300">
                    {formMaxRetries === 0
                      ? '🔒 منع الإعادة'
                      : formMaxRetries < 0
                      ? '♾️ غير محدود'
                      : `${formMaxRetries} محاولات لكل طالب`}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormMaxRetries((n) => (n > 0 ? n : DEFAULT_MAX_RETRIES))}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer border ${
                      formMaxRetries > 0
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    🔢 عدد محدد (افتراضي {DEFAULT_MAX_RETRIES})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormMaxRetries(-1)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer border ${
                      formMaxRetries < 0
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    ♾️ غير محدود
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormMaxRetries(0)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer border ${
                      formMaxRetries === 0
                        ? 'bg-rose-600 text-white border-rose-500 shadow-sm'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    🔒 منع الإعادة (0)
                  </button>
                </div>

                {formMaxRetries > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/90 px-3 py-2 rounded-xl border border-slate-800">
                    <span className="text-[11px] font-bold text-slate-300">تعديل العدد:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormMaxRetries((n) => Math.max(1, n - 1))}
                        className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-100 font-black flex items-center justify-center cursor-pointer"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={formMaxRetries}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          setFormMaxRetries(isNaN(v) ? 1 : Math.min(99, Math.max(1, v)));
                        }}
                        className="w-14 text-center py-1 rounded-lg border border-slate-700 bg-slate-950 font-black text-xs text-amber-300"
                      />
                      <button
                        type="button"
                        onClick={() => setFormMaxRetries((n) => Math.min(99, n + 1))}
                        className="w-7 h-7 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-[10px] text-slate-400 leading-relaxed">
                  {formMaxRetries === 0
                    ? '✓ مقفول: بعد تسجيل الإجابة يختفي التمرين ولا يُسمح للطالب بإعادته مجدداً.'
                    : formMaxRetries < 0
                    ? '✓ مفتوح: يمكن للطالب إعادة التمرين دون حد أقصى من مكتبة الدروس.'
                    : `✓ محدد (${formMaxRetries}): يُحسب لكل طالب على حدة، وتُغلق الإعادة للطالب بعد ${formMaxRetries} محاولات.`}
                </p>
              </div>

              {/* 8. Dedicated Step Maker Section inside Add/Edit Modal */}
              <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs">
                      <Footprints className="w-4 h-4" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-200">
                        ٨. خطوات رسم الحرف (Step Maker) (العامود H):
                      </label>
                      <p className="text-[10px] text-slate-400">
                        تحديد نقطة الانطلاق (🟢) والانتهاء (🔴) ورقم الخطوة لكل جزء في الحرف.
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                      formSteps.length > 0
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {formSteps.length > 0 ? `${formSteps.length} خطوة مسجلة` : 'بدون خطوات'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (!formImageUrl.trim() && !editingTemplate?.svgData) {
                        alert('يرجى إدخال رابط الصورة أولاً لتتمكن من وضع خطوات الرسم عليها');
                        return;
                      }
                      const draftLesson: DrawingTemplate = {
                        id: editingTemplate ? editingTemplate.id : `draft_${Date.now()}`,
                        title: formTitle.trim() || 'معاينة الدرس',
                        imageUrl: previewDirectUrl || formImageUrl.trim(),
                        topic: formTopic.trim() || 'خط النسخ',
                        category: formCategory.trim() || 'حروف',
                        repeatCount: formRepeatCount,
                        difficulty: formDifficulty,
                        hideDots: formHideDots,
                        hideImage: formHideImage,
                        hideAr: formHideAr,
                        allowRetry: formMaxRetries !== 0,
                        maxRetries: formMaxRetries,
                        svgData: editingTemplate?.svgData || '',
                        steps: formSteps,
                        stepsData: formStepsData || (formSteps.length > 0 ? JSON.stringify(formSteps) : '')
                      };
                      setStepMakerLesson(draftLesson);
                    }}
                    className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{formSteps.length > 0 ? 'تعديل خطوات رسم الحرف' : 'فتح صانع الخطوات على الصورة'}</span>
                  </button>

                  {formSteps.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('هل تريد مسح جميع الخطوات المحددة لهذا الدرس؟')) {
                          setFormSteps([]);
                          setFormStepsData('');
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-bold transition-all cursor-pointer"
                    >
                      مسح الخطوات
                    </button>
                  )}
                </div>
              </div>

              </div>

              {/* Sticky Footer: Submit / Cancel Buttons */}
              <div className="shrink-0 flex items-center justify-end gap-2 px-5 sm:px-6 py-3.5 border-t border-slate-800 bg-slate-900/95">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-md cursor-pointer transition-all active:scale-95"
                >
                  حفظ في النظام والشيت
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ======================= STEP MAKER STUDIO MODAL ======================= */}
      {stepMakerLesson && (
        <StepMakerModal
          isOpen={Boolean(stepMakerLesson)}
          onClose={() => setStepMakerLesson(null)}
          lesson={stepMakerLesson}
          onSaveSteps={handleSaveStepsFromModal}
        />
      )}

    </div>
  );
};
