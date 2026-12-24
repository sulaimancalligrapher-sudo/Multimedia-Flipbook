import React, { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Images,
  Video,
  ExternalLink,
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
  X,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Link2,
  BookOpen,
  Film,
  Calendar,
  Layers,
  Languages,
  Sparkles as AiSparkles,
  Search,
  Loader2,
  RotateCcw,
  Building2,
} from 'lucide-react';
import { HomeBlockType, HomeContentBlock, HomeNavbarControls, HomeSlideItem } from '../bridge/types';
import {
  fetchHomeContentFromSheets,
  saveHomeContentToSheets,
  sanitizeExternalUrl,
  NAVBAR_CONTROLS_BLOCK_ID,
  DEFAULT_HOME_NAVBAR_CONTROLS,
  DEFAULT_HOME_UI_TEXTS,
  HOME_UI_TEXT_METADATA,
  HomeUiTextsMap,
  extractHomeUiTexts,
  extractHomeNavbarControls,
  getLocalHomeUiTexts,
  saveLocalHomeUiTexts,
  stripSystemHomeBlocks,
  mergeHomeNavbarControlsIntoBlocks,
} from '../bridge/homeContent';
import {
  SupportedLang,
  translateBatchWithAI,
  translateSingleWithAI,
} from '../bridge/translations';
import { PROGRAM_COLOR_META as BASE_PROGRAM_COLOR_META } from '../../utils/courseSchedule';
import type {
  CourseClassroom as BaseCourseClassroom,
  CourseProgram as BaseCourseProgram,
  CourseScheduleData as BaseCourseScheduleData,
} from '../../types/flipbook';
import { saveCourseScheduleToSheets } from '../bridge/homeContent';
import { getDirectImageUrl } from '../utils/mediaUrl';
import { getPlayableVideoInfo } from '../bridge/videoHelper';

type CourseProgram = BaseCourseProgram & {
  nameTh?: string;
  nameEn?: string;
  welcomeTitleTh?: string;
  welcomeTitleEn?: string;
  welcomeMessageTh?: string;
  welcomeMessageEn?: string;
};
type CourseClassroom = BaseCourseClassroom & {
  nameTh?: string;
  nameEn?: string;
};
type CourseScheduleData = Omit<BaseCourseScheduleData, 'programs' | 'classrooms'> & {
  programs: CourseProgram[];
  classrooms: CourseClassroom[];
};
const PROGRAM_COLOR_META = Object.fromEntries(
  Object.entries(BASE_PROGRAM_COLOR_META).map(([k, v]) => [
    k,
    {
      ...v,
      dotBg: v.dotCls,
      activeBtn: v.activeBtnCls,
      pillBg: 'bg-slate-50',
      pillText: 'text-slate-700',
      pillBorder: 'border-slate-200',
    },
  ])
) as Record<
  string,
  {
    labelAr: string;
    badgeCls: string;
    activeBtnCls: string;
    dotCls: string;
    dotBg: string;
    activeBtn: string;
    pillBg: string;
    pillText: string;
    pillBorder: string;
  }
>;

const ACCENT_META: Record<
  NonNullable<HomeContentBlock['accentColor']>,
  {
    labelAr: string;
    cardCls: string;
    badgeCls: string;
    btnCls: string;
    iconBgCls: string;
  }
> = {
  emerald: {
    labelAr: 'أخضر (نجاح / إعلان)',
    cardCls: 'border-emerald-200 bg-white',
    badgeCls: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    btnCls: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    iconBgCls: 'bg-emerald-100 text-emerald-700',
  },
  indigo: {
    labelAr: 'نيلي (أكاديمي)',
    cardCls: 'border-indigo-200 bg-white',
    badgeCls: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    btnCls: 'bg-indigo-600 hover:bg-indigo-700 text-white',
    iconBgCls: 'bg-indigo-100 text-indigo-700',
  },
  amber: {
    labelAr: 'ذهبي (تنبيه مهم)',
    cardCls: 'border-amber-300 bg-amber-50/40',
    badgeCls: 'bg-amber-100 text-amber-950 border-amber-300',
    btnCls: 'bg-amber-600 hover:bg-amber-700 text-white',
    iconBgCls: 'bg-amber-100 text-amber-800',
  },
  rose: {
    labelAr: 'أحمر (عاجل)',
    cardCls: 'border-rose-200 bg-rose-50/40',
    badgeCls: 'bg-rose-100 text-rose-900 border-rose-200',
    btnCls: 'bg-rose-600 hover:bg-rose-700 text-white',
    iconBgCls: 'bg-rose-100 text-rose-700',
  },
  sky: {
    labelAr: 'سماوي (معلومة)',
    cardCls: 'border-sky-200 bg-white',
    badgeCls: 'bg-sky-100 text-sky-900 border-sky-200',
    btnCls: 'bg-sky-600 hover:bg-sky-700 text-white',
    iconBgCls: 'bg-sky-100 text-sky-700',
  },
};

const BLOCK_TYPE_META: Record<
  HomeBlockType,
  { labelAr: string; descAr: string; pillCls: string }
> = {
  announcement: {
    labelAr: 'إعلان / تنبيه',
    descAr: 'بطاقة خبر أو تنبيه مهم للطلاب مع صورة وزر رابط اختياري',
    pillCls: 'bg-emerald-100 text-emerald-900',
  },
  slideshow: {
    labelAr: 'معرض شرائح صور',
    descAr: 'شرائح صور متحركة تفاعلية مع وصف ورابط لكل شريحة',
    pillCls: 'bg-indigo-100 text-indigo-900',
  },
  video: {
    labelAr: 'فيديو تعريفي',
    descAr: 'عرض فيديو يوتيوب أو Google Drive أو MP4 مباشرة بالصفحة الرئيسية',
    pillCls: 'bg-rose-100 text-rose-900',
  },
  link: {
    labelAr: 'رابط / مصدر سريع',
    descAr: 'بطاقة رابط خارجي مهم (مثل قناة تيليغرام، حقيبة PDF، إلخ)',
    pillCls: 'bg-sky-100 text-sky-900',
  },
};

// =========================================================================
// 1. STUDENT LANDING SHOWCASE (عرض كتل محتوى الصفحة الرئيسية)
// =========================================================================

function pickLocalizedHomeText(
  ar: string | undefined,
  th: string | undefined,
  en: string | undefined,
  lang: SupportedLang
): string {
  const cleanAr = String(ar || '').trim();
  if (lang === 'th') return String(th || '').trim() || cleanAr;
  if (lang === 'en') return String(en || '').trim() || cleanAr;
  return cleanAr;
}

function getHomeStaticUiLabel(
  uiTexts: HomeUiTextsMap,
  key: string,
  lang: SupportedLang
): string {
  const entry = uiTexts[key] || DEFAULT_HOME_UI_TEXTS[key];
  if (!entry) return '';
  if (lang === 'th') return (entry.th || entry.ar || '').trim();
  if (lang === 'en') return (entry.en || entry.ar || '').trim();
  return (entry.ar || '').trim();
}

