import { useMemo, useRef, useState } from 'react';
import {
  ImagePlus,
  Languages,
  Loader2,
  Move,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PdfCertificateConfig,
  PdfFontFamily,
  PdfSignatureConfig,
  PdfStampConfig,
  PdfTextAlign,
  SupportedCertLang,
} from '../types/pdfCertificates';
import {
  CERT_PLACEHOLDERS,
  interpolateCertificatePlaceholders,
  formatIssuedDate,
  translateCertText,
  uploadImageFileToDrive,
} from '../utils/pdfCertificatesEngine';
import type { StudentUnifiedReport } from '../utils/reportsPdf';

interface CertCanvasDesignerProps {
  adminToken: string;
  cert: PdfCertificateConfig;
  scopeKey: string;
  isOverridden: boolean;
  scopeOptions: { key: string; label: string }[];
  onChangeScope: (key: string) => void;
  onResetOverride: () => void;
  onUpdateCert: (updater: (prev: PdfCertificateConfig) => PdfCertificateConfig) => void;
  students: StudentUnifiedReport[];
  selectedStudentId: string;
  onSelectStudentId: (id: string) => void;
  onSaveStudentPhotos: (studentId: string, photoUrl: string, handwrittenNameUrl: string) => Promise<void>;
  resolveProgramName: (r: StudentUnifiedReport) => string;
  resolveClassroomName: (r: StudentUnifiedReport) => string;
  onNotice: (type: 'ok' | 'err', text: string) => void;
}

const FONT_OPTIONS: { value: PdfFontFamily; label: string }[] = [
  { value: 'Amiri', label: 'أميري (Amiri)' },
  { value: 'Cairo', label: 'كايرو (Cairo)' },
  { value: 'Aref Ruqaa', label: 'عارف رقعة (Aref Ruqaa)' },
];

const ALIGN_OPTIONS: { value: PdfTextAlign; label: string }[] = [
  { value: 'right', label: 'يمين' },
  { value: 'center', label: 'وسط' },
  { value: 'left', label: 'يسار' },
];

