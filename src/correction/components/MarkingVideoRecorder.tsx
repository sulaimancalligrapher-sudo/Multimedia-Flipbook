import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Video,
  Camera,
  Square,
  UploadCloud,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  Mic,
  Smartphone,
  Monitor,
  RotateCw,
  X,
  Upload,
} from 'lucide-react';
import { CloudinaryVideoQuality, MarkingConfig } from '../bridge/types';
import {
  uploadMarkingMediaToDrive,
  uploadVideoToCloudinary,
} from '../utils/markingSheets';
import { CorrectionVideoPlayer } from './CorrectionVideoPlayer';

export interface MarkingVideoRecorderHandle {
  hasPendingRecording: () => boolean;
  uploadPendingVideo: () => Promise<string | null>;
  resetPending: () => void;
}

export interface MarkingVideoMetadata {
  programName?: string;
  lessonTitle?: string;
  studentName?: string;
  studentId?: string;
  isBatch?: boolean;
}

interface MarkingVideoRecorderProps {
  markingConfig: MarkingConfig;
  webhookUrl: string;
  existingVideoUrl?: string;
  onVideoUploaded: (url: string) => void;
  onRemoveExistingVideo?: () => void;
  title?: string;
  autoClearAfterUpload?: boolean;
  autoUploadOnStop?: boolean;
  /** Incrementing this counter opens the Camera Preview & Record modal immediately */
  openTrigger?: number;
  /** When true, hides the inline box and only renders the modal when triggered */
  hideInlineTrigger?: boolean;
  onPendingChange?: (hasPending: boolean) => void;
  videoMetadata?: MarkingVideoMetadata;
}

const CLOUDINARY_MAX_BYTES = 80 * 1024 * 1024; // 80 MB safety cap
const DRIVE_MAX_BYTES = 18 * 1024 * 1024; // 18 MB safety cap via Apps Script

const DURATION_LIMITS_SECONDS: Record<
  'drive' | 'cloudinary',
  Record<CloudinaryVideoQuality, number>
> = {
  drive: {
    standard: 52, // ~17 MB @ 2.5 Mbps
    high: 26,     // ~16.6 MB @ 5 Mbps
    fhd: 16,      // ~16.2 MB @ 8 Mbps
  },
  cloudinary: {
    standard: 240, // 4:00 min @ 2.5 Mbps
    high: 120,     // 2:00 min @ 5 Mbps
    fhd: 75,       // 1:15 min @ 8 Mbps
  },
};

const QUALITY_PROFILES: Record<
  CloudinaryVideoQuality,
  { label: string; shortLabel: string; width: number; height: number; videoBitsPerSecond: number }
> = {
  fhd: {
    label: 'فائق Full HD 1080p',
    shortLabel: 'FHD 1080p',
    width: 1920,
    height: 1080,
    videoBitsPerSecond: 8_000_000,
  },
  high: {
    label: 'عالي HD+ (5 Mbps)',
    shortLabel: 'عالي HD',
    width: 1280,
    height: 720,
    videoBitsPerSecond: 5_000_000,
  },
  standard: {
    label: 'قياسي (2.5 Mbps)',
    shortLabel: 'قياسي',
    width: 1280,
    height: 720,
    videoBitsPerSecond: 2_500_000,
  },
};

function getMaxDurationSeconds(
  provider: 'drive' | 'cloudinary',
  quality: CloudinaryVideoQuality
): number {
  return DURATION_LIMITS_SECONDS[provider]?.[quality] || (provider === 'cloudinary' ? 75 : 52);
}