const SlideshowCard: React.FC<{
  block: HomeContentBlock;
  lang: SupportedLang;
  uiTexts: HomeUiTextsMap;
}> = ({ block, lang, uiTexts }) => {
  const slides = block.slides || [];
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  useEffect(() => {
    if (activeIdx >= slides.length) setActiveIdx(0);
  }, [slides.length, activeIdx]);

  if (slides.length === 0) return null;
  const current = slides[activeIdx] || slides[0];
  const imgSrc = getDirectImageUrl(current.imageUrl);
  const safeSlideLink = sanitizeExternalUrl(current.linkUrl);
  const accent = ACCENT_META[block.accentColor || 'indigo'];

  const blockTitle = pickLocalizedHomeText(block.title, block.titleTh, block.titleEn, lang);
  const blockBody = pickLocalizedHomeText(block.body, block.bodyTh, block.bodyEn, lang);
  const blockBadge = pickLocalizedHomeText(block.badgeText, block.badgeTextTh, block.badgeTextEn, lang);
  const blockBtn = pickLocalizedHomeText(
    block.buttonLabel,
    block.buttonLabelTh,
    block.buttonLabelEn,
    lang
  );
  const slideCaption = pickLocalizedHomeText(
    current.caption,
    current.captionTh,
    current.captionEn,
    lang
  );

  return (
    <div
      className={`rounded-3xl border shadow-lg overflow-hidden ${accent.cardCls}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {(blockTitle || blockBadge) && (
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${accent.iconBgCls}`}>
              <Images className="w-5 h-5" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {blockTitle}
              </h3>
              {blockBody && <p className="text-xs text-slate-500 font-semibold">{blockBody}</p>}
            </div>
          </div>
          {blockBadge && (
            <span className={`px-3 py-1 rounded-xl text-[11px] font-extrabold border ${accent.badgeCls}`}>
              {blockBadge}
            </span>
          )}
        </div>
      )}

      <div className="relative bg-slate-950 aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden">
        <img
          src={imgSrc}
          alt={slideCaption || blockTitle || getHomeStaticUiLabel(uiTexts, 'slide_alt_fallback', lang)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
        <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-slate-950/90 via-slate-950/45 to-transparent p-4 sm:p-5 flex flex-wrap items-end justify-between gap-3">
          <div className="text-white space-y-1 max-w-2xl">
            {slideCaption && (
              <p className="text-xs sm:text-sm font-bold leading-relaxed drop-shadow-xs">
                {slideCaption}
              </p>
            )}
          </div>
          {safeSlideLink && (
            <a
              href={safeSlideLink}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-white/95 hover:bg-white text-slate-900 text-xs font-extrabold flex items-center gap-1.5 shadow-md transition-transform hover:scale-105"
            >
              <span>{blockBtn || getHomeStaticUiLabel(uiTexts, 'open_link', lang)}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveIdx((prev) => (prev - 1 + slides.length) % slides.length)}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center border border-white/20 cursor-pointer"
              aria-label={getHomeStaticUiLabel(uiTexts, 'prev_slide', lang)}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIdx((prev) => (prev + 1) % slides.length)}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center border border-white/20 cursor-pointer"
              aria-label={getHomeStaticUiLabel(uiTexts, 'next_slide', lang)}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-slate-900/65 px-2.5 py-1 rounded-full backdrop-blur-xs">
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    idx === activeIdx ? 'w-5 bg-emerald-400' : 'w-2 bg-white/50 hover:bg-white/80'
                  }`}
                  aria-label={`Slide ${idx + 1}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export const HomeContentShowcase: React.FC<{
  blocks: HomeContentBlock[];
  activeProgramId?: string;
  programsList?: CourseProgram[];
  lang?: SupportedLang;
  uiTexts?: HomeUiTextsMap;
}> = ({ blocks, activeProgramId, lang = 'ar', uiTexts: externalUiTexts }) => {
  const uiTexts = useMemo(
    () => externalUiTexts || extractHomeUiTexts(blocks),
    [externalUiTexts, blocks]
  );

  const activeBlocks = useMemo(
    () =>
      stripSystemHomeBlocks(blocks)
        .filter((b) => {
          if (!b.enabled) return false;
          const targets = (b.programIds || []).filter((id) => id && id !== 'all');
          if (targets.length === 0) return true;
          return activeProgramId ? targets.includes(activeProgramId) : false;
        })
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [blocks, activeProgramId]
  );

  if (activeBlocks.length === 0) return null;

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="max-w-4xl w-full mx-auto space-y-5">
      {activeBlocks.map((block) => {
        const accent = ACCENT_META[block.accentColor || 'emerald'];
        const safeLink = sanitizeExternalUrl(block.linkUrl);
        const blockTitle = pickLocalizedHomeText(block.title, block.titleTh, block.titleEn, lang);
        const blockBody = pickLocalizedHomeText(block.body, block.bodyTh, block.bodyEn, lang);
        const blockBadge = pickLocalizedHomeText(block.badgeText, block.badgeTextTh, block.badgeTextEn, lang);
        const blockBtn = pickLocalizedHomeText(block.buttonLabel, block.buttonLabelTh, block.buttonLabelEn, lang);

        if (block.type === 'slideshow') {
          return <SlideshowCard key={block.id} block={block} lang={lang} uiTexts={uiTexts} />;
        }

        if (block.type === 'video') {
          const playable = getPlayableVideoInfo(block.mediaUrl);
          return (
            <div key={block.id} className={`rounded-3xl border shadow-lg overflow-hidden ${accent.cardCls}`}>
              <div className="p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accent.iconBgCls}`}>
                      <Video className="w-5 h-5" />
                    </span>
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                        {blockTitle || getHomeStaticUiLabel(uiTexts, 'intro_video_title', lang)}
                      </h3>
                      {blockBody && (
                        <p className="text-xs sm:text-sm text-slate-600 font-semibold mt-0.5">
                          {blockBody}
                        </p>
                      )}
                    </div>
                  </div>
                  {blockBadge && (
                    <span className={`px-3 py-1 rounded-xl text-xs font-extrabold border ${accent.badgeCls}`}>
                      {blockBadge}
                    </span>
                  )}
                </div>

                {playable.kind === 'youtube' && playable.youtubeId ? (
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
                    <iframe
                      src={`https://www.youtube.com/embed/${playable.youtubeId}?rel=0`}
                      title={blockTitle || getHomeStaticUiLabel(uiTexts, 'intro_video_title', lang)}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : playable.embedUrl ? (
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
                    <iframe
                      src={playable.embedUrl}
                      title={blockTitle || getHomeStaticUiLabel(uiTexts, 'intro_video_title', lang)}
                      className="w-full h-full"
                      allow="autoplay; fullscreen"
                      allowFullScreen
                    />
                  </div>
                ) : playable.src ? (
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-200">
                    <video
                      src={playable.src}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : null}

                {safeLink && (
                  <div className="flex justify-end">
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs ${accent.btnCls}`}
                    >
                      <span>{blockBtn || getHomeStaticUiLabel(uiTexts, 'watch_open_link', lang)}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}
              </div>
            </div>
          );
        }

        if (block.type === 'link') {
          const thumbSrc = block.mediaUrl ? getDirectImageUrl(block.mediaUrl) : '';
          return (
            <div key={block.id} className={`rounded-3xl border shadow-md p-5 sm:p-6 ${accent.cardCls}`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={blockTitle}
                      className="w-14 h-14 rounded-2xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${accent.iconBgCls}`}>
                      <Link2 className="w-5 h-5" />
                    </span>
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                        {blockTitle}
                      </h3>
                      {blockBadge && (
                        <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold border ${accent.badgeCls}`}>
                          {blockBadge}
                        </span>
                      )}
                    </div>
                    {blockBody && (
                      <p className="text-xs sm:text-sm text-slate-600 font-semibold leading-relaxed">
                        {blockBody}
                      </p>
                    )}
                  </div>
                </div>

                {safeLink && (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm shrink-0 transition-transform hover:scale-[1.02] ${accent.btnCls}`}
                  >
                    <span>{blockBtn || getHomeStaticUiLabel(uiTexts, 'open_link', lang)}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>
          );
        }

        // Default: 'announcement'
        const bannerSrc = block.mediaUrl ? getDirectImageUrl(block.mediaUrl) : '';
        return (
          <div key={block.id} className={`rounded-3xl border shadow-lg overflow-hidden ${accent.cardCls}`}>
            {bannerSrc && (
              <div className="w-full aspect-[16/9] max-h-72 overflow-hidden bg-slate-100 border-b border-slate-100">
                <img
                  src={bannerSrc}
                  alt={blockTitle}
                  width={1280}
                  height={720}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            )}
            <div className="p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accent.iconBgCls}`}>
                    <Megaphone className="w-5 h-5" />
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    {blockTitle}
                  </h3>
                </div>
                {blockBadge && (
                  <span className={`px-3 py-1 rounded-xl text-xs font-extrabold border ${accent.badgeCls}`}>
                    {blockBadge}
                  </span>
                )}
              </div>

              {blockBody && (
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line font-semibold">
                  {blockBody}
                </p>
              )}

              {safeLink && (
                <div className="pt-1 flex justify-end">
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs ${accent.btnCls}`}
                  >
                    <span>{blockBtn || getHomeStaticUiLabel(uiTexts, 'details_btn', lang)}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// 2. ADMIN EDITOR (لوحة إدارة محتوى الصفحة الرئيسية — محتوى_الرئيسية)
// =========================================================================

interface HomeContentAdminManagerProps {
  blocks: HomeContentBlock[];
  onUpdateBlocks: (next: HomeContentBlock[]) => void;
  navbarControls?: HomeNavbarControls;
  onUpdateNavbarControls?: (next: HomeNavbarControls) => void;
  homeUiTexts?: HomeUiTextsMap;
  onUpdateHomeUiTexts?: (next: HomeUiTextsMap) => void;
  webhookUrl: string;
  coursePrograms?: CourseProgram[];
  courseSchedule?: CourseScheduleData;
  onUpdateCourseSchedule?: (next: CourseScheduleData) => void;
  geminiApiKey?: string;
}

export const HomeContentAdminManager: React.FC<HomeContentAdminManagerProps> = ({
  blocks,
  onUpdateBlocks,
  navbarControls = DEFAULT_HOME_NAVBAR_CONTROLS,
  onUpdateNavbarControls,
  homeUiTexts: externalHomeUiTexts,
  onUpdateHomeUiTexts,
  webhookUrl,
  coursePrograms = [],
  courseSchedule,
  onUpdateCourseSchedule,
  geminiApiKey,
}) => {
  const userBlocks = useMemo(() => stripSystemHomeBlocks(blocks), [blocks]);
  const [innerTab, setInnerTab] = useState<'content' | 'translations'>('content');
  const [homeUiTexts, setHomeUiTexts] = useState<HomeUiTextsMap>(
    () => externalHomeUiTexts || getLocalHomeUiTexts()
  );
  const [trFilter, setTrFilter] = useState<'all' | 'missing' | 'variable' | 'static'>('all');
  const [staticGroupFilter, setStaticGroupFilter] = useState<string>('all');
  const [trSearch, setTrSearch] = useState('');
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [batchTranslating, setBatchTranslating] = useState(false);
  const [scheduleDirty, setScheduleDirty] = useState(false);

  const programsList: CourseProgram[] = useMemo(
    () => (courseSchedule?.programs && courseSchedule.programs.length > 0 ? courseSchedule.programs : coursePrograms),
    [courseSchedule, coursePrograms]
  );
  const classroomsList: CourseClassroom[] = useMemo(
    () => courseSchedule?.classrooms || [],
    [courseSchedule]
  );

  useEffect(() => {
    if (externalHomeUiTexts) {
      setHomeUiTexts(externalHomeUiTexts);
    } else {
      setHomeUiTexts(extractHomeUiTexts(blocks));
    }
  }, [externalHomeUiTexts, blocks]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [blockType, setBlockType] = useState<HomeBlockType>('announcement');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [buttonLabel, setButtonLabel] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [accentColor, setAccentColor] = useState<NonNullable<HomeContentBlock['accentColor']>>('emerald');
  const [enabled, setEnabled] = useState(true);
  const [targetProgramIds, setTargetProgramIds] = useState<string[]>([]);
  const [previewProgramFilter, setPreviewProgramFilter] = useState<string>('ALL');
  const [slides, setSlides] = useState<HomeSlideItem[]>([]);
  const [newSlideImg, setNewSlideImg] = useState('');
  const [newSlideCaption, setNewSlideCaption] = useState('');
  const [newSlideLink, setNewSlideLink] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [isPulling, setIsPulling] = useState(false);
  const [scriptSupported, setScriptSupported] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warn' | 'error';
    message: string;
  } | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setBlockType('announcement');
    setTitle('');
    setBody('');
    setMediaUrl('');
    setLinkUrl('');
    setButtonLabel('');
    setBadgeText('');
    setAccentColor('emerald');
    setEnabled(true);
    setTargetProgramIds([]);
    setSlides([]);
    setNewSlideImg('');
    setNewSlideCaption('');
    setNewSlideLink('');
  };

  const handleEditBlock = (blk: HomeContentBlock) => {
    setEditingId(blk.id);
    setBlockType(blk.type);
    setTitle(blk.title);
    setBody(blk.body || '');
    setMediaUrl(blk.mediaUrl || '');
    setLinkUrl(blk.linkUrl || '');
    setButtonLabel(blk.buttonLabel || '');
    setBadgeText(blk.badgeText || '');
    setAccentColor(blk.accentColor || 'emerald');
    setEnabled(blk.enabled);
    setTargetProgramIds((blk.programIds || []).filter((id) => id && id !== 'all'));
    setSlides(blk.slides ? [...blk.slides] : []);
    setStatusBanner(null);
  };

  const handleToggleTargetProgram = (progId: string) => {
    setTargetProgramIds((prev) =>
      prev.includes(progId) ? prev.filter((id) => id !== progId) : [...prev, progId]
    );
  };

  const handleAddSlide = () => {
    const cleanImg = newSlideImg.trim();
    if (!cleanImg) return;
    setSlides((prev) => [
      ...prev,
      {
        imageUrl: cleanImg,
        caption: newSlideCaption.trim(),
        linkUrl: newSlideLink.trim(),
      },
    ]);
    setNewSlideImg('');
    setNewSlideCaption('');
    setNewSlideLink('');
  };

  const handleSaveBlockForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (blockType === 'slideshow' && slides.length === 0 && !newSlideImg.trim()) {
      setStatusBanner({
        type: 'error',
        message: 'أضف شريحة صورة واحدة على الأقل لمعرض الشرائح.',
      });
      return;
    }
    if (blockType !== 'slideshow' && !title.trim() && !body.trim() && !mediaUrl.trim()) {
      setStatusBanner({
        type: 'error',
        message: 'يرجى كتابة العنوان أو النص أو إدخال رابط الوسائط.',
      });
      return;
    }

    const finalSlides = [...slides];
    if (blockType === 'slideshow' && newSlideImg.trim()) {
      finalSlides.push({
        imageUrl: newSlideImg.trim(),
        caption: newSlideCaption.trim(),
        linkUrl: newSlideLink.trim(),
      });
    }

    const existingBlock = editingId ? userBlocks.find((b) => b.id === editingId) : undefined;
    const nextItem: HomeContentBlock = {
      id: editingId || `home_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: blockType,
      title: title.trim() || BLOCK_TYPE_META[blockType].labelAr,
      titleTh: existingBlock?.titleTh || '',
      titleEn: existingBlock?.titleEn || '',
      body: body.trim(),
      bodyTh: existingBlock?.bodyTh || '',
      bodyEn: existingBlock?.bodyEn || '',
      mediaUrl: mediaUrl.trim(),
      linkUrl: linkUrl.trim(),
      buttonLabel: buttonLabel.trim(),
      buttonLabelTh: existingBlock?.buttonLabelTh || '',
      buttonLabelEn: existingBlock?.buttonLabelEn || '',
      badgeText: badgeText.trim(),
      badgeTextTh: existingBlock?.badgeTextTh || '',
      badgeTextEn: existingBlock?.badgeTextEn || '',
      accentColor,
      slides: blockType === 'slideshow' ? finalSlides : [],
      enabled,
      sortOrder: editingId
        ? existingBlock?.sortOrder || userBlocks.length + 1
        : userBlocks.length + 1,
      programIds: targetProgramIds,
    };

    const nextList = editingId
      ? userBlocks.map((b) => (b.id === editingId ? nextItem : b))
      : [...userBlocks, nextItem];

    onUpdateBlocks(nextList.map((b, i) => ({ ...b, sortOrder: i + 1 })));
    resetForm();
    setStatusBanner({
      type: 'success',
      message: editingId
        ? 'تم تحديث العنصر في القائمة. اضغط «حفظ ومزامنة إلى الشيت» لاعتماده سحابياً.'
        : 'تمت إضافة العنصر بنجاح. اضغط «حفظ ومزامنة إلى الشيت» لاعتماده سحابياً.',
    });
  };

  const handleMoveBlock = (blockId: string, dir: -1 | 1) => {
    const index = userBlocks.findIndex((b) => b.id === blockId);
    if (index < 0) return;
    const target = index + dir;
    if (target < 0 || target >= userBlocks.length) return;
    const copy = [...userBlocks];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onUpdateBlocks(copy.map((b, i) => ({ ...b, sortOrder: i + 1 })));
  };

  const handleToggleEnabled = (id: string) => {
    onUpdateBlocks(
      userBlocks.map((b) => (b.id === id ? { ...b, enabled: !b.enabled } : b))
    );
  };

  const handleDeleteBlock = (id: string) => {
    const next = userBlocks
      .filter((b) => b.id !== id)
      .map((b, i) => ({ ...b, sortOrder: i + 1 }));
    onUpdateBlocks(next);
    setConfirmDeleteId(null);
    if (editingId === id) resetForm();
  };

  const handleToggleNavbarButton = async (key: keyof HomeNavbarControls) => {
    const nextControls: HomeNavbarControls = {
      ...navbarControls,
      [key]: !navbarControls[key],
    };
    onUpdateNavbarControls?.(nextControls);
    if (webhookUrl && webhookUrl.trim().startsWith('http')) {
      try {
        const merged = mergeHomeNavbarControlsIntoBlocks(userBlocks, nextControls, homeUiTexts);
        const res = await saveHomeContentToSheets(webhookUrl, merged);
        if (res.needsScriptUpdate) setScriptSupported(false);
        else if (res.cloudSaved) setScriptSupported(true);
      } catch {}
    }
  };

  const handleSyncToCloud = async () => {
    setIsSaving(true);
    setStatusBanner(null);
    try {
      saveLocalHomeUiTexts(homeUiTexts);
      onUpdateHomeUiTexts?.(homeUiTexts);
      const payloadBlocks = mergeHomeNavbarControlsIntoBlocks(userBlocks, navbarControls, homeUiTexts);
      const res = await saveHomeContentToSheets(webhookUrl, payloadBlocks);
      if (res.needsScriptUpdate) setScriptSupported(false);
      else if (res.cloudSaved) setScriptSupported(true);

      let schedMsg = '';
      if (scheduleDirty && courseSchedule && webhookUrl?.trim().startsWith('http')) {
        try {
          const schedRes = await saveCourseScheduleToSheets(webhookUrl, courseSchedule);
          if (schedRes.success) {
            setScheduleDirty(false);
            schedMsg = ' (تمت مزامنة ترجمات البرامج والفصول أيضاً)';
          }
        } catch {}
      }

      setStatusBanner({
        type: res.cloudSaved ? 'success' : res.needsScriptUpdate ? 'warn' : 'error',
        message: `${res.message}${schedMsg}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePullFromCloud = async () => {
    if (!webhookUrl) {
      setStatusBanner({
        type: 'error',
        message: 'يرجى ضبط رابط Google Sheets Webhook أولاً.',
      });
      return;
    }
    setIsPulling(true);
    setStatusBanner(null);
    try {
      const res = await fetchHomeContentFromSheets(webhookUrl);
      setScriptSupported(res.scriptSupported);
      if (!res.scriptSupported) {
        setStatusBanner({
          type: 'warn',
          message: 'كود Google Apps Script المنشور قديم ولا يدعم ورقة «محتوى_الرئيسية» بعد.',
        });
      } else {
        const cleanBlocks = stripSystemHomeBlocks(res.blocks);
        const extractedControls = extractHomeNavbarControls(res.blocks);
        const extractedUi = extractHomeUiTexts(res.blocks);
        onUpdateBlocks(cleanBlocks);
        onUpdateNavbarControls?.(extractedControls);
        setHomeUiTexts(extractedUi);
        saveLocalHomeUiTexts(extractedUi);
        onUpdateHomeUiTexts?.(extractedUi);
        setStatusBanner({
          type: 'success',
          message: `تم جلب ${cleanBlocks.length} عناصر وإعدادات الشريط العلوي من ورقة «محتوى_الرئيسية» بنجاح!`,
        });
      }
    } finally {
      setIsPulling(false);
    }
  };

  const updateBlockField = (
    blockId: string,
    field:
      | 'title'
      | 'titleTh'
      | 'titleEn'
      | 'body'
      | 'bodyTh'
      | 'bodyEn'
      | 'buttonLabel'
      | 'buttonLabelTh'
      | 'buttonLabelEn'
      | 'badgeText'
      | 'badgeTextTh'
      | 'badgeTextEn',
    value: string
  ) => {
    onUpdateBlocks(
      userBlocks.map((b) => (b.id === blockId ? { ...b, [field]: value } : b))
    );
  };

  const updateSlideCaption = (
    blockId: string,
    slideIdx: number,
    field: 'caption' | 'captionTh' | 'captionEn',
    value: string
  ) => {
    onUpdateBlocks(
      userBlocks.map((b) => {
        if (b.id !== blockId || !Array.isArray(b.slides)) return b;
        return {
          ...b,
          slides: b.slides.map((sl, i) => (i === slideIdx ? { ...sl, [field]: value } : sl)),
        };
      })
    );
  };

  const updateUiTextEntry = (
    key: string,
    langKey: 'ar' | 'th' | 'en',
    value: string
  ) => {
    setHomeUiTexts((prev) => {
      const next: HomeUiTextsMap = {
        ...prev,
        [key]: {
          ar: prev[key]?.ar || '',
          th: prev[key]?.th || '',
          en: prev[key]?.en || '',
          [langKey]: value,
        },
      };
      saveLocalHomeUiTexts(next);
      onUpdateHomeUiTexts?.(next);
      return next;
    });
  };

  const updateProgramTrField = (
    programId: string,
    patch: Partial<Pick<CourseProgram, 'name' | 'nameTh' | 'nameEn' | 'welcomeTitle' | 'welcomeTitleTh' | 'welcomeTitleEn' | 'welcomeMessage' | 'welcomeMessageTh' | 'welcomeMessageEn'>>
  ) => {
    if (!courseSchedule || !onUpdateCourseSchedule) return;
    const nextProgs = (courseSchedule.programs || []).map((p) =>
      p.id === programId ? { ...p, ...patch } : p
    );
    onUpdateCourseSchedule({ ...courseSchedule, programs: nextProgs });
    setScheduleDirty(true);
  };

  const updateClassroomTrField = (
    classroomId: string,
    patch: Partial<Pick<CourseClassroom, 'name' | 'nameTh' | 'nameEn'>>
  ) => {
    if (!courseSchedule || !onUpdateCourseSchedule) return;
    const nextCls = (courseSchedule.classrooms || []).map((c) =>
      c.id === classroomId ? { ...c, ...patch } : c
    );
    onUpdateCourseSchedule({ ...courseSchedule, classrooms: nextCls });
    setScheduleDirty(true);
  };

  const handleTranslateProgramField = async (
    progId: string,
    sourceText: string,
    thField: 'nameTh' | 'welcomeTitleTh' | 'welcomeMessageTh',
    enField: 'nameEn' | 'welcomeTitleEn' | 'welcomeMessageEn'
  ) => {
    if (!sourceText.trim() || !courseSchedule || !onUpdateCourseSchedule) return;
    const key = `prog_${progId}_${thField}`;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      const prog = (courseSchedule.programs || []).find((p) => p.id === progId);
      updateProgramTrField(progId, {
        [thField]: res.th || prog?.[thField] || '',
        [enField]: res.en || prog?.[enField] || '',
      } as any);
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleTranslateClassroomName = async (clsId: string, sourceText: string) => {
    if (!sourceText.trim() || !courseSchedule || !onUpdateCourseSchedule) return;
    const key = `cls_${clsId}_name`;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      const cls = (courseSchedule.classrooms || []).find((c) => c.id === clsId);
      updateClassroomTrField(clsId, {
        nameTh: res.th || cls?.nameTh || '',
        nameEn: res.en || cls?.nameEn || '',
      });
    } finally {
      setTranslatingKey(null);
    }
  };

  const missingHomeTrCount = useMemo(() => {
    let missing = 0;
    userBlocks.forEach((b) => {
      if (b.title?.trim() && (!b.titleTh?.trim() || !b.titleEn?.trim())) missing++;
      if (b.body?.trim() && (!b.bodyTh?.trim() || !b.bodyEn?.trim())) missing++;
      if (b.buttonLabel?.trim() && (!b.buttonLabelTh?.trim() || !b.buttonLabelEn?.trim())) missing++;
      if (b.badgeText?.trim() && (!b.badgeTextTh?.trim() || !b.badgeTextEn?.trim())) missing++;
      (b.slides || []).forEach((sl) => {
        if (sl.caption?.trim() && (!sl.captionTh?.trim() || !sl.captionEn?.trim())) missing++;
      });
    });
    if (courseSchedule && onUpdateCourseSchedule) {
      programsList.forEach((p) => {
        if (p.name?.trim() && (!p.nameTh?.trim() || !p.nameEn?.trim())) missing++;
        if (p.welcomeTitle?.trim() && (!p.welcomeTitleTh?.trim() || !p.welcomeTitleEn?.trim())) missing++;
        if (p.welcomeMessage?.trim() && (!p.welcomeMessageTh?.trim() || !p.welcomeMessageEn?.trim())) missing++;
      });
      classroomsList.forEach((c) => {
        if (c.name?.trim() && (!c.nameTh?.trim() || !c.nameEn?.trim())) missing++;
      });
    }
    HOME_UI_TEXT_METADATA.forEach((m) => {
      const e = homeUiTexts[m.key];
      if (e?.ar?.trim() && (!e.th?.trim() || !e.en?.trim())) missing++;
    });
    return missing;
  }, [userBlocks, homeUiTexts, programsList, classroomsList, courseSchedule, onUpdateCourseSchedule]);

  const handleTranslateBlockField = async (
    blockId: string,
    sourceText: string,
    thField: 'titleTh' | 'bodyTh' | 'buttonLabelTh' | 'badgeTextTh',
    enField: 'titleEn' | 'bodyEn' | 'buttonLabelEn' | 'badgeTextEn'
  ) => {
    if (!sourceText.trim()) return;
    const key = `${blockId}_${thField}`;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      onUpdateBlocks(
        userBlocks.map((b) =>
          b.id === blockId
            ? {
                ...b,
                [thField]: res.th || b[thField] || '',
                [enField]: res.en || b[enField] || '',
              }
            : b
        )
      );
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleTranslateSlideCaption = async (
    blockId: string,
    slideIdx: number,
    sourceText: string
  ) => {
    if (!sourceText.trim()) return;
    const key = `${blockId}_slide_${slideIdx}`;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      onUpdateBlocks(
        userBlocks.map((b) => {
          if (b.id !== blockId || !Array.isArray(b.slides)) return b;
          return {
            ...b,
            slides: b.slides.map((sl, i) =>
              i === slideIdx
                ? { ...sl, captionTh: res.th || sl.captionTh || '', captionEn: res.en || sl.captionEn || '' }
                : sl
            ),
          };
        })
      );
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleTranslateStaticUiItem = async (uiKey: string, sourceText: string) => {
    if (!sourceText.trim()) return;
    const key = `ui_${uiKey}`;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(sourceText, geminiApiKey);
      setHomeUiTexts((prev) => {
        const next: HomeUiTextsMap = {
          ...prev,
          [uiKey]: {
            ar: prev[uiKey]?.ar || sourceText,
            th: res.th || prev[uiKey]?.th || '',
            en: res.en || prev[uiKey]?.en || '',
          },
        };
        saveLocalHomeUiTexts(next);
        onUpdateHomeUiTexts?.(next);
        return next;
      });
    } finally {
      setTranslatingKey(null);
    }
  };

  const handleBatchTranslateMissingHome = async () => {
    const queue: { id: string; text: string }[] = [];
    userBlocks.forEach((b) => {
      if (b.title?.trim() && (!b.titleTh?.trim() || !b.titleEn?.trim())) {
        queue.push({ id: `blk::${b.id}::title`, text: b.title.trim() });
      }
      if (b.body?.trim() && (!b.bodyTh?.trim() || !b.bodyEn?.trim())) {
        queue.push({ id: `blk::${b.id}::body`, text: b.body.trim() });
      }
      if (b.buttonLabel?.trim() && (!b.buttonLabelTh?.trim() || !b.buttonLabelEn?.trim())) {
        queue.push({ id: `blk::${b.id}::buttonLabel`, text: b.buttonLabel.trim() });
      }
      if (b.badgeText?.trim() && (!b.badgeTextTh?.trim() || !b.badgeTextEn?.trim())) {
        queue.push({ id: `blk::${b.id}::badgeText`, text: b.badgeText.trim() });
      }
      (b.slides || []).forEach((sl, sIdx) => {
        if (sl.caption?.trim() && (!sl.captionTh?.trim() || !sl.captionEn?.trim())) {
          queue.push({ id: `slide::${b.id}::${sIdx}`, text: sl.caption.trim() });
        }
      });
    });
    if (courseSchedule && onUpdateCourseSchedule) {
      programsList.forEach((p) => {
        if (p.name?.trim() && (!p.nameTh?.trim() || !p.nameEn?.trim())) {
          queue.push({ id: `prog::${p.id}::name`, text: p.name.trim() });
        }
        if (p.welcomeTitle?.trim() && (!p.welcomeTitleTh?.trim() || !p.welcomeTitleEn?.trim())) {
          queue.push({ id: `prog::${p.id}::welcomeTitle`, text: p.welcomeTitle.trim() });
        }
        if (p.welcomeMessage?.trim() && (!p.welcomeMessageTh?.trim() || !p.welcomeMessageEn?.trim())) {
          queue.push({ id: `prog::${p.id}::welcomeMessage`, text: p.welcomeMessage.trim() });
        }
      });
      classroomsList.forEach((c) => {
        if (c.name?.trim() && (!c.nameTh?.trim() || !c.nameEn?.trim())) {
          queue.push({ id: `cls::${c.id}::name`, text: c.name.trim() });
        }
      });
    }
    HOME_UI_TEXT_METADATA.forEach((m) => {
      const e = homeUiTexts[m.key];
      if (e?.ar?.trim() && (!e.th?.trim() || !e.en?.trim())) {
        queue.push({ id: `ui::${m.key}`, text: e.ar.trim() });
      }
    });

    if (queue.length === 0) {
      setStatusBanner({
        type: 'success',
        message: 'جميع النصوص في محتوى الصفحة الرئيسية مترجمة بالفعل!',
      });
      return;
    }

    setBatchTranslating(true);
    try {
      const results: Record<string, { th: string; en: string }> = {};
      for (let i = 0; i < queue.length; i += 20) {
        const chunk = queue.slice(i, i + 20);
        const partial = await translateBatchWithAI(chunk, geminiApiKey);
        Object.assign(results, partial);
      }

      const nextBlocks = userBlocks.map((b) => {
        const titleTr = results[`blk::${b.id}::title`];
        const bodyTr = results[`blk::${b.id}::body`];
        const btnTr = results[`blk::${b.id}::buttonLabel`];
        const badgeTr = results[`blk::${b.id}::badgeText`];
        const nextSlides = Array.isArray(b.slides)
          ? b.slides.map((sl, sIdx) => {
              const slTr = results[`slide::${b.id}::${sIdx}`];
              if (!slTr) return sl;
              return {
                ...sl,
                captionTh: sl.captionTh?.trim() || slTr.th || '',
                captionEn: sl.captionEn?.trim() || slTr.en || '',
              };
            })
          : b.slides;
        return {
          ...b,
          titleTh: b.titleTh?.trim() || titleTr?.th || '',
          titleEn: b.titleEn?.trim() || titleTr?.en || '',
          bodyTh: b.bodyTh?.trim() || bodyTr?.th || '',
          bodyEn: b.bodyEn?.trim() || bodyTr?.en || '',
          buttonLabelTh: b.buttonLabelTh?.trim() || btnTr?.th || '',
          buttonLabelEn: b.buttonLabelEn?.trim() || btnTr?.en || '',
          badgeTextTh: b.badgeTextTh?.trim() || badgeTr?.th || '',
          badgeTextEn: b.badgeTextEn?.trim() || badgeTr?.en || '',
          slides: nextSlides,
        };
      });
      onUpdateBlocks(nextBlocks);

      if (courseSchedule && onUpdateCourseSchedule) {
        let changedSched = false;
        const nextProgs = (courseSchedule.programs || []).map((p) => {
          const nTr = results[`prog::${p.id}::name`];
          const wtTr = results[`prog::${p.id}::welcomeTitle`];
          const wmTr = results[`prog::${p.id}::welcomeMessage`];
          if (nTr || wtTr || wmTr) changedSched = true;
          return {
            ...p,
            nameTh: p.nameTh?.trim() || nTr?.th || '',
            nameEn: p.nameEn?.trim() || nTr?.en || '',
            welcomeTitleTh: p.welcomeTitleTh?.trim() || wtTr?.th || '',
            welcomeTitleEn: p.welcomeTitleEn?.trim() || wtTr?.en || '',
            welcomeMessageTh: p.welcomeMessageTh?.trim() || wmTr?.th || '',
            welcomeMessageEn: p.welcomeMessageEn?.trim() || wmTr?.en || '',
          };
        });
        const nextCls = (courseSchedule.classrooms || []).map((c) => {
          const cTr = results[`cls::${c.id}::name`];
          if (cTr) changedSched = true;
          return {
            ...c,
            nameTh: c.nameTh?.trim() || cTr?.th || '',
            nameEn: c.nameEn?.trim() || cTr?.en || '',
          };
        });
        if (changedSched) {
          onUpdateCourseSchedule({ ...courseSchedule, programs: nextProgs, classrooms: nextCls });
          setScheduleDirty(true);
        }
      }

      setHomeUiTexts((prev) => {
        const next = { ...prev };
        HOME_UI_TEXT_METADATA.forEach((m) => {
          const uiTr = results[`ui::${m.key}`];
          if (uiTr && next[m.key]) {
            next[m.key] = {
              ar: next[m.key].ar,
              th: next[m.key].th?.trim() || uiTr.th || '',
              en: next[m.key].en?.trim() || uiTr.en || '',
            };
          }
        });
        saveLocalHomeUiTexts(next);
        onUpdateHomeUiTexts?.(next);
        return next;
      });

      setStatusBanner({
        type: 'success',
        message: `تمت ترجمة ${Object.keys(results).length} نصاً تلقائياً. اضغط «حفظ ومزامنة إلى الشيت» لاعتماد الترجمة سحابياً.`,
      });
    } finally {
      setBatchTranslating(false);
    }
  };

  const activeCount = userBlocks.filter((b) => b.enabled).length;

  return (
    <div className="space-y-5 font-cairo">
      {/* Header & Cloud Actions */}
      <div className="bg-white rounded-3xl p-5 sm:p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                إدارة محتوى الصفحة الرئيسية (ورقة محتوى_الرئيسية)
              </h2>
              <p className="text-xs text-slate-500">
                أضف إعلانات، معارض صور متحركة، فيديوهات تعريفية، وروابط سريعة لتظهر للطلاب أسفل بطاقة الترحيب والحضور.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-extrabold">
              المفعّل: {activeCount} / {userBlocks.length}
            </span>
            <button
              type="button"
              onClick={handlePullFromCloud}
              disabled={isPulling}
              className="px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isPulling ? 'animate-spin' : ''}`} />
              <span>جلب من الشيت</span>
            </button>
            <button
              type="button"
              onClick={handleSyncToCloud}
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ ومزامنة إلى الشيت'}</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Switcher (Content Builder vs Translation Tab) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setInnerTab('content')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              innerTab === 'content'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>إدارة العناصر والشريط العلوي</span>
          </button>
          <button
            type="button"
            onClick={() => setInnerTab('translations')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              innerTab === 'translations'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>🌐 ترجمة المحتوى والواجهة</span>
            {missingHomeTrCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-black tabular-nums ${
                  innerTab === 'translations'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {missingHomeTrCount} ناقص
              </span>
            )}
          </button>
        </div>

        {/* Navbar Visibility Controls (إظهار/إخفاء أزرار الشريط العلوي بأيقونة بدون نص) */}
        {innerTab === 'content' && (
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800">
                التحكم بإظهار أزرار الشريط العلوي للطلاب
              </div>
            <span className="text-[11px] font-semibold text-slate-500">
              اضغط على أيقونة العين لإظهار أو إخفاء كل زر في الشريط العلوي
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                {
                  key: 'showLessons' as const,
                  label: 'زر دروس',
                  icon: <BookOpen className="w-4 h-4 text-indigo-600" />,
                  activeCls: 'border-indigo-200 bg-white',
                  btnActiveCls: 'bg-indigo-600 text-white hover:bg-indigo-700',
                },
                {
                  key: 'showVideo' as const,
                  label: 'زر فيديو',
                  icon: <Film className="w-4 h-4 text-slate-800" />,
                  activeCls: 'border-slate-300 bg-white',
                  btnActiveCls: 'bg-slate-900 text-white hover:bg-slate-800',
                },
                {
                  key: 'showSchedule' as const,
                  label: 'زر جدول الدروس',
                  icon: <Calendar className="w-4 h-4 text-teal-600" />,
                  activeCls: 'border-teal-200 bg-white',
                  btnActiveCls: 'bg-teal-600 text-white hover:bg-teal-700',
                },
              ] as const
            ).map((item) => {
              const isVisible = Boolean(navbarControls[item.key]);
              return (
                <div
                  key={item.key}
                  className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                    isVisible ? item.activeCls : 'border-slate-200 bg-slate-100/70 opacity-85'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                      {item.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {item.label}
                      </div>
                      <div className="text-[10px] font-bold text-slate-500">
                        {isVisible ? 'ظاهر في الشريط العلوي' : 'مخفي عن الطلاب'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleNavbarButton(item.key)}
                    title={isVisible ? `إخفاء ${item.label}` : `إظهار ${item.label}`}
                    aria-label={isVisible ? `إخفاء ${item.label}` : `إظهار ${item.label}`}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-2xs ${
                      isVisible
                        ? item.btnActiveCls
                        : 'bg-white border border-slate-300 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        )}

        {!scriptSupported && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              تحتاج إلى نسخ كود Google Apps Script المحدّث من تبويب إعدادات Google Sheets ونشر إصدار جديد (New version) لدعم ورقة «محتوى_الرئيسية».
            </span>
          </div>
        )}

        {statusBanner && (
          <div
            className={`p-3 rounded-2xl border text-xs font-bold flex items-center justify-between gap-2 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusBanner.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>{statusBanner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* TRANSLATIONS TAB */}
      {innerTab === 'translations' && (
        <div className="space-y-5">
          {/* Toolbar: Search, Filter & Batch AI */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={trSearch}
                  onChange={(e) => setTrSearch(e.target.value)}
                  placeholder="ابحث في نصوص العناصر أو أزرار الواجهة..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={batchTranslating || missingHomeTrCount === 0}
                  onClick={handleBatchTranslateMissingHome}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {batchTranslating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <AiSparkles className="w-4 h-4" />
                  )}
                  <span>
                    {batchTranslating
                      ? 'جاري الترجمة بالذكاء الاصطناعي...'
                      : `ترجمة الناقص بالذكاء الاصطناعي (${missingHomeTrCount})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveLocalHomeUiTexts(DEFAULT_HOME_UI_TEXTS);
                    setHomeUiTexts(DEFAULT_HOME_UI_TEXTS);
                    onUpdateHomeUiTexts?.(DEFAULT_HOME_UI_TEXTS);
                    setStatusBanner({
                      type: 'success',
                      message: 'تمت استعادة النصوص الثابتة الافتراضية لبطاقة الترحيب وبطاقات الرئيسية.',
                    });
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ضبط النصوص الثابتة</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'عرض الكل' },
                  { id: 'missing', label: `ناقص ترجمة (${missingHomeTrCount})` },
                  { id: 'variable', label: `النصوص المتغيرة والترحيب (${userBlocks.length + programsList.length})` },
                  { id: 'static', label: `بطاقة الترحيب والأزرار الثابتة (${HOME_UI_TEXT_METADATA.length})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTrFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                    trFilter === f.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* 0. Variable Program/Classroom Names & Welcome Card Messages */}
          {courseSchedule && onUpdateCourseSchedule && (trFilter === 'all' || trFilter === 'missing' || trFilter === 'variable') && programsList.length > 0 && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    ترجمة نصوص البرامج والفصول ورسائل الترحيب (بطاقة الترحيب)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    أسماء البرامج والفصول وعناوين ورسائل الترحيب المتغيرة التي تظهر داخل بطاقة الترحيب لكل مشترك.
                  </p>
                </div>
                {scheduleDirty && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-extrabold">
                    تعديلات غير محفوظة — اضغط حفظ
                  </span>
                )}
              </div>

              <div className="space-y-3">
                {programsList
                  .filter((p) => {
                    const q = trSearch.trim().toLowerCase();
                    const clsForProg = classroomsList.filter((c) => c.programId === p.id);
                    const hasMissing =
                      (p.name?.trim() && (!p.nameTh?.trim() || !p.nameEn?.trim())) ||
                      (p.welcomeTitle?.trim() && (!p.welcomeTitleTh?.trim() || !p.welcomeTitleEn?.trim())) ||
                      (p.welcomeMessage?.trim() && (!p.welcomeMessageTh?.trim() || !p.welcomeMessageEn?.trim())) ||
                      clsForProg.some((c) => c.name?.trim() && (!c.nameTh?.trim() || !c.nameEn?.trim()));
                    if (trFilter === 'missing' && !hasMissing) return false;
                    if (!q) return true;
                    return [
                      p.name, p.nameTh, p.nameEn,
                      p.welcomeTitle, p.welcomeTitleTh, p.welcomeTitleEn,
                      p.welcomeMessage, p.welcomeMessageTh, p.welcomeMessageEn,
                      ...clsForProg.flatMap((c) => [c.name, c.nameTh, c.nameEn]),
                    ]
                      .filter(Boolean)
                      .some((v) => String(v).toLowerCase().includes(q));
                  })
                  .map((prog) => {
                    const pCol = PROGRAM_COLOR_META[prog.color || 'emerald'];
                    const progClassrooms = classroomsList.filter((c) => c.programId === prog.id);
                    const progFields: {
                      label: string;
                      arKey: 'name' | 'welcomeTitle' | 'welcomeMessage';
                      thKey: 'nameTh' | 'welcomeTitleTh' | 'welcomeMessageTh';
                      enKey: 'nameEn' | 'welcomeTitleEn' | 'welcomeMessageEn';
                      multiline?: boolean;
                    }[] = [
                      { label: 'اسم البرنامج', arKey: 'name', thKey: 'nameTh', enKey: 'nameEn' },
                      { label: 'عنوان رسالة الترحيب', arKey: 'welcomeTitle', thKey: 'welcomeTitleTh', enKey: 'welcomeTitleEn' },
                      { label: 'نص رسالة الترحيب', arKey: 'welcomeMessage', thKey: 'welcomeMessageTh', enKey: 'welcomeMessageEn', multiline: true },
                    ];

                    return (
                      <div
                        key={prog.id}
                        className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-3"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${pCol.dotBg}`} />
                          <span className="text-xs font-extrabold text-slate-900">{prog.name}</span>
                        </div>

                        <div className="space-y-2.5">
                          {progFields.map((pf) => {
                            const arVal = prog[pf.arKey] || '';
                            const thVal = prog[pf.thKey] || '';
                            const enVal = prog[pf.enKey] || '';
                            const busyKey = `prog_${prog.id}_${pf.thKey}`;
                            const isBusy = translatingKey === busyKey;
                            return (
                              <div key={pf.arKey} className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-slate-700">{pf.label}</span>
                                  <button
                                    type="button"
                                    disabled={!arVal.trim() || isBusy}
                                    onClick={() => handleTranslateProgramField(prog.id, arVal, pf.thKey, pf.enKey)}
                                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                  >
                                    {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <AiSparkles className="w-3 h-3" />}
                                    <span>ترجمة تلقائية</span>
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                  {pf.multiline ? (
                                    <>
                                      <textarea rows={2} value={arVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.arKey]: e.target.value })} placeholder="العربية (AR)" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                      <textarea rows={2} dir="ltr" value={thVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.thKey]: e.target.value })} placeholder="คำแปลภาษาไทย..." className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                      <textarea rows={2} dir="ltr" value={enVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.enKey]: e.target.value })} placeholder="English translation..." className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                    </>
                                  ) : (
                                    <>
                                      <input type="text" value={arVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.arKey]: e.target.value })} placeholder="العربية (AR)" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold" />
                                      <input type="text" dir="ltr" value={thVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.thKey]: e.target.value })} placeholder="คำแปลภาษาไทย..." className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                      <input type="text" dir="ltr" value={enVal} onChange={(e) => updateProgramTrField(prog.id, { [pf.enKey]: e.target.value })} placeholder="English translation..." className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })}

                          {progClassrooms.map((cls) => {
                            const clsBusy = translatingKey === `cls_${cls.id}_name`;
                            return (
                              <div key={cls.id} className="p-3 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-teal-900 inline-flex items-center gap-1.5">
                                    <Building2 className="w-3.5 h-3.5" />
                                    <span>اسم الفصل: {cls.name}</span>
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!cls.name?.trim() || clsBusy}
                                    onClick={() => handleTranslateClassroomName(cls.id, cls.name)}
                                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                  >
                                    {clsBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <AiSparkles className="w-3 h-3" />}
                                    <span>ترجمة تلقائية</span>
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                  <input type="text" value={cls.name || ''} onChange={(e) => updateClassroomTrField(cls.id, { name: e.target.value })} placeholder="اسم الفصل (AR)" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold" />
                                  <input type="text" dir="ltr" value={cls.nameTh || ''} onChange={(e) => updateClassroomTrField(cls.id, { nameTh: e.target.value })} placeholder="ชื่อห้องเรียน (TH)" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                  <input type="text" dir="ltr" value={cls.nameEn || ''} onChange={(e) => updateClassroomTrField(cls.id, { nameEn: e.target.value })} placeholder="Classroom Name (EN)" className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* 1. Variable Blocks Translations */}
          {(trFilter === 'all' || trFilter === 'missing' || trFilter === 'variable') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-extrabold text-slate-900">
                  النصوص المتغيرة لبطاقات الرئيسية (العناوين، النصوص، الأزرار، الشرائح)
                </h3>
                <span className="text-[11px] font-bold text-slate-500">
                  التعديل هنا يحدّث العربي واللغتين مباشرةً
                </span>
              </div>

              {(() => {
                const matchedBlocks = userBlocks.filter((b) => {
                  const q = trSearch.trim().toLowerCase();
                  const hasMissing =
                    (b.title?.trim() && (!b.titleTh?.trim() || !b.titleEn?.trim())) ||
                    (b.body?.trim() && (!b.bodyTh?.trim() || !b.bodyEn?.trim())) ||
                    (b.buttonLabel?.trim() && (!b.buttonLabelTh?.trim() || !b.buttonLabelEn?.trim())) ||
                    (b.badgeText?.trim() && (!b.badgeTextTh?.trim() || !b.badgeTextEn?.trim())) ||
                    (b.slides || []).some((sl) => sl.caption?.trim() && (!sl.captionTh?.trim() || !sl.captionEn?.trim()));
                  if (trFilter === 'missing' && !hasMissing) return false;
                  if (!q) return true;
                  return [
                    b.title, b.titleTh, b.titleEn,
                    b.body, b.bodyTh, b.bodyEn,
                    b.buttonLabel, b.buttonLabelTh, b.buttonLabelEn,
                    b.badgeText, b.badgeTextTh, b.badgeTextEn,
                    ...(b.slides || []).flatMap((s) => [s.caption, s.captionTh, s.captionEn]),
                  ]
                    .filter(Boolean)
                    .some((v) => String(v).toLowerCase().includes(q));
                });

                if (matchedBlocks.length === 0) {
                  return (
                    <div className="bg-white rounded-2xl p-6 border border-dashed border-slate-200 text-center text-xs font-bold text-slate-400">
                      لا توجد عناصر متغيرة مطابقة للبحث أو الفلتر الحالي.
                    </div>
                  );
                }

                return matchedBlocks.map((blk) => {
                  const tMeta = BLOCK_TYPE_META[blk.type];
                  const fieldRows: {
                    label: string;
                    arKey: 'title' | 'body' | 'buttonLabel' | 'badgeText';
                    thKey: 'titleTh' | 'bodyTh' | 'buttonLabelTh' | 'badgeTextTh';
                    enKey: 'titleEn' | 'bodyEn' | 'buttonLabelEn' | 'badgeTextEn';
                    multiline?: boolean;
                  }[] = [
                    { label: 'العنوان', arKey: 'title', thKey: 'titleTh', enKey: 'titleEn' },
                    { label: 'النص / الوصف', arKey: 'body', thKey: 'bodyTh', enKey: 'bodyEn', multiline: true },
                    { label: 'نص زر الرابط', arKey: 'buttonLabel', thKey: 'buttonLabelTh', enKey: 'buttonLabelEn' },
                    { label: 'الوسم / الشارة', arKey: 'badgeText', thKey: 'badgeTextTh', enKey: 'badgeTextEn' },
                  ];
                  return (
                    <div
                      key={blk.id}
                      className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-2xs space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${tMeta.pillCls}`}>
                            {tMeta.labelAr}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900">
                            {blk.title || 'عنصر بدون عنوان'}
                          </span>
                        </div>
                        {!blk.enabled && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-bold">
                            مخفي حالياً
                          </span>
                        )}
                      </div>

                      <div className="space-y-3">
                        {fieldRows.map((fr) => {
                          const arVal = blk[fr.arKey] || '';
                          const thVal = blk[fr.thKey] || '';
                          const enVal = blk[fr.enKey] || '';
                          if (!arVal.trim() && !thVal.trim() && !enVal.trim() && fr.arKey !== 'title') {
                            return null;
                          }
                          const busyKey = `${blk.id}_${fr.thKey}`;
                          const isTranslating = translatingKey === busyKey;
                          return (
                            <div
                              key={fr.arKey}
                              className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold text-slate-700">{fr.label}</span>
                                <button
                                  type="button"
                                  disabled={!arVal.trim() || isTranslating}
                                  onClick={() =>
                                    handleTranslateBlockField(blk.id, arVal, fr.thKey, fr.enKey)
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                >
                                  {isTranslating ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <AiSparkles className="w-3 h-3" />
                                  )}
                                  <span>ترجمة تلقائية</span>
                                </button>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 block mb-1">العربية (AR)</label>
                                  {fr.multiline ? (
                                    <textarea
                                      rows={2}
                                      value={arVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.arKey, e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      value={arVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.arKey, e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                                    />
                                  )}
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 block mb-1">التايلاندية (ไทย)</label>
                                  {fr.multiline ? (
                                    <textarea
                                      rows={2}
                                      dir="ltr"
                                      value={thVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.thKey, e.target.value)}
                                      placeholder="คำแปลภาษาไทย..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={thVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.thKey, e.target.value)}
                                      placeholder="คำแปลภาษาไทย..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  )}
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold text-slate-500 block mb-1">الإنجليزية (EN)</label>
                                  {fr.multiline ? (
                                    <textarea
                                      rows={2}
                                      dir="ltr"
                                      value={enVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.enKey, e.target.value)}
                                      placeholder="English translation..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  ) : (
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={enVal}
                                      onChange={(e) => updateBlockField(blk.id, fr.enKey, e.target.value)}
                                      placeholder="English translation..."
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {blk.type === 'slideshow' &&
                          (blk.slides || []).map((sl, sIdx) => {
                            if (!sl.caption?.trim() && !sl.captionTh?.trim() && !sl.captionEn?.trim()) {
                              return null;
                            }
                            const slideBusyKey = `${blk.id}_slide_${sIdx}`;
                            const isSlideTr = translatingKey === slideBusyKey;
                            return (
                              <div
                                key={sIdx}
                                className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-200/70 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-extrabold text-indigo-950">
                                    تعليق الشريحة #{sIdx + 1}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!sl.caption?.trim() || isSlideTr}
                                    onClick={() =>
                                      handleTranslateSlideCaption(blk.id, sIdx, sl.caption || '')
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                  >
                                    {isSlideTr ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <AiSparkles className="w-3 h-3" />
                                    )}
                                    <span>ترجمة الشريحة</span>
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                  <div>
                                    <label className="text-[10px] font-bold text-slate-500 block mb-1">العربية (AR)</label>
                                    <input
                                      type="text"
                                      value={sl.caption || ''}
                                      onChange={(e) => updateSlideCaption(blk.id, sIdx, 'caption', e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-bold text-slate-500 block mb-1">التايلاندية (ไทย)</label>
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={sl.captionTh || ''}
                                      onChange={(e) => updateSlideCaption(blk.id, sIdx, 'captionTh', e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-bold text-slate-500 block mb-1">الإنجليزية (EN)</label>
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={sl.captionEn || ''}
                                      onChange={(e) => updateSlideCaption(blk.id, sIdx, 'captionEn', e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          )}

          {/* 2. Static Home Showcase & Welcome Card UI Translations */}
          {(trFilter === 'all' || trFilter === 'missing' || trFilter === 'static') && (
            <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    نصوص بطاقة الترحيب وأزرار الواجهة الثابتة
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    جميع نصوص بطاقة الترحيب العلوية وأزرارها، بالإضافة إلى تسميات بطاقات المحتوى الرئيسية.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: 'الكل' },
                    { id: 'بطاقة الترحيب', label: 'بطاقة الترحيب' },
                    { id: 'أزرار بطاقة الترحيب', label: 'أزرار بطاقة الترحيب' },
                    { id: 'بطاقات المحتوى', label: 'بطاقات المحتوى' },
                  ].map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setStaticGroupFilter(g.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer border ${
                        staticGroupFilter === g.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                {HOME_UI_TEXT_METADATA.filter((meta) => {
                  if (staticGroupFilter !== 'all' && meta.group !== staticGroupFilter) return false;
                  const e = homeUiTexts[meta.key];
                  if (trFilter === 'missing' && e?.ar?.trim() && e.th?.trim() && e.en?.trim()) {
                    return false;
                  }
                  const q = trSearch.trim().toLowerCase();
                  if (!q) return true;
                  return [meta.labelAr, meta.group, meta.key, e?.ar, e?.th, e?.en]
                    .filter(Boolean)
                    .some((v) => String(v).toLowerCase().includes(q));
                }).map((meta) => {
                  const entry = homeUiTexts[meta.key] || { ar: '', th: '', en: '' };
                  const isBusy = translatingKey === `ui_${meta.key}`;
                  return (
                    <div
                      key={meta.key}
                      className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {meta.group && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-900 text-[10px] font-extrabold">
                              {meta.group}
                            </span>
                          )}
                          <div>
                            <div className="text-xs font-extrabold text-slate-900">{meta.labelAr}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{meta.key}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!entry.ar?.trim() || isBusy}
                          onClick={() => handleTranslateStaticUiItem(meta.key, entry.ar)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <AiSparkles className="w-3 h-3" />
                          )}
                          <span>ترجمة تلقائية</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">العربية (AR)</label>
                          <input
                            type="text"
                            value={entry.ar}
                            onChange={(e) => updateUiTextEntry(meta.key, 'ar', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">التايلاندية (ไทย)</label>
                          <input
                            type="text"
                            dir="ltr"
                            value={entry.th}
                            onChange={(e) => updateUiTextEntry(meta.key, 'th', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">الإنجليزية (EN)</label>
                          <input
                            type="text"
                            dir="ltr"
                            value={entry.en}
                            onChange={(e) => updateUiTextEntry(meta.key, 'en', e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Save Reminder Footer */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSyncToCloud}
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? 'جاري الحفظ...' : 'حفظ ومزامنة جميع الترجمات إلى الشيت'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Editor Grid */}
      {innerTab === 'content' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form Builder */}
        <form
          onSubmit={handleSaveBlockForm}
          className="lg:col-span-5 bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-4 h-fit"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              {editingId ? 'تعديل كتلة محتوى' : 'إضافة كتلة محتوى جديدة'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                إلغاء التعديل
              </button>
            )}
          </div>

          {/* Type Selector */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-600">نوع المحتوى</label>
            <div className="grid grid-cols-2 gap-2">
              {(['announcement', 'slideshow', 'video', 'link'] as HomeBlockType[]).map((t) => {
                const active = blockType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBlockType(t)}
                    className={`p-2.5 rounded-xl border text-right text-xs font-extrabold transition-all cursor-pointer ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {BLOCK_TYPE_META[t].labelAr}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">{BLOCK_TYPE_META[blockType].descAr}</p>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600">العنوان</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: إعلان بدء المستوى الثاني..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600">
              {blockType === 'slideshow' ? 'وصف مختصر (اختياري)' : 'النص / الوصف'}
            </label>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="اكتب نص الإعلان أو وصف الفيديو أو الرابط..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold resize-y"
            />
          </div>

          {blockType !== 'slideshow' && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">
                {blockType === 'video'
                  ? 'رابط الفيديو (YouTube أو Google Drive أو MP4)'
                  : 'رابط صورة مرفقة (اختياري — رابط مباشر أو Drive)'}
              </label>
              <input
                type="text"
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder={
                  blockType === 'video'
                    ? 'https://www.youtube.com/watch?v=... أو رابط Drive'
                    : 'https://... أو رابط صورة Google Drive'
                }
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
          )}

          {blockType === 'slideshow' && (
            <div className="p-3.5 rounded-2xl bg-indigo-50/60 border border-indigo-200 space-y-3">
              <div className="text-xs font-extrabold text-indigo-950">
                شرائح الصور ({slides.length})
              </div>
              {slides.length > 0 && (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {slides.map((sl, idx) => (
                    <div
                      key={idx}
                      className="p-2 rounded-xl bg-white border border-indigo-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <img
                          src={getDirectImageUrl(sl.imageUrl)}
                          alt=""
                          className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800 truncate">
                            {sl.caption || `شريحة ${idx + 1}`}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate font-mono" dir="ltr">
                            {sl.imageUrl}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSlides((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-indigo-200/70">
                <input
                  type="text"
                  value={newSlideImg}
                  onChange={(e) => setNewSlideImg(e.target.value)}
                  placeholder="رابط الصورة (مباشر أو Google Drive)"
                  dir="ltr"
                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-mono"
                />
                <input
                  type="text"
                  value={newSlideCaption}
                  onChange={(e) => setNewSlideCaption(e.target.value)}
                  placeholder="تعليق أو عنوان فوق الشريحة (اختياري)"
                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs"
                />
                <input
                  type="text"
                  value={newSlideLink}
                  onChange={(e) => setNewSlideLink(e.target.value)}
                  placeholder="رابط عند الضغط على الشريحة (اختياري https://...)"
                  dir="ltr"
                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleAddSlide}
                  className="w-full py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  + إضافة شريحة إلى المعرض
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">الرابط الخارجي (اختياري)</label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://..."
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">نص زر الرابط (اختياري)</label>
              <input
                type="text"
                value={buttonLabel}
                onChange={(e) => setButtonLabel(e.target.value)}
                placeholder="مثال: افتح الملف"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">وسم / شارة (اختياري)</label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="مثال: مهم / جديد"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-600">لون البطاقة</label>
              <select
                value={accentColor}
                onChange={(e) =>
                  setAccentColor(e.target.value as NonNullable<HomeContentBlock['accentColor']>)
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
              >
                {(Object.keys(ACCENT_META) as NonNullable<HomeContentBlock['accentColor']>[]).map(
                  (c) => (
                    <option key={c} value={c}>
                      {ACCENT_META[c].labelAr}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {/* Target Program Selector (جميع البرامج أو برنامج محدد) */}
          <div className="p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-extrabold text-indigo-950 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>البرنامج المستهدف (لمن يظهر هذا المحتوى؟)</span>
              </label>
              <span className="text-[10px] font-bold text-indigo-700">
                {targetProgramIds.length === 0 ? 'يظهر للجميع' : `${targetProgramIds.length} محدد`}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTargetProgramIds([])}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer ${
                  targetProgramIds.length === 0
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                }`}
              >
                جميع البرامج (افتراضي)
              </button>

              {coursePrograms.map((prog) => {
                const selected = targetProgramIds.includes(prog.id);
                const pCol = PROGRAM_COLOR_META[prog.color || 'emerald'];
                return (
                  <button
                    key={prog.id}
                    type="button"
                    onClick={() => handleToggleTargetProgram(prog.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1.5 transition-all cursor-pointer ${
                      selected
                        ? `${pCol.activeBtn} shadow-2xs`
                        : 'bg-white text-slate-700 border-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        selected ? 'bg-white' : pCol.dotBg
                      }`}
                    />
                    <span>{prog.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <span className="text-xs font-extrabold text-slate-800">
              إظهار هذه الكتلة في الصفحة الرئيسية
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="w-5 h-5 text-emerald-600 rounded cursor-pointer"
            />
          </label>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{editingId ? 'تحديث العنصر في القائمة' : 'إضافة إلى القائمة'}</span>
          </button>
        </form>

        {/* Blocks List + Preview Filter + Live Order Controls */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                العناصر المضافة ({userBlocks.length})
              </h3>
              {previewProgramFilter !== 'ALL' && (
                <span className="text-[11px] font-bold text-indigo-700">
                  معاينة مفلترة — التعديل والحفظ يشمل كل العناصر
                </span>
              )}
            </div>

            {/* Preview Filter Bar by Program */}
            {coursePrograms.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-extrabold text-slate-500 px-1">
                  فلتر المعاينة:
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewProgramFilter('ALL')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-all ${
                    previewProgramFilter === 'ALL'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  عرض الكل ({userBlocks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewProgramFilter('GENERAL')}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer transition-all ${
                    previewProgramFilter === 'GENERAL'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  العام فقط
                </button>
                {coursePrograms.map((prog) => {
                  const pCol = PROGRAM_COLOR_META[prog.color || 'emerald'];
                  const active = previewProgramFilter === prog.id;
                  return (
                    <button
                      key={prog.id}
                      type="button"
                      onClick={() => setPreviewProgramFilter(prog.id)}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all flex items-center gap-1 ${
                        active
                          ? pCol.activeBtn
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          active ? 'bg-white' : pCol.dotBg
                        }`}
                      />
                      <span>معاينة: {prog.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {(() => {
              const filteredBlocks = userBlocks.filter((blk) => {
                const targets = (blk.programIds || []).filter((id) => id && id !== 'all');
                if (previewProgramFilter === 'ALL') return true;
                if (previewProgramFilter === 'GENERAL') return targets.length === 0;
                return targets.length === 0 || targets.includes(previewProgramFilter);
              });

              if (filteredBlocks.length === 0) {
                return (
                  <div className="py-12 text-center text-xs font-bold text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    {userBlocks.length === 0
                      ? 'لا توجد عناصر مضافة في محتوى الصفحة الرئيسية بعد. أضف أول إعلان أو فيديو أو رابط من النموذج الجانبي.'
                      : 'لا توجد عناصر مطابقة لفلتر البرنامج المختار.'}
                  </div>
                );
              }

              return (
                <div className="space-y-3">
                  {filteredBlocks.map((blk) => {
                    const realIdx = userBlocks.findIndex((x) => x.id === blk.id);
                    const tMeta = BLOCK_TYPE_META[blk.type];
                    const isConfirming = confirmDeleteId === blk.id;
                    const targets = (blk.programIds || []).filter((id) => id && id !== 'all');
                    return (
                      <div
                        key={blk.id}
                        className={`p-4 rounded-2xl border transition-all space-y-2 ${
                          blk.enabled
                            ? 'bg-white border-slate-200 shadow-2xs'
                            : 'bg-slate-50/70 border-slate-200 opacity-65'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${tMeta.pillCls}`}>
                                {tMeta.labelAr}
                              </span>
                              {targets.length === 0 ? (
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                  جميع البرامج
                                </span>
                              ) : (
                                targets.map((pid) => {
                                  const pObj = coursePrograms.find((p) => p.id === pid);
                                  const pCol = PROGRAM_COLOR_META[pObj?.color || 'indigo'];
                                  return (
                                    <span
                                      key={pid}
                                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${pCol.pillBg} ${pCol.pillText} ${pCol.pillBorder}`}
                                    >
                                      {pObj?.name || pid}
                                    </span>
                                  );
                                })
                              )}
                              {blk.badgeText && (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-bold">
                                  {blk.badgeText}
                                </span>
                              )}
                              {!blk.enabled && (
                                <span className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-600 text-[10px] font-bold">
                                  مخفي
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-extrabold text-slate-900">
                              {blk.title}
                            </div>
                            {blk.body && (
                              <div className="text-xs text-slate-600 line-clamp-2">{blk.body}</div>
                            )}
                            {blk.type === 'slideshow' && (
                              <div className="text-[11px] font-bold text-indigo-700">
                                عدد الشرائح: {blk.slides?.length || 0}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(blk.id, -1)}
                              disabled={realIdx <= 0}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="تحريك للأعلى"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveBlock(blk.id, 1)}
                              disabled={realIdx < 0 || realIdx >= userBlocks.length - 1}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                              title="تحريك للأسفل"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleEnabled(blk.id)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              title={blk.enabled ? 'إخفاء مؤقتاً' : 'إظهار'}
                            >
                              {blk.enabled ? (
                                <Eye className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditBlock(blk)}
                              className="p-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                              title="تعديل"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBlock(blk.id)}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  لا
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(blk.id)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