export default function CertCanvasDesigner({
  adminToken,
  cert,
  scopeKey,
  isOverridden,
  scopeOptions,
  onChangeScope,
  onResetOverride,
  onUpdateCert,
  students,
  selectedStudentId,
  onSelectStudentId,
  onSaveStudentPhotos,
  resolveProgramName,
  resolveClassroomName,
  onNotice,
}: CertCanvasDesignerProps) {
  const [langTab, setLangTab] = useState<SupportedCertLang | 'bilingual'>('ar');
  const [selectedTarget, setSelectedTarget] = useState<string>('photo'); // 'photo' | 'sig:id' | 'stamp:id'
  const [dragging, setDragging] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [savingStudentPhotos, setSavingStudentPhotos] = useState(false);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const selectedStudent = useMemo(
    () => students.find((s) => s.studentId === selectedStudentId) || students[0] || null,
    [students, selectedStudentId]
  );

  const [draftPhotoUrl, setDraftPhotoUrl] = useState('');
  const [draftHwUrl, setDraftHwUrl] = useState('');
  const [lastStudentSyncId, setLastStudentSyncId] = useState('');

  if (selectedStudent && selectedStudent.studentId !== lastStudentSyncId) {
    setLastStudentSyncId(selectedStudent.studentId);
    setDraftPhotoUrl(selectedStudent.photoUrl || '');
    setDraftHwUrl(selectedStudent.handwrittenNameUrl || '');
  }

  const effectivePhotoUrl = draftPhotoUrl || selectedStudent?.photoUrl || cert.samplePhotoUrl || '';
  const effectiveHwUrl = draftHwUrl || selectedStudent?.handwrittenNameUrl || cert.sampleHandwrittenNameUrl || '';

  const uploadToDrive = async (file: File, key: string, onDone: (url: string) => void) => {
    setUploadingKey(key);
    try {
      const url = await uploadImageFileToDrive(adminToken, file);
      if (!url) throw new Error('لم يُرجع رابط الصورة من Drive');
      onDone(url);
      onNotice('ok', 'تم رفع الصورة إلى Google Drive وربطها بنجاح.');
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'تعذر رفع الصورة إلى Google Drive.');
    } finally {
      setUploadingKey(null);
    }
  };

  const applyPosition = (clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const posX = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 1000) / 10));
    const posY = Math.max(0, Math.min(100, Math.round(((clientY - rect.top) / rect.height) * 1000) / 10));
    onUpdateCert((prev) => {
      if (selectedTarget === 'photo') {
        return { ...prev, studentPhoto: { ...prev.studentPhoto, posX, posY } };
      }
      if (selectedTarget.startsWith('sig:')) {
        const id = selectedTarget.slice(4);
        return {
          ...prev,
          signatures: prev.signatures.map((s) =>
            s.id === id ? { ...s, freePosition: true, posX, posY } : s
          ),
        };
      }
      if (selectedTarget.startsWith('stamp:')) {
        const id = selectedTarget.slice(6);
        return {
          ...prev,
          stamps: prev.stamps.map((st) =>
            st.id === id ? { ...st, freePosition: true, posX, posY } : st
          ),
        };
      }
      return prev;
    });
  };

  const insertToken = (token: string) => {
    onUpdateCert((prev) => {
      if (langTab === 'bilingual') {
        return {
          ...prev,
          bilingualSecondBodyText: prev.bilingualSecondBodyText
            ? `${prev.bilingualSecondBodyText} ${token}`
            : token,
        };
      }
      if (langTab === 'th') {
        return { ...prev, bodyTextTh: prev.bodyTextTh ? `${prev.bodyTextTh} ${token}` : token };
      }
      if (langTab === 'en') {
        return { ...prev, bodyTextEn: prev.bodyTextEn ? `${prev.bodyTextEn} ${token}` : token };
      }
      return { ...prev, bodyText: prev.bodyText ? `${prev.bodyText} ${token}` : token };
    });
  };

  const handleAutoTranslate = async (target: 'th' | 'en') => {
    setTranslating(true);
    try {
      const [subj, body] = await Promise.all([
        translateCertText(adminToken, cert.subjectText, target),
        translateCertText(adminToken, cert.bodyText, target),
      ]);
      onUpdateCert((prev) => {
        if (langTab === 'bilingual') {
          return {
            ...prev,
            bilingualSecondLang: target,
            bilingualSecondSubjectText: subj,
            bilingualSecondBodyText: body,
          };
        }
        return target === 'th'
          ? { ...prev, subjectTextTh: subj, bodyTextTh: body }
          : { ...prev, subjectTextEn: subj, bodyTextEn: body };
      });
      onNotice('ok', `تمت ترجمة نص الشهادة إلى ${target === 'th' ? 'التايلاندية' : 'الإنجليزية'} تلقائياً.`);
    } catch (err) {
      onNotice('err', err instanceof Error ? err.message : 'تعذر تنفيذ الترجمة التلقائية.');
    } finally {
      setTranslating(false);
    }
  };

  const previewSubject = useMemo(() => {
    const raw =
      langTab === 'th'
        ? cert.subjectTextTh || cert.subjectText
        : langTab === 'en'
        ? cert.subjectTextEn || cert.subjectText
        : cert.subjectText;
    return interpolateCertificatePlaceholders(raw, {
      studentName: selectedStudent?.studentName || 'أحمد محمد',
      studentId: selectedStudent?.studentId || '1001',
      programName: selectedStudent ? resolveProgramName(selectedStudent) : 'البرنامج التدريبي',
      classroomName: selectedStudent ? resolveClassroomName(selectedStudent) : 'الفصل الأول',
      overallPct: `${Math.round(selectedStudent?.overallScore ?? 94)}%`,
      grade: selectedStudent?.gradeLabel || 'ممتاز',
      issuedDate: formatIssuedDate(langTab === 'bilingual' ? 'ar' : langTab),
      attendanceDays: selectedStudent?.totalActivities ?? 12,
      completedLessons: selectedStudent
        ? Object.values(selectedStudent.modules).filter((m) => m.count > 0).length
        : 6,
      asHtml: false,
    });
  }, [cert, langTab, selectedStudent, resolveProgramName, resolveClassroomName]);

  const previewBodyLines = useMemo(() => {
    const raw =
      langTab === 'th'
        ? cert.bodyTextTh || cert.bodyText
        : langTab === 'en'
        ? cert.bodyTextEn || cert.bodyText
        : cert.bodyText;
    const txt = interpolateCertificatePlaceholders(raw, {
      studentName: selectedStudent?.studentName || 'أحمد محمد',
      studentId: selectedStudent?.studentId || '1001',
      programName: selectedStudent ? resolveProgramName(selectedStudent) : 'البرنامج التدريبي',
      classroomName: selectedStudent ? resolveClassroomName(selectedStudent) : 'الفصل الأول',
      overallPct: `${Math.round(selectedStudent?.overallScore ?? 94)}%`,
      grade: selectedStudent?.gradeLabel || 'ممتاز',
      issuedDate: formatIssuedDate(langTab === 'bilingual' ? 'ar' : langTab),
      attendanceDays: selectedStudent?.totalActivities ?? 12,
      completedLessons: selectedStudent
        ? Object.values(selectedStudent.modules).filter((m) => m.count > 0).length
        : 6,
      asHtml: false,
    });
    return txt.split('\n');
  }, [cert, langTab, selectedStudent, resolveProgramName, resolveClassroomName]);

  const isLandscape = cert.orientation !== 'portrait';
  const currentSubjectVal =
    langTab === 'bilingual'
      ? cert.bilingualSecondSubjectText || ''
      : langTab === 'th'
      ? cert.subjectTextTh || ''
      : langTab === 'en'
      ? cert.subjectTextEn || ''
      : cert.subjectText;
  const currentBodyVal =
    langTab === 'bilingual'
      ? cert.bilingualSecondBodyText || ''
      : langTab === 'th'
      ? cert.bodyTextTh || ''
      : langTab === 'en'
      ? cert.bodyTextEn || ''
      : cert.bodyText;

  return (
    <div className="space-y-5">
      {/* Scope selector (Default / Program / Classroom) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold text-slate-700">نطاق تصميم الشهادة:</span>
          <select
            value={scopeKey}
            onChange={(e) => onChangeScope(e.target.value)}
            className="text-xs font-bold border border-slate-300 rounded-xl px-3 py-2 bg-slate-50"
          >
            {scopeOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
          {scopeKey !== '__default__' && isOverridden && (
            <button
              type="button"
              onClick={onResetOverride}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              العودة للتصميم الافتراضي
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label className="font-bold text-slate-700">اتجاه الصفحة:</label>
          <select
            value={cert.orientation}
            onChange={(e) =>
              onUpdateCert((p) => ({
                ...p,
                orientation: e.target.value === 'portrait' ? 'portrait' : 'landscape',
              }))
            }
            className="border border-slate-300 rounded-xl px-2.5 py-1.5 font-bold bg-white"
          >
            <option value="landscape">أفقي (Landscape A4)</option>
            <option value="portrait">عمودي (Portrait A4)</option>
          </select>
        </div>
      </div>

      {/* Live interactive drag-and-drop canvas */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
            <Move className="w-4 h-4 text-amber-600" />
            <span>معاينة حيّة بالسحب والإفلات (اسحب الصورة أو التوقيع أو الختم مباشرةً — ويمكن وضع الختم فوق التوقيع)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedTarget('photo')}
              className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                selectedTarget === 'photo'
                  ? 'bg-amber-500 text-slate-950 border-amber-600'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              صورة الطالب
            </button>
            {cert.signatures.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelectedTarget(`sig:${s.id}`)}
                className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                  selectedTarget === `sig:${s.id}`
                    ? 'bg-indigo-600 text-white border-indigo-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {s.title || 'توقيع'}
              </button>
            ))}
            {cert.stamps.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setSelectedTarget(`stamp:${st.id}`)}
                className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer ${
                  selectedTarget === `stamp:${st.id}`
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {st.title || 'ختم'}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={canvasRef}
          onPointerMove={(e) => {
            if (dragging) applyPosition(e.clientX, e.clientY);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerLeave={() => setDragging(false)}
          dir={langTab === 'th' || langTab === 'en' ? 'ltr' : 'rtl'}
          className={`relative mx-auto w-full overflow-hidden rounded-xl border border-slate-300 bg-white shadow-inner select-none ${
            isLandscape ? 'max-w-[780px] aspect-[297/210]' : 'max-w-[500px] aspect-[210/297]'
          }`}
        >
          {cert.backgroundUrl && (
            <img
              src={cert.backgroundUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
            />
          )}
          {cert.showDefaultBorder !== false && !cert.frameUrl && (
            <div
              className="absolute inset-3 rounded-lg pointer-events-none"
              style={{ border: `4px double ${cert.subjectColor}` }}
            />
          )}
          {cert.frameUrl && (
            <img
              src={cert.frameUrl}
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none"
            />
          )}

          {/* Main text preview */}
          <div
            className="absolute inset-0 flex flex-col justify-between pointer-events-none"
            style={{
              padding: `${Math.round(cert.marginTop * 0.6)}px ${Math.round(cert.marginSide * 0.6)}px ${Math.round(cert.marginBottom * 0.6)}px`,
            }}
          >
            <div>
              <h3
                className="font-bold leading-snug"
                style={{
                  fontFamily: cert.subjectFontFamily,
                  color: cert.subjectColor,
                  fontSize: `${Math.max(12, Math.round(cert.subjectFontSize * 0.62))}px`,
                  textAlign: cert.subjectAlign,
                  transform: `translateY(${Math.round((cert.subjectOffsetY || 0) * 0.6)}px)`,
                }}
              >
                {previewSubject}
              </h3>
              <div
                className="mt-2 leading-relaxed whitespace-pre-line"
                style={{
                  fontFamily: cert.bodyFontFamily,
                  color: cert.bodyColor,
                  fontSize: `${Math.max(9, Math.round(cert.bodyFontSize * 0.6))}px`,
                  textAlign: cert.bodyAlign,
                  transform: `translateY(${Math.round((cert.bodyOffsetY || 0) * 0.6)}px)`,
                }}
              >
                {previewBodyLines.map((ln, idx) => (
                  <div key={idx}>{ln || '\u00A0'}</div>
                ))}
                {effectiveHwUrl && (
                  <img
                    src={effectiveHwUrl}
                    alt="الاسم بالخط"
                    className="inline-block mt-1 object-contain"
                    style={{ height: `${Math.round(cert.handwrittenNameHeight * 0.52)}px` }}
                  />
                )}
              </div>
              {langTab === 'bilingual' && (
                <div
                  dir="ltr"
                  className="mt-3 pt-2 border-t border-dashed border-slate-300 text-center"
                  style={{ fontSize: `${Math.max(8, Math.round((cert.bilingualSecondFontSize || 15) * 0.58))}px` }}
                >
                  <div className="font-bold" style={{ color: cert.subjectColor }}>
                    {cert.bilingualSecondSubjectText || 'Second Language Title'}
                  </div>
                  <div className="text-slate-700 mt-0.5 line-clamp-2">
                    {cert.bilingualSecondBodyText || 'Second language text appears underneath on the same page.'}
                  </div>
                </div>
              )}
            </div>
            {cert.footerImageUrl && (
              <img
                src={cert.footerImageUrl}
                alt=""
                className="w-full object-contain"
                style={{ height: `${Math.round(cert.footerImageHeight * 0.6)}px` }}
              />
            )}
          </div>

          {/* Draggable Student Photo */}
          {cert.studentPhoto.enabled && (
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedTarget('photo');
                setDragging(true);
              }}
              style={{
                left: `${cert.studentPhoto.posX}%`,
                top: `${cert.studentPhoto.posY}%`,
                width: `${Math.round(cert.studentPhoto.width * 0.65)}px`,
                height: `${Math.round(cert.studentPhoto.height * 0.65)}px`,
                borderWidth: `${Math.max(1, Math.round(cert.studentPhoto.borderWidth * 0.7))}px`,
                borderColor: cert.studentPhoto.borderColor,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 overflow-hidden cursor-move z-20 flex items-center justify-center bg-slate-100 text-[9px] text-slate-500 font-bold border-solid shadow ${
                cert.studentPhoto.shape === 'circle'
                  ? 'rounded-full'
                  : cert.studentPhoto.shape === 'rounded'
                  ? 'rounded-xl'
                  : 'rounded-none'
              } ${selectedTarget === 'photo' ? 'ring-2 ring-amber-500 ring-offset-1' : ''}`}
            >
              {effectivePhotoUrl ? (
                <img src={effectivePhotoUrl} alt="" className="w-full h-full object-cover pointer-events-none" />
              ) : (
                <span>صورة الطالب</span>
              )}
            </div>
          )}

          {/* Draggable Signatures */}
          {cert.signatures.map((s) => (
            <div
              key={s.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedTarget(`sig:${s.id}`);
                setDragging(true);
              }}
              style={{
                left: `${s.posX ?? 28}%`,
                top: `${s.posY ?? 78}%`,
                width: `${Math.round(s.width * 0.65)}px`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-30 text-center cursor-move p-1 rounded ${
                selectedTarget === `sig:${s.id}` ? 'ring-2 ring-indigo-500 bg-indigo-50/40' : ''
              }`}
            >
              {s.url ? (
                <img src={s.url} alt="" className="w-full max-h-10 object-contain mx-auto pointer-events-none" />
              ) : (
                <div className="h-6 border-b border-slate-600 mb-0.5" />
              )}
              <div className="text-[9px] font-bold text-slate-700 truncate">{s.title}</div>
            </div>
          ))}

          {/* Draggable Stamps (higher z-index so stamp can sit over signature!) */}
          {cert.stamps.map((st) => (
            <div
              key={st.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                setSelectedTarget(`stamp:${st.id}`);
                setDragging(true);
              }}
              style={{
                left: `${st.posX ?? 72}%`,
                top: `${st.posY ?? 78}%`,
                width: `${Math.round(st.width * 0.65)}px`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-40 text-center cursor-move p-1 rounded ${
                selectedTarget === `stamp:${st.id}` ? 'ring-2 ring-emerald-500 bg-emerald-50/40' : ''
              }`}
            >
              {st.url ? (
                <img src={st.url} alt="" className="w-full max-h-14 object-contain mx-auto opacity-90 pointer-events-none" />
              ) : (
                <div className="h-10 w-10 mx-auto rounded-full border-2 border-dashed border-emerald-500 flex items-center justify-center text-[8px] font-bold text-emerald-700">
                  ختم
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Text & Language Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ar', label: '🇸🇦 العربية' },
                { id: 'th', label: '🇹🇭 التايلاندية' },
                { id: 'en', label: '🇬🇧 الإنجليزية' },
                { id: 'bilingual', label: '🌐 ثنائية اللغة (صفحة واحدة)' },
              ] as const
            ).map((lt) => (
              <button
                key={lt.id}
                type="button"
                onClick={() => setLangTab(lt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer ${
                  langTab === lt.id
                    ? 'bg-amber-500 text-slate-950 border-amber-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {lt.label}
              </button>
            ))}
          </div>
          {langTab !== 'ar' && (
            <button
              type="button"
              disabled={translating}
              onClick={() =>
                void handleAutoTranslate(
                  langTab === 'bilingual' ? cert.bilingualSecondLang || 'th' : langTab
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
            >
              {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
              ترجمة تلقائية من العربية
            </button>
          )}
        </div>

        {langTab === 'bilingual' && (
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-sky-900">
              الشهادة الثنائية في صفحة واحدة: تضع النص العربي في الأعلى وتضيف اللغة الثانية أسفله داخل نفس الصفحة.
            </span>
            <select
              value={cert.bilingualSecondLang || 'th'}
              onChange={(e) =>
                onUpdateCert((p) => ({
                  ...p,
                  bilingualSecondLang: e.target.value === 'en' ? 'en' : 'th',
                }))
              }
              className="border border-sky-300 rounded-lg px-2 py-1 bg-white font-bold"
            >
              <option value="th">اللغة الثانية: التايلاندية (TH)</option>
              <option value="en">اللغة الثانية: الإنجليزية (EN)</option>
            </select>
          </div>
        )}

        {/* Placeholder chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500">إدراج متغير:</span>
          {CERT_PLACEHOLDERS.map((ph) => (
            <button
              key={ph.token}
              type="button"
              onClick={() => insertToken(ph.token)}
              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-amber-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              {ph.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">عنوان الشهادة</label>
            <input
              type="text"
              value={currentSubjectVal}
              onChange={(e) => {
                const v = e.target.value;
                onUpdateCert((p) => {
                  if (langTab === 'bilingual') return { ...p, bilingualSecondSubjectText: v };
                  if (langTab === 'th') return { ...p, subjectTextTh: v };
                  if (langTab === 'en') return { ...p, subjectTextEn: v };
                  return { ...p, subjectText: v };
                });
              }}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">خط العنوان</label>
              <select
                value={cert.subjectFontFamily}
                onChange={(e) =>
                  onUpdateCert((p) => ({ ...p, subjectFontFamily: e.target.value as PdfFontFamily }))
                }
                className="w-full border border-slate-300 rounded-lg px-2 py-2 text-xs"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">حجم العنوان</label>
              <input
                type="number"
                min={14}
                max={72}
                value={cert.subjectFontSize}
                onChange={(e) =>
                  onUpdateCert((p) => ({ ...p, subjectFontSize: Number(e.target.value) || 32 }))
                }
                className="w-full border border-slate-300 rounded-lg px-2 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">لون العنوان</label>
              <input
                type="color"
                value={cert.subjectColor}
                onChange={(e) => onUpdateCert((p) => ({ ...p, subjectColor: e.target.value }))}
                className="w-full h-9 border border-slate-300 rounded-lg p-0.5 cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">نص الشهادة</label>
          <textarea
            rows={4}
            value={currentBodyVal}
            onChange={(e) => {
              const v = e.target.value;
              onUpdateCert((p) => {
                if (langTab === 'bilingual') return { ...p, bilingualSecondBodyText: v };
                if (langTab === 'th') return { ...p, bodyTextTh: v };
                if (langTab === 'en') return { ...p, bodyTextEn: v };
                return { ...p, bodyText: v };
              });
            }}
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs leading-relaxed"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">خط النص</label>
            <select
              value={cert.bodyFontFamily}
              onChange={(e) =>
                onUpdateCert((p) => ({ ...p, bodyFontFamily: e.target.value as PdfFontFamily }))
              }
              className="w-full border border-slate-300 rounded-lg px-2 py-1.5"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">حجم النص</label>
            <input
              type="number"
              min={10}
              max={40}
              value={cert.bodyFontSize}
              onChange={(e) =>
                onUpdateCert((p) => ({ ...p, bodyFontSize: Number(e.target.value) || 18 }))
              }
              className="w-full border border-slate-300 rounded-lg px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">محاذاة النص</label>
            <select
              value={cert.bodyAlign}
              onChange={(e) =>
                onUpdateCert((p) => ({ ...p, bodyAlign: e.target.value as PdfTextAlign }))
              }
              className="w-full border border-slate-300 rounded-lg px-2 py-1.5"
            >
              {ALIGN_OPTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">لون النص</label>
            <input
              type="color"
              value={cert.bodyColor}
              onChange={(e) => onUpdateCert((p) => ({ ...p, bodyColor: e.target.value }))}
              className="w-full h-8 border border-slate-300 rounded-lg p-0.5 cursor-pointer"
            />
          </div>
          <label className="flex items-center gap-2 pt-5 font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={cert.showDefaultBorder !== false}
              onChange={(e) =>
                onUpdateCert((p) => ({ ...p, showDefaultBorder: e.target.checked }))
              }
              className="accent-emerald-600"
            />
            إطار افتراضي
          </label>
        </div>
      </div>

      {/* Backgrounds, Frame, Footer */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        {(
          [
            { key: 'backgroundUrl', label: 'خلفية الشهادة' },
            { key: 'frameUrl', label: 'صورة الإطار الشفاف (PNG)' },
            { key: 'footerImageUrl', label: 'شريط التذييل السفلي' },
          ] as const
        ).map((item) => (
          <div key={item.key} className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">{item.label}</label>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={cert[item.key]}
                onChange={(e) => onUpdateCert((p) => ({ ...p, [item.key]: e.target.value }))}
                placeholder="رابط الصورة..."
                className="flex-1 min-w-0 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-bold cursor-pointer shrink-0">
                {uploadingKey === item.key ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadToDrive(f, item.key, (url) => onUpdateCert((p) => ({ ...p, [item.key]: url })));
                  }}
                />
              </label>
            </div>
          </div>
        ))}
      </div>

      {/* Student Photo & Handwritten Calligraphic Name */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold text-slate-900">
            صورة الطالب والاسم بالخط اليدوي (تُحفظ في ورقة ID registrants — الأعمدة 13 و14)
          </h4>
          <select
            value={selectedStudent?.studentId || ''}
            onChange={(e) => onSelectStudentId(e.target.value)}
            className="text-xs font-bold border border-slate-300 rounded-xl px-3 py-1.5 bg-slate-50"
          >
            {students.map((st) => (
              <option key={st.studentId} value={st.studentId}>
                {st.studentName} (#{st.studentId})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">رابط الصورة الشخصية للطالب</label>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={draftPhotoUrl}
                onChange={(e) => setDraftPhotoUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 min-w-0 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer">
                {uploadingKey === 'stu_photo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                رفع
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadToDrive(f, 'stu_photo', (url) => setDraftPhotoUrl(url));
                  }}
                />
              </label>
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">رابط صورة الاسم بالخط ({'{{صورة_الاسم}}'})</label>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={draftHwUrl}
                onChange={(e) => setDraftHwUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 min-w-0 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold cursor-pointer">
                {uploadingKey === 'stu_hw' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                رفع
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadToDrive(f, 'stu_hw', (url) => setDraftHwUrl(url));
                  }}
                />
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={cert.studentPhoto.enabled}
              onChange={(e) =>
                onUpdateCert((p) => ({
                  ...p,
                  studentPhoto: { ...p.studentPhoto, enabled: e.target.checked },
                }))
              }
              className="accent-amber-500"
            />
            إظهار صورة الطالب
          </label>
          <select
            value={cert.studentPhoto.shape}
            onChange={(e) =>
              onUpdateCert((p) => ({
                ...p,
                studentPhoto: {
                  ...p.studentPhoto,
                  shape: e.target.value as 'rounded' | 'circle' | 'square',
                },
              }))
            }
            className="border border-slate-300 rounded-lg px-2 py-1 font-bold"
          >
            <option value="rounded">حواف دائرية</option>
            <option value="circle">دائرة</option>
            <option value="square">مربع</option>
          </select>
          <label className="flex items-center gap-1">
            العرض
            <input
              type="number"
              min={32}
              max={240}
              value={cert.studentPhoto.width}
              onChange={(e) =>
                onUpdateCert((p) => ({
                  ...p,
                  studentPhoto: { ...p.studentPhoto, width: Number(e.target.value) || 96 },
                }))
              }
              className="w-16 border border-slate-300 rounded-lg px-1.5 py-1"
            />
          </label>
          <label className="flex items-center gap-1">
            ارتفاع الاسم بالخط
            <input
              type="number"
              min={24}
              max={180}
              value={cert.handwrittenNameHeight}
              onChange={(e) =>
                onUpdateCert((p) => ({ ...p, handwrittenNameHeight: Number(e.target.value) || 74 }))
              }
              className="w-16 border border-slate-300 rounded-lg px-1.5 py-1"
            />
          </label>
          {selectedStudent && (
            <button
              type="button"
              disabled={savingStudentPhotos}
              onClick={async () => {
                setSavingStudentPhotos(true);
                try {
                  await onSaveStudentPhotos(selectedStudent.studentId, draftPhotoUrl, draftHwUrl);
                } finally {
                  setSavingStudentPhotos(false);
                }
              }}
              className="ms-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {savingStudentPhotos ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              حفظ صور الطالب في الشيت
            </button>
          )}
        </div>
      </div>

      {/* Signatures & Stamps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-slate-900">التوقيعات</h4>
            <button
              type="button"
              onClick={() =>
                onUpdateCert((p) => ({
                  ...p,
                  signatures: [
                    ...p.signatures,
                    {
                      id: `sig_${Date.now()}`,
                      title: 'توقيع جديد',
                      url: '',
                      width: 120,
                      freePosition: true,
                      posX: 30,
                      posY: 80,
                    } satisfies PdfSignatureConfig,
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة توقيع
            </button>
          </div>
          {cert.signatures.map((sig) => (
            <div key={sig.id} className="rounded-xl border border-slate-200 p-2.5 space-y-2 text-xs">
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={sig.title}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      signatures: p.signatures.map((x) =>
                        x.id === sig.id ? { ...x, title: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="عنوان التوقيع"
                  className="flex-1 border border-slate-300 rounded-lg px-2 py-1 font-bold"
                />
                <input
                  type="number"
                  min={40}
                  max={280}
                  value={sig.width}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      signatures: p.signatures.map((x) =>
                        x.id === sig.id ? { ...x, width: Number(e.target.value) || 120 } : x
                      ),
                    }))
                  }
                  className="w-16 border border-slate-300 rounded-lg px-1.5 py-1"
                  title="العرض px"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCert((p) => ({
                      ...p,
                      signatures: p.signatures.filter((x) => x.id !== sig.id),
                    }))
                  }
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={sig.url}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      signatures: p.signatures.map((x) =>
                        x.id === sig.id ? { ...x, url: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="رابط صورة التوقيع (PNG/Drive)"
                  className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1"
                />
                <label className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-300 cursor-pointer font-bold">
                  رفع
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        void uploadToDrive(f, `sig_${sig.id}`, (url) =>
                          onUpdateCert((p) => ({
                            ...p,
                            signatures: p.signatures.map((x) =>
                              x.id === sig.id ? { ...x, url } : x
                            ),
                          }))
                        );
                    }}
                  />
                </label>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(sig.freePosition)}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      signatures: p.signatures.map((x) =>
                        x.id === sig.id ? { ...x, freePosition: e.target.checked } : x
                      ),
                    }))
                  }
                  className="accent-indigo-600"
                />
                تحريك حر بالسحب والإفلات ({Math.round(sig.posX ?? 28)}%, {Math.round(sig.posY ?? 78)}%)
              </label>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-slate-900">الأختام الرسمية</h4>
            <button
              type="button"
              onClick={() =>
                onUpdateCert((p) => ({
                  ...p,
                  stamps: [
                    ...p.stamps,
                    {
                      id: `stp_${Date.now()}`,
                      title: 'الختم الرسمي',
                      url: '',
                      width: 95,
                      freePosition: true,
                      posX: 72,
                      posY: 78,
                    } satisfies PdfStampConfig,
                  ],
                }))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة ختم
            </button>
          </div>
          {cert.stamps.map((stp) => (
            <div key={stp.id} className="rounded-xl border border-slate-200 p-2.5 space-y-2 text-xs">
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={stp.title}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      stamps: p.stamps.map((x) =>
                        x.id === stp.id ? { ...x, title: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="عنوان الختم"
                  className="flex-1 border border-slate-300 rounded-lg px-2 py-1 font-bold"
                />
                <input
                  type="number"
                  min={40}
                  max={280}
                  value={stp.width}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      stamps: p.stamps.map((x) =>
                        x.id === stp.id ? { ...x, width: Number(e.target.value) || 95 } : x
                      ),
                    }))
                  }
                  className="w-16 border border-slate-300 rounded-lg px-1.5 py-1"
                  title="العرض px"
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCert((p) => ({
                      ...p,
                      stamps: p.stamps.filter((x) => x.id !== stp.id),
                    }))
                  }
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  value={stp.url}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      stamps: p.stamps.map((x) =>
                        x.id === stp.id ? { ...x, url: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="رابط صورة الختم (PNG/Drive)"
                  className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1"
                />
                <label className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-300 cursor-pointer font-bold">
                  رفع
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        void uploadToDrive(f, `stp_${stp.id}`, (url) =>
                          onUpdateCert((p) => ({
                            ...p,
                            stamps: p.stamps.map((x) =>
                              x.id === stp.id ? { ...x, url } : x
                            ),
                          }))
                        );
                    }}
                  />
                </label>
              </div>
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(stp.freePosition)}
                  onChange={(e) =>
                    onUpdateCert((p) => ({
                      ...p,
                      stamps: p.stamps.map((x) =>
                        x.id === stp.id ? { ...x, freePosition: e.target.checked } : x
                      ),
                    }))
                  }
                  className="accent-emerald-600"
                />
                تحريك حر فوق التوقيع ({Math.round(stp.posX ?? 72)}%, {Math.round(stp.posY ?? 78)}%)
              </label>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
