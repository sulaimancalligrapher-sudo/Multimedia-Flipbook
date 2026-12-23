import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, RefreshCw, Trash2, Video } from 'lucide-react';
import { CloudinaryPlaybackQuality } from '../bridge/types';
import { extractYouTubeVideoId } from '../bridge/videoHelpers';
import { extractDriveFileId } from '../utils/mediaUrl';
import { toCloudinaryMp4Url } from '../utils/markingSheets';

interface CorrectionVideoPlayerProps {
  url: string;
  label?: string;
  compact?: boolean;
  onRemove?: () => void;
  hideExternalLink?: boolean;
  hideDriveSwitch?: boolean;
  playbackQuality?: CloudinaryPlaybackQuality;
  className?: string;
}

export function getViewableVideoUrl(
  rawUrl: string,
  playbackQuality?: CloudinaryPlaybackQuality
): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  const driveId = extractDriveFileId(clean);
  if (driveId) {
    return `https://drive.google.com/file/d/${driveId}/view`;
  }
  return toCloudinaryMp4Url(clean, playbackQuality);
}

export const CorrectionVideoPlayer: React.FC<CorrectionVideoPlayerProps> = ({
  url,
  label = 'فيديو التصحيح',
  compact = false,
  onRemove,
  hideExternalLink = false,
  hideDriveSwitch = false,
  playbackQuality,
  className = '',
}) => {
  const cleanUrl = (url || '').trim();
  const [useProxyStream, setUseProxyStream] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setUseProxyStream(true);
    setIsFullscreen(false);
  }, [cleanUrl]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen?.();
        } catch {}
      }
      return;
    }

    setIsFullscreen(true);
    const el = stageRef.current as any;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {}
    }
    const vid = videoRef.current as any;
    if (vid?.webkitEnterFullscreen) {
      try {
        vid.webkitEnterFullscreen();
      } catch {}
    }
  };

  if (!cleanUrl) return null;

  const ytId = extractYouTubeVideoId(cleanUrl);
  const driveId = !ytId ? extractDriveFileId(cleanUrl) : null;
  const playableMp4 = toCloudinaryMp4Url(cleanUrl, playbackQuality);
  const openExternalUrl = getViewableVideoUrl(cleanUrl, playbackQuality);
  const frameContainerClass = isFullscreen
    ? 'relative flex-1 min-h-0 w-full bg-black flex items-center justify-center overflow-hidden'
    : compact
    ? 'relative w-full aspect-video max-h-52 sm:max-h-56 bg-slate-950 flex items-center justify-center overflow-hidden'
    : 'relative w-full aspect-video max-h-[55dvh] sm:max-h-80 lg:max-h-96 bg-slate-950 flex items-center justify-center overflow-hidden';

  return (
    <div
      ref={stageRef}
      onContextMenu={(e) => e.preventDefault()}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[220] w-screen h-[100dvh] bg-black flex flex-col overflow-hidden select-none font-cairo'
          : `rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-2xs w-full select-none ${className}`
      }
    >
      <div
        className={
          isFullscreen
            ? 'px-3.5 py-2.5 bg-slate-900 text-white border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs font-bold shrink-0'
            : 'px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold'
        }
      >
        <div
          className={`flex items-center gap-1.5 min-w-0 flex-1 ${
            isFullscreen ? 'text-white' : 'text-slate-800'
          }`}
        >
          <Video
            className={`w-3.5 h-3.5 shrink-0 ${
              isFullscreen ? 'text-indigo-400' : 'text-indigo-600'
            }`}
          />
          <span className="truncate">{label}</span>
          {driveId && !hideDriveSwitch && (
            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 text-[10px] font-bold shrink-0">
              Drive
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {driveId && !hideDriveSwitch && (
            <button
              type="button"
              onClick={() => setUseProxyStream((v) => !v)}
              className={`inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                isFullscreen ? 'text-slate-200 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="التبديل بين المشغل المباشر ومشغل Drive"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{useProxyStream ? 'مشغل Drive' : 'بث مباشر'}</span>
            </button>
          )}
          {!hideExternalLink && openExternalUrl && !cleanUrl.startsWith('blob:') && (driveId || ytId) && (
            <a
              href={openExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`hover:underline inline-flex items-center gap-1 whitespace-nowrap ${
                isFullscreen ? 'text-indigo-300' : 'text-indigo-700'
              }`}
              title="فتح الفيديو"
            >
              <span>فتح</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            className={`px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
              isFullscreen
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200'
            }`}
            title={isFullscreen ? 'تصغير الشاشة' : 'ملء الشاشة'}
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span>{isFullscreen ? 'تصغير' : 'ملء الشاشة'}</span>
          </button>
          {onRemove && !isFullscreen && (
            <button
              type="button"
              onClick={onRemove}
              className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="إزالة الفيديو"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className={frameContainerClass}>
        {ytId ? (
          <iframe
            src={`https://www.youtube.com/embed/${ytId}`}
            title={label}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : driveId ? (
          useProxyStream ? (
            <video
              ref={videoRef}
              key={`proxy-${driveId}`}
              src={`/api/proxy-video?id=${encodeURIComponent(driveId)}`}
              controls
              controlsList="nodownload"
              disablePictureInPicture
              playsInline
              preload="metadata"
              onContextMenu={(e) => e.preventDefault()}
              onError={() => setUseProxyStream(false)}
              className="w-full h-full object-contain bg-slate-950"
            />
          ) : (
            <div className="relative w-full h-full">
              <iframe
                key={`iframe-${driveId}`}
                src={`https://drive.google.com/file/d/${driveId}/preview`}
                title={label}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen"
                allowFullScreen
              />
              {hideExternalLink && (
                <div
                  aria-hidden="true"
                  onContextMenu={(e) => e.preventDefault()}
                  className="absolute top-0 right-0 w-16 h-16 z-10 bg-transparent"
                  title="مشاهدة محمية داخل المنصة"
                />
              )}
            </div>
          )
        ) : (
          <video
            ref={videoRef}
            src={playableMp4}
            controls
            controlsList="nodownload"
            disablePictureInPicture
            playsInline
            preload="metadata"
            onContextMenu={(e) => e.preventDefault()}
            className="w-full h-full object-contain bg-slate-950"
          />
        )}
      </div>
    </div>
  );
};