function buildContextualVideoName(meta?: MarkingVideoMetadata): string {
  if (!meta) return '';
  const parts: string[] = [];
  const prog = (meta.programName || '').trim();
  const lesson = (meta.lessonTitle || '').trim();
  const stuName = (meta.studentName || '').trim();
  const stuId = (meta.studentId || '').trim();

  if (prog) parts.push(prog);
  if (lesson && lesson !== prog) parts.push(lesson);
  if (meta.isBatch) {
    parts.push('تصحيح جماعي');
  } else if (stuName || stuId) {
    parts.push(stuName && stuId ? `${stuName} (#${stuId})` : stuName || `#${stuId}`);
  }

  return parts
    .join(' - ')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function createSafeVideoRecorder(
  stream: MediaStream,
  videoBitsPerSecond = 2_500_000
): MediaRecorder {
  const candidates = [
    'video/mp4;codecs=avc1,mp4a',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];

  const isSupported =
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => {
          try {
            return MediaRecorder.isTypeSupported(m);
          } catch {
            return false;
          }
        }
      : () => false;

  const preferred = candidates.find(isSupported);

  if (preferred) {
    try {
      return new MediaRecorder(stream, {
        mimeType: preferred,
        videoBitsPerSecond,
        audioBitsPerSecond: 128_000,
      });
    } catch {
      try {
        return new MediaRecorder(stream, {
          mimeType: preferred,
          videoBitsPerSecond,
        });
      } catch {
        try {
          return new MediaRecorder(stream, { mimeType: preferred });
        } catch {
          // fallback without mimeType options
        }
      }
    }
  }

  return new MediaRecorder(stream);
}

export const MarkingVideoRecorder = React.forwardRef<
  MarkingVideoRecorderHandle,
  MarkingVideoRecorderProps
>(
  (
    {
      markingConfig,
      webhookUrl,
      existingVideoUrl,
      onVideoUploaded,
      onRemoveExistingVideo,
      title = 'تسجيل فيديو بالكاميرا أو OBS',
      autoClearAfterUpload = false,
      autoUploadOnStop = false,
      openTrigger,
      hideInlineTrigger = false,
      onPendingChange,
      videoMetadata,
    },
    ref
  ) => {
  const activeProvider: 'drive' | 'cloudinary' =
    markingConfig.videoStorageProvider === 'cloudinary' ? 'cloudinary' : 'drive';
  const configuredQuality: CloudinaryVideoQuality =
    activeProvider === 'cloudinary'
      ? markingConfig.cloudinaryRecordQuality || 'fhd'
      : markingConfig.driveRecordQuality || 'standard';

  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [orientation, setOrientation] = useState<'horizontal' | 'vertical'>('horizontal');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [recordQuality, setRecordQuality] = useState<CloudinaryVideoQuality>(configuredQuality);

  const activeMaxSeconds = getMaxDurationSeconds(activeProvider, recordQuality);
  const activeMaxBytes =
    activeProvider === 'cloudinary' ? CLOUDINARY_MAX_BYTES : DRIVE_MAX_BYTES;
  const activeMaxMbLabel = activeProvider === 'cloudinary' ? '80 MB' : '18 MB';
  const contextualVideoName = buildContextualVideoName(videoMetadata);

  const [streamReady, setStreamReady] = useState<boolean>(false);
  const [startingCamera, setStartingCamera] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [countdown, setCountdown] = useState<number>(() =>
    getMaxDurationSeconds(activeProvider, configuredQuality)
  );

  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string>(existingVideoUrl || '');
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const nativeVideoInputRef = useRef<HTMLInputElement | null>(null);
  const fileVideoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setUploadedUrl(existingVideoUrl || '');
  }, [existingVideoUrl]);

  useEffect(() => {
    if (!isRecording) {
      setRecordQuality(configuredQuality);
    }
  }, [configuredQuality, isRecording]);

  useEffect(() => {
    if (!isRecording) {
      setCountdown(getMaxDurationSeconds(activeProvider, recordQuality));
    }
  }, [activeProvider, recordQuality, isRecording]);

  useEffect(() => {
    onPendingChange?.(Boolean(recordedBlob && !uploadedUrl));
  }, [recordedBlob, uploadedUrl, onPendingChange]);

  const inFlightUploadRef = useRef<Promise<string | null> | null>(null);
  const autoUploadOnStopRef = useRef<boolean>(autoUploadOnStop);
  autoUploadOnStopRef.current = autoUploadOnStop;

  const playTimerBeep = (freq = 800, duration = 0.14, count = 1) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      for (let i = 0; i < count; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const startAt = ctx.currentTime + i * (duration + 0.08);
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0.18, startAt);
        gain.gain.exponentialRampToValueAtTime(0.001, startAt + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + duration);
      }
    } catch {}
  };

  const stopCameraStream = useCallback(() => {
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      activeStreamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    setStreamReady(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cams = all.filter((d) => d.kind === 'videoinput');
      const auds = all.filter((d) => d.kind === 'audioinput');
      setCameras(cams);
      setMics(auds);

      setSelectedCameraId((prev) => {
        if (prev && cams.some((c) => c.deviceId === prev)) return prev;
        const obsCam = cams.find((c) => /obs/i.test(c.label));
        return obsCam?.deviceId || '';
      });
      setSelectedMicId((prev) => {
        if (prev && auds.some((a) => a.deviceId === prev)) return prev;
        return '';
      });
    } catch {}
  }, []);

  useEffect(() => {
    refreshDevices();
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      stopCameraStream();
    };
  }, [refreshDevices, stopCameraStream]);

  const openCameraPreview = useCallback(
    async (
      overrideCamId?: string,
      overrideMicId?: string,
      overrideOrientation?: 'horizontal' | 'vertical',
      overrideFacing?: 'user' | 'environment',
      overrideQuality?: CloudinaryVideoQuality
    ): Promise<MediaStream | null> => {
      setErrorMsg(null);
      setStartingCamera(true);
      stopCameraStream();

      if (!navigator.mediaDevices?.getUserMedia) {
        setStartingCamera(false);
        setErrorMsg(
          'المتصفح الحالي لا يدعم البث المباشر (WebRTC). استخدم زر «كاميرا الجوال المباشرة» بالأسفل.'
        );
        return null;
      }

      const camId = overrideCamId !== undefined ? overrideCamId : selectedCameraId;
      const micId = overrideMicId !== undefined ? overrideMicId : selectedMicId;
      const targetOrient = overrideOrientation ?? orientation;
      const targetFacing = overrideFacing ?? facingMode;
      const isVert = targetOrient === 'vertical';
      const effectiveQ: CloudinaryVideoQuality = overrideQuality ?? recordQuality;
      const qProfile = QUALITY_PROFILES[effectiveQ];
      const idealW = isVert ? qProfile.height : qProfile.width;
      const idealH = isVert ? qProfile.width : qProfile.height;

      const attempts: MediaStreamConstraints[] = [];

      if (camId) {
        attempts.push({
          video: {
            deviceId: { exact: camId },
            width: { ideal: idealW },
            height: { ideal: idealH },
          },
          audio: micId ? { deviceId: { exact: micId } } : true,
        });
        attempts.push({
          video: { deviceId: { exact: camId } },
          audio: true,
        });
      }

      attempts.push(
        {
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: idealW },
            height: { ideal: idealH },
          },
          audio: micId ? { deviceId: { exact: micId } } : true,
        },
        {
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: isVert ? 720 : 1280 },
            height: { ideal: isVert ? 1280 : 720 },
          },
          audio: micId ? { deviceId: { exact: micId } } : true,
        },
        {
          video: { facingMode: { ideal: targetFacing } },
          audio: true,
        },
        { video: true, audio: true },
        { video: true, audio: false }
      );

      let stream: MediaStream | null = null;
      let lastErr: any = null;
      for (const constraint of attempts) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraint);
          if (stream) break;
        } catch (err) {
          lastErr = err;
        }
      }

      setStartingCamera(false);

      if (!stream) {
        setErrorMsg(
          lastErr?.name === 'NotAllowedError'
            ? 'تم رفض صلاحية الكاميرا أو الميكروفون. فعّل الإذن أو استخدم زر «كاميرا الجوال المباشرة».'
            : 'تعذر فتح الكاميرا بالبث المباشر على هذا المتصفح. يمكنك التصوير فوراً عبر زر «كاميرا الجوال المباشرة» أو «رفع فيديو».'
        );
        return null;
      }

      activeStreamRef.current = stream;
      setStreamReady(true);
      await refreshDevices();

      window.setTimeout(() => {
        const videoEl = liveVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          videoEl.muted = true;
          videoEl.play().catch(() => {});
        }
      }, 60);

      return stream;
    },
    [
      facingMode,
      markingConfig.videoStorageProvider,
      orientation,
      recordQuality,
      refreshDevices,
      selectedCameraId,
      selectedMicId,
      stopCameraStream,
    ]
  );

  const openVideoModal = useCallback(() => {
    setModalOpen(true);
    setErrorMsg(null);
    openCameraPreview();
  }, [openCameraPreview]);

  // Trigger modal open from external button (e.g., Blackboard "توضيح إضافي -> تصوير فيديو")
  const prevTriggerRef = useRef<number | undefined>(openTrigger);
  useEffect(() => {
    if (
      openTrigger !== undefined &&
      openTrigger > 0 &&
      openTrigger !== prevTriggerRef.current
    ) {
      prevTriggerRef.current = openTrigger;
      openVideoModal();
    }
  }, [openTrigger, openVideoModal]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    setIsRecording(false);
  }, []);

  const handleCloseModal = () => {
    if (isRecording) stopRecording();
    stopCameraStream();
    setModalOpen(false);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    setRecordedBlob(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (typeof MediaRecorder === 'undefined') {
      setErrorMsg(
        'متصفح الجهاز لا يدعم تسجيل الفيديو المباشر داخل المتصفح. اضغط «كاميرا الجوال المباشرة» بالأسفل للتصوير الفوري.'
      );
      return;
    }

    let stream = activeStreamRef.current;
    if (!stream || stream.getVideoTracks().every((t) => t.readyState !== 'live')) {
      stream = await openCameraPreview();
    }
    if (!stream) return;

    // Wait briefly for camera pipeline warmup (important on Android/iOS mobile sensors)
    await new Promise((r) => window.setTimeout(r, 250));

    try {
      const activeBitrate = QUALITY_PROFILES[recordQuality].videoBitsPerSecond;
      const mr = createSafeVideoRecorder(stream, activeBitrate);

      chunksRef.current = [];
      let totalBytes = 0;

      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
          totalBytes += ev.data.size;
          if (totalBytes >= activeMaxBytes && mr.state === 'recording') {
            playTimerBeep(1100, 0.35, 2);
            stopRecording();
            setErrorMsg(
              `تم إيقاف التسجيل تلقائياً عند الحد الأقصى الحجمي (${activeMaxMbLabel}) لـ ${
                activeProvider === 'cloudinary' ? 'Cloudinary' : 'Google Drive'
              }.`
            );
          }
        }
      };

      mr.onerror = () => {
        setIsRecording(false);
        setErrorMsg(
          'حدث خطأ أثناء التسجيل المباشر على هذا الجهاز. يمكنك استخدام زر «كاميرا الجوال المباشرة» بالأسفل.'
        );
      };

      mr.onstop = () => {
        const mime = mr.mimeType || chunksRef.current[0]?.type || 'video/mp4';
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size === 0) {
          setErrorMsg(
            'لم يُحفظ فيديو من الكاميرا المباشرة. جرّب التصوير عبر زر «كاميرا الجوال المباشرة».'
          );
          return;
        }
        setRecordedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        if (autoUploadOnStopRef.current) {
          void uploadVideoBlob(blob);
        }
      };

      mediaRecorderRef.current = mr;

      try {
        mr.start(1000);
      } catch {
        mr.start();
      }

      const maxSecs = activeMaxSeconds;
      setIsRecording(true);
      setCountdown(maxSecs);

      if (timerRef.current) window.clearInterval(timerRef.current);
      let rem = maxSecs;
      timerRef.current = window.setInterval(() => {
        rem -= 1;
        setCountdown(rem);

        if (rem === 30 && maxSecs > 40) playTimerBeep(650, 0.22, 1);
        else if (rem === 20 && maxSecs > 25) playTimerBeep(750, 0.18, 2);
        else if (rem === 10 && maxSecs > 14) playTimerBeep(900, 0.16, 2);
        else if (rem <= 5 && rem > 0) playTimerBeep(1050, 0.12, 1);

        if (rem <= 0) {
          playTimerBeep(1200, 0.35, 1);
          stopRecording();
        }
      }, 1000);
    } catch {
      setIsRecording(false);
      setErrorMsg(
        'تعذر تشغيل مسجل المتصفح على هذا الهاتف. اضغط «كاميرا الجوال المباشرة» لتسجيل الفيديو وإرفاقه مباشرة.'
      );
    }
  };

  const handleNativeVideoPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    if (file.size > activeMaxBytes) {
      setErrorMsg(
        `حجم الفيديو المختار يتجاوز الحد المسموح لـ ${
          activeProvider === 'cloudinary' ? 'Cloudinary (80 MB)' : 'Google Drive (18 MB)'
        }. يرجى اختيار مقطع أقصر أو التبديل إلى Cloudinary.`
      );
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setRecordedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    if (!modalOpen) setModalOpen(true);
    if (autoUploadOnStopRef.current) {
      void uploadVideoBlob(file);
    }
  };

  const uploadVideoBlob = async (blobToUpload: Blob): Promise<string | null> => {
    if (inFlightUploadRef.current) {
      return inFlightUploadRef.current;
    }

    const runner = (async (): Promise<string | null> => {
      setErrorMsg(null);
      setUploading(true);
      setUploadProgress(5);

      const storageProvider = markingConfig.videoStorageProvider || 'drive';
      const hasCloudinaryNow =
        Boolean(markingConfig.cloudinaryCloudName?.trim()) &&
        Boolean(markingConfig.cloudinaryUploadPreset?.trim());

      try {
        if (storageProvider === 'cloudinary') {
          if (!hasCloudinaryNow) {
            setErrorMsg(
              'تم اختيار الحفظ في Cloudinary، لكن لم يتم ضبط Cloud Name و Upload Preset في إعدادات التصحيح.'
            );
            setUploading(false);
            return null;
          }
          const res = await uploadVideoToCloudinary(
            blobToUpload,
            markingConfig,
            (pct) => setUploadProgress(pct),
            contextualVideoName || undefined
          );
          if (res.success && (res.mp4Url || res.url)) {
            const finalUrl = res.mp4Url || res.url || '';
            onVideoUploaded(finalUrl);
            // Always clear recordedBlob/preview once uploaded so subsequent saves never re-upload the same clip
            setPreviewUrl((prev) => {
              if (prev) URL.revokeObjectURL(prev);
              return null;
            });
            setRecordedBlob(null);
            setUploadedUrl(autoClearAfterUpload ? '' : finalUrl);
            setUploading(false);
            handleCloseModal();
            return finalUrl;
          }
          setErrorMsg(res.error || 'تعذر الرفع إلى Cloudinary.');
          setUploading(false);
          return null;
        }

        if (blobToUpload.size > DRIVE_MAX_BYTES) {
          setErrorMsg(
            'حجم الفيديو كبير للرفع المباشر إلى Google Drive (الحد 18 MB). يمكنك تقليل مدة التسجيل أو التبديل إلى Cloudinary من إعدادات التصحيح.'
          );
          setUploading(false);
          return null;
        }

        const b64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.readAsDataURL(blobToUpload);
        });
        setUploadProgress(55);
        const resolvedMime =
          blobToUpload.type ||
          ((blobToUpload as File).name?.toLowerCase().endsWith('.webm') ? 'video/webm' : 'video/mp4');
        const driveRes = await uploadMarkingMediaToDrive(webhookUrl, {
          mediaType: 'video',
          mimeType: resolvedMime,
          base64Data: b64,
          fileName: contextualVideoName || `camera_correction_${Date.now()}`,
        });
        if (driveRes.success && driveRes.url) {
          setUploadProgress(100);
          onVideoUploaded(driveRes.url);
          // Always clear recordedBlob/preview once uploaded so subsequent saves never re-upload the same clip
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          setRecordedBlob(null);
          setUploadedUrl(autoClearAfterUpload ? '' : driveRes.url);
          handleCloseModal();
          return driveRes.url;
        }
        setErrorMsg(driveRes.error || 'تعذر رفع الفيديو إلى Google Drive.');
        return null;
      } finally {
        setUploading(false);
        inFlightUploadRef.current = null;
      }
    })();

    inFlightUploadRef.current = runner;
    return runner;
  };

  const handleUploadRecordedVideo = async () => {
    if (!recordedBlob) return;
    await uploadVideoBlob(recordedBlob);
  };

  const resetPending = useCallback(() => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setRecordedBlob(null);
    setErrorMsg(null);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      hasPendingRecording: () => Boolean(recordedBlob || inFlightUploadRef.current),
      uploadPendingVideo: async () => {
        if (inFlightUploadRef.current) return inFlightUploadRef.current;
        if (recordedBlob) return uploadVideoBlob(recordedBlob);
        return null;
      },
      resetPending,
    }),
    [recordedBlob, resetPending, uploadVideoBlob]
  );

  const hasCloudinary =
    Boolean(markingConfig.cloudinaryCloudName?.trim()) &&
    Boolean(markingConfig.cloudinaryUploadPreset?.trim());
  const usingCloudinary = activeProvider === 'cloudinary';

  const fmtTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <>
      {/* Hidden Native Mobile Video Camera + Gallery Video Inputs */}
      <input
        ref={nativeVideoInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        className="hidden"
        onChange={handleNativeVideoPicked}
      />
      <input
        ref={fileVideoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handleNativeVideoPicked}
      />

      {/* Inline Trigger Box (shown in Batch Modal or standalone usage) */}
      {!hideInlineTrigger && (
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Video className="w-4 h-4 text-indigo-600" />
                <span>{title}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-semibold">
                {usingCloudinary
                  ? hasCloudinary
                    ? `مكان الحفظ: Cloudinary (${markingConfig.cloudinaryCloudName}) · متوافق مع الجوال وOBS`
                    : 'مكان الحفظ: Cloudinary (يرجى إكمال Cloud Name و Upload Preset من الإعدادات)'
                  : 'مكان الحفظ: Google Drive (مجلد تصحيحات المعلم · تشغيل مباشر داخل الصفحة)'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={openVideoModal}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>فتح كاميرا الفيديو والتسجيل</span>
              </button>

              <button
                type="button"
                onClick={() => nativeVideoInputRef.current?.click()}
                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                <span>كاميرا الجوال المباشرة</span>
              </button>

              <button
                type="button"
                onClick={() => fileVideoInputRef.current?.click()}
                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-600" />
                <span>رفع فيديو</span>
              </button>
            </div>
          </div>

          {uploadedUrl && !autoClearAfterUpload && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-emerald-900 px-1">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>تم رفع فيديو الكاميرا وإرفاقه</span>
                </span>
                {onRemoveExistingVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      setUploadedUrl('');
                      onRemoveExistingVideo();
                    }}
                    className="text-rose-700 hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>إزالة</span>
                  </button>
                )}
              </div>
              <CorrectionVideoPlayer
                url={uploadedUrl}
                label="معاينة فيديو التصحيح المرفوع"
                playbackQuality={markingConfig.cloudinaryPlaybackQuality}
                compact
              />
            </div>
          )}
        </div>
      )}

      {/* Dedicated Live Camera Preview & Recording Modal */}
      {modalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !isRecording && !uploading) handleCloseModal();
          }}
          className="fixed inset-0 z-[115] bg-slate-950/80 backdrop-blur-xs overflow-y-auto flex items-start sm:items-center justify-center p-2.5 sm:p-4 font-cairo text-right"
        >
          <div className="my-auto bg-white rounded-3xl max-w-2xl w-full max-h-[calc(100dvh-20px)] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            {/* Header */}
            <header className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5 truncate">
                  <Video className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="truncate">{title}</span>
                </h3>
                <p className="text-[11px] text-slate-500 font-semibold truncate">
                  {usingCloudinary
                    ? hasCloudinary
                      ? `Cloudinary (${markingConfig.cloudinaryCloudName}) · المدة المتاحة: ${fmtTime(activeMaxSeconds)} (${activeMaxMbLabel})`
                      : 'الحفظ في Cloudinary — تأكد من إدخال Cloud Name و Upload Preset'
                    : `Google Drive (مجلد المعلم) · المدة المتاحة: ${fmtTime(activeMaxSeconds)} (حد ${activeMaxMbLabel})`}
                </p>
                {contextualVideoName && (
                  <p className="text-[10px] text-indigo-700 font-bold truncate">
                    اسم الملف: {contextualVideoName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                disabled={uploading}
                className="p-2 rounded-xl bg-white hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer shrink-0"
                title="إغلاق"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3">
              {/* Orientation + Quality (Dynamic Duration for Both Drive & Cloudinary) + Flip Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      setOrientation('horizontal');
                      if (streamReady) openCameraPreview(selectedCameraId, selectedMicId, 'horizontal');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                      orientation === 'horizontal'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>أفقي 16:9</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      setOrientation('vertical');
                      if (streamReady) openCameraPreview(selectedCameraId, selectedMicId, 'vertical');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                      orientation === 'vertical'
                        ? 'bg-slate-900 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>عمودي 9:16</span>
                  </button>
                </div>

                <div
                  className={`flex items-center gap-1 bg-white p-0.5 rounded-lg border ${
                    usingCloudinary ? 'border-sky-200' : 'border-emerald-200'
                  }`}
                >
                  {(['fhd', 'high', 'standard'] as CloudinaryVideoQuality[]).map((qKey) => {
                    const qSecs = getMaxDurationSeconds(activeProvider, qKey);
                    return (
                      <button
                        key={qKey}
                        type="button"
                        disabled={isRecording}
                        onClick={() => {
                          setRecordQuality(qKey);
                          if (streamReady) {
                            openCameraPreview(
                              selectedCameraId,
                              selectedMicId,
                              orientation,
                              facingMode,
                              qKey
                            );
                          }
                        }}
                        title={`${QUALITY_PROFILES[qKey].label} · الحد الأقصى ${fmtTime(qSecs)}`}
                        className={`px-2 py-1 rounded-md text-[10px] font-extrabold cursor-pointer transition-colors inline-flex items-center gap-1 ${
                          recordQuality === qKey
                            ? usingCloudinary
                              ? 'bg-sky-600 text-white'
                              : 'bg-emerald-600 text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span>{QUALITY_PROFILES[qKey].shortLabel}</span>
                        <span className="opacity-80 font-mono tabular-nums">({fmtTime(qSecs)})</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => {
                    const nextF = facingMode === 'user' ? 'environment' : 'user';
                    setFacingMode(nextF);
                    setSelectedCameraId('');
                    openCameraPreview('', selectedMicId, orientation, nextF);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3 text-indigo-600" />
                  <span>{facingMode === 'user' ? 'الكاميرا الخلفية' : 'الكاميرا الأمامية'}</span>
                </button>
              </div>

              {/* Camera & Mic Selectors */}
              {cameras.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <select
                      disabled={isRecording}
                      value={selectedCameraId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedCameraId(nextId);
                        openCameraPreview(nextId, selectedMicId);
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-800"
                    >
                      <option value="">الكاميرا التلقائية</option>
                      {cameras.map((cam, idx) => (
                        <option key={cam.deviceId || idx} value={cam.deviceId}>
                          {cam.label || `كاميرا ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isRecording}
                      onClick={() => {
                        refreshDevices();
                        openCameraPreview();
                      }}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="تحديث الكاميرات"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <select
                      disabled={isRecording}
                      value={selectedMicId}
                      onChange={(e) => {
                        const nextMic = e.target.value;
                        setSelectedMicId(nextMic);
                        openCameraPreview(selectedCameraId, nextMic);
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-800"
                    >
                      <option value="">الميكروفون الافتراضي</option>
                      {mics.map((m, idx) => (
                        <option key={m.deviceId || idx} value={m.deviceId}>
                          {m.label || `ميكروفون ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Live Camera Preview Feed */}
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex justify-center min-h-[210px]">
                {startingCamera ? (
                  <div className="flex flex-col items-center justify-center gap-2 text-slate-300 py-14 text-xs font-bold">
                    <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                    <span>جاري تشغيل معاينة الكاميرا...</span>
                  </div>
                ) : (
                  <div
                    className={
                      orientation === 'horizontal'
                        ? 'w-full aspect-video max-h-72'
                        : 'w-44 aspect-[9/16] max-h-72'
                    }
                  >
                    <video
                      ref={liveVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                {isRecording && (
                  <div
                    className={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg text-white text-[11px] font-mono font-extrabold tabular-nums ${
                      countdown <= 10 ? 'bg-amber-600' : 'bg-rose-600'
                    }`}
                  >
                    REC · {fmtTime(countdown)}
                  </div>
                )}
              </div>

              {/* Start / Stop Recording & Native Mobile Fallbacks */}
              <div className="flex flex-wrap items-center gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    disabled={startingCamera || uploading}
                    onClick={startRecording}
                    className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>
                      {recordedBlob
                        ? `تسجيل فيديو جديد (${fmtTime(activeMaxSeconds)})`
                        : `بدء تسجيل الفيديو (الحد ${fmtTime(activeMaxSeconds)})`}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-slate-950 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-rose-500 text-rose-500" />
                    <span className="font-mono tabular-nums">
                      إيقاف التسجيل (متبقي {fmtTime(countdown)})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isRecording || uploading}
                  onClick={() => nativeVideoInputRef.current?.click()}
                  className="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>كاميرا الجوال المباشرة</span>
                </button>

                <button
                  type="button"
                  disabled={isRecording || uploading}
                  onClick={() => fileVideoInputRef.current?.click()}
                  className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-indigo-600" />
                  <span>رفع فيديو</span>
                </button>
              </div>

              {errorMsg && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Recorded Clip Preview & Upload Button */}
              {previewUrl && recordedBlob && (
                <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-2.5">
                  <div className="text-xs font-extrabold text-emerald-950">معاينة الفيديو المسجل:</div>
                  <video
                    src={previewUrl}
                    controls
                    playsInline
                    className="w-full max-h-60 rounded-xl bg-slate-950"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                      الحجم: {(recordedBlob.size / (1024 * 1024)).toFixed(2)} MB
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => {
                          if (previewUrl) URL.revokeObjectURL(previewUrl);
                          setPreviewUrl(null);
                          setRecordedBlob(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>

                      <button
                        type="button"
                        disabled={uploading}
                        onClick={handleUploadRecordedVideo}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {uploading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span className="tabular-nums">جاري الرفع ({uploadProgress}%)</span>
                          </>
                        ) : (
                          <>
                            <UploadCloud className="w-4 h-4" />
                            <span>
                              {usingCloudinary
                                ? 'رفع وإرفاق الفيديو (Cloudinary)'
                                : 'رفع الفيديو إلى Drive'}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
});

MarkingVideoRecorder.displayName = 'MarkingVideoRecorder';
