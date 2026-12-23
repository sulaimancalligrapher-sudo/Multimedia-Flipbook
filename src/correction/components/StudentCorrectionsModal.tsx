import React, { useState } from 'react';
import {
  X,
  RefreshCw,
  Award,
  CheckCircle2,
  RotateCcw,
  Clock,
  Volume2,
  Video,
  Image as ImageIcon,
  ExternalLink,
  MessageSquare,
} from 'lucide-react';
import { TeacherCorrectionRecord } from '../bridge/types';
import { dedupeMediaUrls, getAlternativeAudioUrls, getDirectImageUrl } from '../utils/mediaUrl';
import {
  DEFAULT_TRANSLATIONS,
  SupportedLang,
  TranslationItem,
  getTranslatedString,
} from '../bridge/translations';
import { CorrectionVideoPlayer } from './CorrectionVideoPlayer';

interface StudentCorrectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentId: string;
  studentName: string;
  corrections: TeacherCorrectionRecord[];
  onRefresh: () => Promise<void> | void;
  currentLang?: SupportedLang;
  translations?: TranslationItem[];
}

export const StudentCorrectionsModal: React.FC<StudentCorrectionsModalProps> = ({
  isOpen,
  onClose,
  studentId,
  studentName,
  corrections,
  onRefresh,
  currentLang = 'ar',
  translations,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const tr = (key: string, fallback: string) =>
    getTranslatedString(key, currentLang, translations || DEFAULT_TRANSLATIONS, fallback);

  if (!isOpen) return null;

  const exerciseLabels: Record<TeacherCorrectionRecord['exerciseType'], string> = {
    writing: tr('corr_type_writing', 'تمرين الكتابة'),
    pronunciation: tr('corr_type_pronunciation', 'تمرين النطق'),
    video: tr('corr_type_video', 'فيديو تفاعلي'),
    dictation: tr('corr_type_dictation', 'تمرين الإملاء'),
  };

  const handleRefreshClick = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      dir={currentLang === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[110] bg-slate-950/70 backdrop-blur-xs overflow-y-auto flex items-start sm:items-center justify-center p-2.5 sm:p-5 font-cairo"
    >
      <div className="my-auto bg-slate-50 rounded-3xl max-w-3xl lg:max-w-4xl w-full max-h-[calc(100dvh-16px)] sm:max-h-[88dvh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-start">
        {/* Header */}
        <header className="px-5 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {tr('corr_modal_title', 'تصحيحات وملاحظات المعلم')}
              </h2>
              <div className="text-xs text-slate-500 font-semibold">
                {studentName} {studentId ? `· #${studentId}` : ''} · {corrections.length}{' '}
                {tr('corr_count_suffix', 'تصحيح')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshClick}
              disabled={refreshing}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{tr('corr_refresh_btn', 'تحديث')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              title={tr('corr_close_btn', 'إغلاق')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
          {corrections.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-extrabold text-slate-800">
                {tr('corr_empty_title', 'لا توجد تصحيحات محفوظة من المعلم بعد')}
              </div>
              <p className="text-xs text-slate-500">
                {tr(
                  'corr_empty_desc',
                  'عند قيام المعلم بتصحيح واجباتك وإرسال الملاحظات أو الفيديو، ستظهر جميعها هنا مع إشعار تيليغرام.'
                )}
              </p>
            </div>
          ) : (
            corrections.map((c) => {
              const allImages = Array.from(
                new Set(
                  [c.correctedImageUrl, ...(c.additionalImages || [])]
                    .map((u) => (u || '').trim())
                    .filter(Boolean)
                )
              );

              const allAudios = Array.from(
                new Set(
                  [c.teacherAudioUrl, ...(c.teacherAudios || [])]
                    .map((u) => (u || '').trim())
                    .filter(Boolean)
                )
              );

              const allVideos = dedupeMediaUrls([
                c.teacherVideoUrl,
                ...(c.teacherVideos || []),
              ]);

              return (
                <article
                  key={c.id || c.submissionKey}
                  className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {c.lessonSubject} — {c.itemTitle}
                      </div>
                      <div className="text-[11px] text-slate-500 font-semibold flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{exerciseLabels[c.exerciseType] || c.exerciseType}</span>
                        {c.teacherName && (
                          <>
                            <span>·</span>
                            <span>
                              {tr('corr_teacher_prefix', 'المعلم:')} {c.teacherName}
                            </span>
                          </>
                        )}
                        {c.updatedAt && (
                          <>
                            <span>·</span>
                            <span className="font-mono">{c.updatedAt}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      {c.score !== undefined && (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-900 font-mono tabular-nums">
                          {c.score}%
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 ${
                          c.status === 'corrected'
                            ? 'text-emerald-700'
                            : c.status === 'retry'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {c.status === 'corrected' ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : c.status === 'retry' ? (
                          <RotateCcw className="w-4 h-4" />
                        ) : (
                          <Clock className="w-4 h-4" />
                        )}
                        <span>
                          {c.ratingLabel ||
                            (c.status === 'corrected'
                              ? tr('corr_status_corrected', 'مصحّح')
                              : c.status === 'retry'
                              ? tr('corr_status_retry', 'مطلوب إعادة المحاولة')
                              : tr('corr_status_pending', 'قيد المراجعة'))}
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* Celebratory / Alert Big Sticker Emblem */}
                  {c.stickerSymbol && (
                    <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 flex items-center gap-3">
                      <span className="text-4xl leading-none select-none">{c.stickerSymbol}</span>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {c.stickerLabel || tr('corr_sticker_default_title', 'تقييم المعلم')}
                        </div>
                        <div className="text-[11px] font-semibold text-amber-900">
                          {tr('corr_sticker_subtitle', 'ملصق خاص من المعلم على هذا الواجب')}
                        </div>
                      </div>
                    </div>
                  )}

                  {c.notes && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-800 whitespace-pre-line">
                      {c.notes}
                    </div>
                  )}

                  {/* Annotated & Additional Correction Images */}
                  {allImages.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                        <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          {allImages.length > 1
                            ? `${tr('corr_img_multi', 'صور تصحيح المعلم')} (${allImages.length}):`
                            : tr('corr_img_single', 'صورة تصحيح المعلم:')}
                        </span>
                      </div>
                      <div
                        className={`grid gap-2.5 ${
                          allImages.length > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        {allImages.map((imgUrl, idx) => (
                          <div
                            key={`${imgUrl}-${idx}`}
                            className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden"
                          >
                            <img
                              src={getDirectImageUrl(imgUrl)}
                              alt={`${tr('corr_img_single', 'صورة تصحيح المعلم')} ${idx + 1}`}
                              className="w-full max-h-72 object-contain"
                            />
                            <div className="px-3 py-1.5 bg-white border-t border-slate-100 flex justify-end">
                              <a
                                href={imgUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-bold text-emerald-700 underline inline-flex items-center gap-1"
                              >
                                <span>{tr('corr_open_full', 'فتح بحجم كامل')}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Teacher Voice Notes (1 or more) */}
                  {allAudios.length > 0 && (
                    <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2">
                      <div className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>
                          {allAudios.length > 1
                            ? `${tr('corr_audio_multi', 'ملاحظات المعلم الصوتية')} (${allAudios.length}):`
                            : tr('corr_audio_single', 'ملاحظة المعلم الصوتية:')}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {allAudios.map((audUrl, idx) => {
                          const candidates = getAlternativeAudioUrls(audUrl);
                          const src = candidates[0] || audUrl;
                          return (
                            <div key={`${audUrl}-${idx}`} className="flex items-center gap-2">
                              {allAudios.length > 1 && (
                                <span className="text-[11px] font-mono font-bold text-indigo-800 shrink-0">
                                  #{idx + 1}
                                </span>
                              )}
                              <audio controls src={src} className="w-full h-9" />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Cloudinary MP4 / Drive / YouTube Correction Videos (1 or more) */}
                  {allVideos.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                        <Video className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          {allVideos.length > 1
                            ? `${tr('corr_video_multi', 'فيديوهات الشرح والتصحيح')} (${allVideos.length}):`
                            : tr('corr_video_single', 'فيديو الشرح والتصحيح:')}
                        </span>
                      </div>
                      <div
                        className={
                          allVideos.length > 1
                            ? 'grid grid-cols-1 md:grid-cols-2 gap-3'
                            : 'max-w-2xl'
                        }
                      >
                        {allVideos.map((vidUrl, idx) => (
                          <CorrectionVideoPlayer
                            key={`${vidUrl}-${idx}`}
                            url={vidUrl}
                            label={
                              allVideos.length > 1
                                ? `${tr('corr_video_label', 'فيديو التصحيح')} #${idx + 1}`
                                : tr('corr_video_label', 'فيديو التصحيح')
                            }
                            hideExternalLink
                            hideDriveSwitch
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
