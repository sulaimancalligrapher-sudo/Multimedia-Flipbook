import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { arTrackingService, type ARTrackingState } from './arTrackingService';
import { HandSkeletonOverlay } from './HandSkeletonOverlay';
import { RoyalCrownOverlay } from './RoyalCrownOverlay';
import { getScreenPointFromVideo } from './arProjection';
import type { ARRewardTier, WritingHandTrackingMode } from '../types/flipbook';

interface ARCameraOverlayProps {
  isARMode: boolean;
  trackingMode: WritingHandTrackingMode;
  showCrown: boolean;
  activeReward?: ARRewardTier | null;
  facingMode: 'user' | 'environment';
  isMirrored: boolean;
  onCursorUpdate: (cursor: { x: number; y: number } | null, isPinching: boolean) => void;
  onVideoElementReady: (video: HTMLVideoElement | null) => void;
  onCrownCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onDetectionUpdate?: (status: {
    handsCount: number;
    isPinching: boolean;
    faceDetected: boolean;
    fps: number;
  }) => void;
}

export const ARCameraOverlay: React.FC<ARCameraOverlayProps> = React.memo(
  ({
    isARMode,
    trackingMode,
    showCrown,
    activeReward = null,
    facingMode,
    isMirrored,
    onCursorUpdate,
    onVideoElementReady,
    onCrownCanvasReady,
    onDetectionUpdate,
  }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const videoRef = useRef<HTMLVideoElement>(null);
    const [retryTick, setRetryTick] = useState(0);
    const [arState, setArState] = useState<ARTrackingState>({
      hands: [],
      face: null,
      cursor: null,
      isPinching: false,
      videoWidth: 1280,
      videoHeight: 720,
      fps: 0,
    });
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [isStarting, setIsStarting] = useState(false);
    const [dimensions, setDimensions] = useState({ width: 800, height: 600 });
    const dimsRef = useRef(dimensions);
    dimsRef.current = dimensions;
    const isMirroredRef = useRef(isMirrored);
    isMirroredRef.current = isMirrored;
    const trackingModeRef = useRef(trackingMode);
    trackingModeRef.current = trackingMode;
    const showCrownRef = useRef(showCrown);
    showCrownRef.current = showCrown;
    const cursorCallbackRef = useRef(onCursorUpdate);
    cursorCallbackRef.current = onCursorUpdate;
    const detectionCallbackRef = useRef(onDetectionUpdate);
    detectionCallbackRef.current = onDetectionUpdate;
    const lastDetectionEmitRef = useRef({
      time: 0,
      handsCount: -1,
      isPinching: false,
      faceDetected: false,
    });
    const hadOverlayRenderRef = useRef(false);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect;
          if (width > 0 && height > 0) setDimensions({ width, height });
        }
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, []);

    useEffect(() => {
      arTrackingService.setMirrored(isMirrored);
    }, [isMirrored]);

    useEffect(() => {
      arTrackingService.setTrackHands(trackingMode !== 'off');
      arTrackingService.setMaxHands(trackingMode === 'two_hands' ? 2 : 1);
      if (trackingMode === 'off') {
        cursorCallbackRef.current(null, false);
      }
    }, [trackingMode]);

    useEffect(() => {
      arTrackingService.setTrackFace(showCrown);
    }, [showCrown]);

    useEffect(() => {
      if (!isARMode) {
        arTrackingService.stop();
        onVideoElementReady(null);
        cursorCallbackRef.current(null, false);
        hadOverlayRenderRef.current = false;
        setArState({
          hands: [],
          face: null,
          cursor: null,
          isPinching: false,
          videoWidth: 1280,
          videoHeight: 720,
          fps: 0,
        });
        return;
      }

      let isCurrent = true;
      setIsStarting(true);
      setCameraError(null);

      const startCamera = async () => {
        const video = videoRef.current;
        if (!video) return;
        onVideoElementReady(video);
        const success = await arTrackingService.start(
          video,
          facingMode,
          isMirroredRef.current,
          (state: ARTrackingState) => {
            if (!isCurrent) return;
            const hasHands = trackingModeRef.current !== 'off' && state.hands.length > 0;
            const hasFace = showCrownRef.current && Boolean(state.face?.detected);
            const hasOverlayNow = hasHands || hasFace;
            if (hasOverlayNow || hadOverlayRenderRef.current) {
              hadOverlayRenderRef.current = hasOverlayNow;
              setArState(state);
            }

            if (detectionCallbackRef.current) {
              const now = performance.now();
              const handsCount = state.hands.length;
              const faceDetected = Boolean(state.face?.detected);
              const last = lastDetectionEmitRef.current;
              const discreteChanged =
                handsCount !== last.handsCount ||
                state.isPinching !== last.isPinching ||
                faceDetected !== last.faceDetected;
              if (discreteChanged || now - last.time >= 600) {
                lastDetectionEmitRef.current = {
                  time: now,
                  handsCount,
                  isPinching: state.isPinching,
                  faceDetected,
                };
                detectionCallbackRef.current({
                  handsCount,
                  isPinching: state.isPinching,
                  faceDetected,
                  fps: state.fps,
                });
              }
            }

            if (trackingModeRef.current === 'off') return;
            const vid = videoRef.current;
            const containerW =
              vid && vid.clientWidth > 0 ? vid.clientWidth : dimsRef.current.width || 800;
            const containerH =
              vid && vid.clientHeight > 0 ? vid.clientHeight : dimsRef.current.height || 600;
            const videoW =
              vid && vid.videoWidth > 0 ? vid.videoWidth : state.videoWidth || 1280;
            const videoH =
              vid && vid.videoHeight > 0 ? vid.videoHeight : state.videoHeight || 720;

            if (!state.hands || state.hands.length === 0) {
              cursorCallbackRef.current(null, false);
              return;
            }
            const activeHand =
              state.hands.find((h) => h.isPinching) ||
              (state.hands.length > 1 && state.hands[1].handedness === 'Right'
                ? state.hands[1]
                : state.hands[0]);
            if (!activeHand || !activeHand.landmarks || !activeHand.landmarks[8]) {
              cursorCallbackRef.current(null, false);
              return;
            }
            const targetPoint = state.cursor || activeHand.landmarks[8];
            const screenCursor = getScreenPointFromVideo(
              targetPoint,
              containerW,
              containerH,
              videoW,
              videoH,
              isMirroredRef.current
            );
            cursorCallbackRef.current(screenCursor, activeHand.isPinching);
          }
        );
        if (isCurrent) {
          setIsStarting(false);
          if (!success) {
            setCameraError(
              'تعذر فتح الكاميرا. يرجى التأكد من منح الإذن للمتصفح والمحاولة مجدداً.'
            );
          }
        }
      };

      void startCamera();
      return () => {
        isCurrent = false;
        arTrackingService.stop();
        onVideoElementReady(null);
      };
    }, [isARMode, facingMode, onVideoElementReady, retryTick]);

    if (!isARMode) return null;

    return (
      <div
        ref={containerRef}
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-2xl"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: isMirrored ? 'scaleX(-1)' : 'none' }}
        />

        <HandSkeletonOverlay
          hands={arState.hands}
          videoWidth={arState.videoWidth}
          videoHeight={arState.videoHeight}
          isMirrored={isMirrored}
          trackingMode={trackingMode}
        />

        <RoyalCrownOverlay
          face={arState.face}
          videoWidth={arState.videoWidth}
          videoHeight={arState.videoHeight}
          isMirrored={isMirrored}
          showCrown={showCrown}
          activeReward={activeReward}
          onCanvasReady={onCrownCanvasReady}
        />

        {isStarting && (
          <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/85 backdrop-blur-sm">
            <div className="mb-3 h-11 w-11 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
            <p className="text-sm font-semibold text-amber-300">
              جاري تشغيل كاميرا الواقع المعزز...
            </p>
          </div>
        )}

        {cameraError && (
          <div className="pointer-events-auto absolute top-3 right-3 left-3 z-40 flex items-center gap-3 rounded-xl border border-red-500/50 bg-red-950/95 p-3 text-xs text-red-100 shadow-xl sm:text-sm">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-400" />
            <div className="flex-1">{cameraError}</div>
            <button
              type="button"
              onClick={() => {
                setCameraError(null);
                setRetryTick((n) => n + 1);
              }}
              className="cursor-pointer rounded-lg bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-600"
            >
              إعادة المحاولة
            </button>
          </div>
        )}
      </div>
    );
  }
);

ARCameraOverlay.displayName = 'ARCameraOverlay';
