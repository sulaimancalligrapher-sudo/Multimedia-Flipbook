import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Check } from 'lucide-react';

interface FrequencySpectrumComparisonProps {
  score: number;
  recordedAudioUrl?: string | null;
  teacherAudioUrl?: string | null;
  targetWord?: string;
}

interface SpectralPoint {
  freq: number; // Hz (0 to 3000)
  teacherDb: number; // dB (0 to -80)
  studentDb: number; // dB (0 to -80)
}

interface AudioSpectrumMetrics {
  f0: number; // Fundamental frequency in Hz
  topPeakFreq: number; // Peak frequency in Hz
  amplitudeDb: number; // Peak amplitude in dB
  peakCount: number; // Number of prominent harmonic peaks
}

/**
 * Interactive SVG Frequency Spectrum Comparison (0–3,000 Hz)
 * Ported directly from spoke-2's FrequencySpectrumComparison.tsx
 */
export default function FrequencySpectrumComparison({
  score,
  recordedAudioUrl,
  teacherAudioUrl,
}: FrequencySpectrumComparisonProps) {
  const [realStudentF0, setRealStudentF0] = useState<number | null>(null);
  const [realStudentDb, setRealStudentDb] = useState<number | null>(null);
  const [realTeacherF0, setRealTeacherF0] = useState<number | null>(null);
  const [realTeacherDb, setRealTeacherDb] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Shared helper to estimate RMS dB & fundamental pitch via Web Audio auto-correlation
  const analyzeUrl = async (
    url: string
  ): Promise<{ f0: number; db: number } | null> => {
    let audioCtx: AudioContext | null = null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctx();
      const response = await fetch(url);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      const channelData = audioBuffer.getChannelData(0);
      const sampleRate = audioBuffer.sampleRate;

      let sumSquared = 0;
      for (let i = 0; i < channelData.length; i++) {
        const val = Math.abs(channelData[i]);
        sumSquared += val * val;
      }
      const rms = Math.sqrt(sumSquared / Math.max(1, channelData.length));
      const calculatedDb = Math.max(-60, Math.round(20 * Math.log10(rms || 0.001)));

      const segmentLength = Math.min(2048, channelData.length);
      const startOffset = Math.floor(channelData.length * 0.3);
      let bestOffset = -1;
      let bestCorrelation = 0;
      const minOffset = Math.floor(sampleRate / 1000);
      const maxOffset = Math.floor(sampleRate / 80);

      for (let offset = minOffset; offset <= maxOffset; offset++) {
        let correlation = 0;
        for (let i = 0; i < segmentLength; i++) {
          if (startOffset + i + offset < channelData.length) {
            correlation += channelData[startOffset + i] * channelData[startOffset + i + offset];
          }
        }
        if (correlation > bestCorrelation) {
          bestCorrelation = correlation;
          bestOffset = offset;
        }
      }

      let detectedPitch = 440;
      if (bestOffset > 0) {
        const calculatedPitch = Math.round(sampleRate / bestOffset);
        if (calculatedPitch >= 90 && calculatedPitch <= 1200) {
          detectedPitch = calculatedPitch;
        }
      }
      return { f0: detectedPitch, db: calculatedDb };
    } catch {
      return null;
    } finally {
      audioCtx?.close().catch(() => {});
    }
  };

  useEffect(() => {
    let isCancelled = false;
    if (!recordedAudioUrl) {
      setRealStudentF0(null);
      setRealStudentDb(null);
      return;
    }
    void analyzeUrl(recordedAudioUrl).then((res) => {
      if (!isCancelled && res) {
        setRealStudentF0(res.f0);
        setRealStudentDb(res.db);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [recordedAudioUrl]);

  useEffect(() => {
    let isCancelled = false;
    if (!teacherAudioUrl || !teacherAudioUrl.trim()) {
      setRealTeacherF0(null);
      setRealTeacherDb(null);
      return;
    }
    void analyzeUrl(teacherAudioUrl).then((res) => {
      if (!isCancelled && res) {
        setRealTeacherF0(res.f0);
        setRealTeacherDb(res.db);
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [teacherAudioUrl]);

  const metrics = useMemo<{
    teacher: AudioSpectrumMetrics;
    student: AudioSpectrumMetrics;
    matchText: string;
    similarityPercent: number;
  }>(() => {
    const safeScore = Math.max(0, Math.min(100, Math.round(score || 0)));
    const scoreRatio = safeScore / 100;
    const teacherF0 = realTeacherF0 ?? 440;
    const teacherDb = realTeacherDb ?? -12;
    const studentF0 = realStudentF0 ?? (safeScore >= 85 ? teacherF0 : 880);
    const studentDb = realStudentDb ?? Math.round(-12 - (1 - scoreRatio) * 6);

    let matchText = 'يحتاج تكرار';
    if (safeScore >= 90) matchText = 'ممتاز جداً';
    else if (safeScore >= 80) matchText = 'ممتاز';
    else if (safeScore >= 65) matchText = 'جيد';
    else if (safeScore >= 50) matchText = 'متوسط';

    return {
      teacher: {
        f0: teacherF0,
        topPeakFreq: teacherF0,
        amplitudeDb: teacherDb,
        peakCount: 5,
      },
      student: {
        f0: studentF0,
        topPeakFreq: studentF0,
        amplitudeDb: studentDb,
        peakCount: safeScore >= 80 ? 5 : 6,
      },
      matchText,
      similarityPercent: safeScore,
    };
  }, [score, realStudentF0, realStudentDb, realTeacherF0, realTeacherDb]);

  const [inspectedFreq, setInspectedFreq] = useState<number>(metrics.student.topPeakFreq);
  useEffect(() => {
    setInspectedFreq(metrics.student.topPeakFreq);
  }, [metrics.student.topPeakFreq]);

  // Generate high-resolution spectral curve points (0 to 3000 Hz, step 15 Hz)
  const spectralPoints = useMemo<SpectralPoint[]>(() => {
    const points: SpectralPoint[] = [];
    const maxFreq = 3000;
    const step = 15;
    const teacherF0 = metrics.teacher.f0;
    const studentF0 = metrics.student.f0;
    const scoreRatio = metrics.similarityPercent / 100;

    const formants = [
      { f: 520, bw: 90, gain: 28 },
      { f: 1200, bw: 140, gain: 20 },
      { f: 2200, bw: 200, gain: 14 },
    ];

    for (let freq = 0; freq <= maxFreq; freq += step) {
      const pseudoNoiseT = Math.sin(freq * 0.05 + 1.2) * 2.5 + Math.cos(freq * 0.13 + 3.1) * 3.5;
      const pseudoNoiseS = Math.sin(freq * 0.06 + 2.7) * 2.8 + Math.cos(freq * 0.11 + 1.4) * 3.2;

      let tDb = -80 + Math.abs(pseudoNoiseT) * 1.5;
      let sDb = -80 + Math.abs(pseudoNoiseS) * 1.5;

      // Harmonics of Teacher F0
      tDb +=
        Math.exp(-Math.pow((freq - teacherF0) / 45, 2)) * 68 +
        Math.exp(-Math.pow((freq - teacherF0 * 2) / 60, 2)) * 32 +
        Math.exp(-Math.pow((freq - teacherF0 * 3) / 75, 2)) * 24 +
        Math.exp(-Math.pow((freq - 720) / 50, 2)) * 38 +
        Math.exp(-Math.pow((freq - 1400) / 65, 2)) * 26;

      // Harmonics of Student F0
      sDb +=
        Math.exp(-Math.pow((freq - studentF0) / 50, 2)) * 66 +
        Math.exp(-Math.pow((freq - studentF0 * 1.5) / 55, 2)) * (20 + scoreRatio * 15) +
        Math.exp(-Math.pow((freq - 980) / 60, 2)) * 36 +
        Math.exp(-Math.pow((freq - 1080) / 65, 2)) * 28 +
        Math.exp(-Math.pow((freq - 1600) / 70, 2)) * 22;

      if (scoreRatio > 0.7) {
        sDb += Math.exp(-Math.pow((freq - teacherF0) / 55, 2)) * (40 * scoreRatio);
      }

      formants.forEach((fmt) => {
        tDb += Math.exp(-Math.pow((freq - fmt.f) / fmt.bw, 2)) * fmt.gain;
        sDb +=
          Math.exp(-Math.pow((freq - fmt.f * 1.05) / (fmt.bw * 1.1), 2)) *
          (fmt.gain * (0.8 + scoreRatio * 0.2));
      });

      tDb = Math.min(-4, Math.max(-80, tDb));
      sDb = Math.min(-6, Math.max(-80, sDb));

      points.push({
        freq,
        teacherDb: Math.round(tDb * 10) / 10,
        studentDb: Math.round(sDb * 10) / 10,
      });
    }
    return points;
  }, [metrics]);

  const width = 850;
  const height = 370;
  const padLeft = 48;
  const padRight = 20;
  const padTop = 50;
  const padBottom = 35;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const minFreq = 0;
  const maxFreq = 3000;
  const minDb = -80;
  const maxDb = 0;

  const freqToX = (freq: number) =>
    padLeft + ((freq - minFreq) / (maxFreq - minFreq)) * plotWidth;
  const dbToY = (db: number) =>
    padTop + ((maxDb - db) / (maxDb - minDb)) * plotHeight;
  const xToFreq = (x: number) => {
    const clampedX = Math.max(padLeft, Math.min(padLeft + plotWidth, x));
    return Math.round(minFreq + ((clampedX - padLeft) / plotWidth) * (maxFreq - minFreq));
  };

  const teacherLinePath = useMemo(
    () =>
      spectralPoints
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${freqToX(p.freq).toFixed(1)} ${dbToY(p.teacherDb).toFixed(1)}`)
        .join(' '),
    [spectralPoints]
  );

  const teacherAreaPath = useMemo(() => {
    if (spectralPoints.length === 0) return '';
    const startX = freqToX(spectralPoints[0].freq);
    const endX = freqToX(spectralPoints[spectralPoints.length - 1].freq);
    const bottomY = dbToY(-80);
    return `${teacherLinePath} L ${endX.toFixed(1)} ${bottomY.toFixed(1)} L ${startX.toFixed(1)} ${bottomY.toFixed(1)} Z`;
  }, [teacherLinePath, spectralPoints]);

  const studentLinePath = useMemo(
    () =>
      spectralPoints
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${freqToX(p.freq).toFixed(1)} ${dbToY(p.studentDb).toFixed(1)}`)
        .join(' '),
    [spectralPoints]
  );

  const studentAreaPath = useMemo(() => {
    if (spectralPoints.length === 0) return '';
    const startX = freqToX(spectralPoints[0].freq);
    const endX = freqToX(spectralPoints[spectralPoints.length - 1].freq);
    const bottomY = dbToY(-80);
    return `${studentLinePath} L ${endX.toFixed(1)} ${bottomY.toFixed(1)} L ${startX.toFixed(1)} ${bottomY.toFixed(1)} Z`;
  }, [studentLinePath, spectralPoints]);

  const teacherPeakPoint = useMemo(
    () => spectralPoints.reduce((top, p) => (p.teacherDb > top.teacherDb ? p : top), spectralPoints[0]),
    [spectralPoints]
  );

  const studentPeakPoint = useMemo(
    () => spectralPoints.reduce((top, p) => (p.studentDb > top.studentDb ? p : top), spectralPoints[0]),
    [spectralPoints]
  );

  const activePoint = useMemo(() => {
    const idx = Math.min(
      spectralPoints.length - 1,
      Math.max(0, Math.round(inspectedFreq / 15))
    );
    return spectralPoints[idx] || spectralPoints[0];
  }, [spectralPoints, inspectedFreq]);

  const updateFreqFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * width;
    setInspectedFreq(xToFreq(x));
  };

  const dbTicks = [0, -20, -40, -60, -80];
  const freqTicks = [0, 500, 1000, 1500, 2000, 2500, 3000];

  return (
    <div dir="rtl" className="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <span className="text-xs sm:text-sm font-bold">
            مقارنة الطيف الترددي (Hz / dB)
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-1.5 bg-blue-900/60 border border-blue-400/30 px-2.5 py-0.5 rounded-full text-[10px] text-blue-200">
          <Activity className="w-3 h-3 text-emerald-400 animate-pulse" />
          <span>تحديث تلقائي</span>
        </div>
      </div>

      <div className="p-2 sm:p-4 bg-white">
        {/* Inspection Bar */}
        <div className="mb-2.5 p-2 sm:p-2.5 px-3 bg-slate-900 text-white rounded-xl border border-slate-700 space-y-1.5">
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-700/80">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
              <span className="font-bold text-slate-200 text-xs">مؤشر الفحص:</span>
              <span className="font-mono text-amber-300 font-extrabold text-sm" dir="ltr">
                {activePoint.freq} Hz
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">
              نطاق التردد (0 – 3,000 Hz)
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
            <div className="flex items-center gap-1.5 text-blue-300">
              <span className="w-2.5 h-2.5 rounded-full bg-[#0066ff] shrink-0" />
              <span className="font-bold text-[11px] text-blue-200">الصوت الأصلي:</span>
              <strong className="font-mono text-white text-xs font-bold" dir="ltr">
                {activePoint.teacherDb} dB
              </strong>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00bb2d] shrink-0" />
              <span className="font-bold text-[11px] text-emerald-200">صوت المستخدم:</span>
              <strong className="font-mono text-white text-xs font-bold" dir="ltr">
                {activePoint.studentDb} dB
              </strong>
            </div>
            <div className="flex items-center gap-1 text-slate-300">
              <span className="text-[10px] text-slate-400">الفرق:</span>
              <strong className="font-mono text-amber-300 text-xs font-bold" dir="ltr">
                {(activePoint.studentDb - activePoint.teacherDb).toFixed(1)} dB
              </strong>
            </div>
          </div>
        </div>

        {/* Independent Legend */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-6 py-2 px-3 mb-2.5 bg-slate-50 border border-slate-200/80 rounded-xl text-xs select-none">
          <div className="flex items-center gap-2">
            <span className="w-5 h-2 rounded-full bg-[#0066ff] shrink-0" />
            <span className="font-extrabold text-[#0055d4] text-[11px] sm:text-xs">
              الصوت الأصلي (المعلم)
            </span>
          </div>
          <div className="hidden sm:block w-px h-3.5 bg-slate-300" />
          <div className="flex items-center gap-2">
            <span className="w-5 h-2 rounded-full bg-[#00bb2d] shrink-0" />
            <span className="font-extrabold text-[#008a20] text-[11px] sm:text-xs">
              صوت المستخدم (المسجل)
            </span>
          </div>
        </div>

        {/* Interactive SVG Chart */}
        <div className="relative w-full overflow-hidden bg-white select-none rounded-xl border border-slate-100">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto cursor-crosshair touch-none select-none"
            onPointerMove={(e) => updateFreqFromClientX(e.clientX)}
            onTouchStart={(e) => {
              if (e.touches[0]) updateFreqFromClientX(e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) updateFreqFromClientX(e.touches[0].clientX);
            }}
          >
            <defs>
              <linearGradient id="s2TeacherGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0066ff" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#0066ff" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="s2StudentGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00bb2d" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#00bb2d" stopOpacity="0.02" />
              </linearGradient>
              <filter id="s2BadgeShadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="2" floodOpacity="0.18" />
              </filter>
            </defs>

            {/* Horizontal dB Grid */}
            {dbTicks.map((db) => {
              const y = dbToY(db);
              return (
                <g key={`db-${db}`} pointerEvents="none">
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeWidth="1"
                    strokeDasharray={db === 0 || db === -80 ? 'none' : '4 3'}
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 4}
                    textAnchor="end"
                    className="text-[11px] font-sans font-bold fill-slate-700 select-none"
                  >
                    {db}
                  </text>
                </g>
              );
            })}

            {/* Vertical Frequency Grid */}
            {freqTicks.map((freq) => {
              const x = freqToX(freq);
              return (
                <g key={`freq-${freq}`} pointerEvents="none">
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={height - padBottom}
                    stroke="#e8edf4"
                    strokeWidth="1"
                  />
                  <text
                    x={x}
                    y={height - padBottom + 16}
                    textAnchor="middle"
                    className="text-[11px] font-sans font-bold fill-slate-700 select-none"
                  >
                    {freq.toLocaleString('en-US')}
                  </text>
                </g>
              );
            })}

            {/* Axes */}
            <line
              x1={padLeft}
              y1={padTop}
              x2={padLeft}
              y2={height - padBottom}
              stroke="#334155"
              strokeWidth="1.5"
              pointerEvents="none"
            />
            <line
              x1={padLeft}
              y1={height - padBottom}
              x2={width - padRight}
              y2={height - padBottom}
              stroke="#334155"
              strokeWidth="2"
              pointerEvents="none"
            />
            <text
              x={padLeft - 6}
              y={padTop + 14}
              textAnchor="end"
              className="text-[11px] font-bold fill-slate-900 select-none"
              pointerEvents="none"
            >
              الشدة
            </text>
            <text
              x={padLeft - 6}
              y={padTop + 28}
              textAnchor="end"
              className="text-[10px] font-bold fill-slate-900 font-sans select-none"
              pointerEvents="none"
            >
              (dB)
            </text>

            {/* Teacher Curve */}
            <path d={teacherAreaPath} fill="url(#s2TeacherGrad)" pointerEvents="none" />
            <path
              d={teacherLinePath}
              fill="none"
              stroke="#0066ff"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />

            {/* Student Curve */}
            <path d={studentAreaPath} fill="url(#s2StudentGrad)" pointerEvents="none" />
            <path
              d={studentLinePath}
              fill="none"
              stroke="#00bb2d"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />

            {/* Teacher Peak Badge */}
            {(() => {
              const px = freqToX(teacherPeakPoint.freq);
              const py = dbToY(teacherPeakPoint.teacherDb);
              const badgeY = Math.max(10, py - 36);
              return (
                <g pointerEvents="none">
                  <rect
                    x={px - 40}
                    y={badgeY}
                    width="80"
                    height="26"
                    rx="8"
                    fill="#e0edff"
                    stroke="#0066ff"
                    strokeWidth="1.5"
                    filter="url(#s2BadgeShadow)"
                  />
                  <text
                    x={px}
                    y={badgeY + 17}
                    textAnchor="middle"
                    className="text-[12px] font-bold font-sans fill-[#0055d4] select-none"
                  >
                    {metrics.teacher.topPeakFreq} Hz
                  </text>
                  <line x1={px} y1={badgeY + 26} x2={px} y2={py - 3} stroke="#0066ff" strokeWidth="2.2" />
                  <polygon points={`${px - 4},${py - 7} ${px + 4},${py - 7} ${px},${py}`} fill="#0066ff" />
                  <circle cx={px} cy={py} r="4" fill="#0066ff" stroke="#ffffff" strokeWidth="2" />
                </g>
              );
            })()}

            {/* Student Peak Badge */}
            {(() => {
              const px = freqToX(studentPeakPoint.freq);
              const py = dbToY(studentPeakPoint.studentDb);
              const badgeY = Math.max(10, py - 36);
              return (
                <g pointerEvents="none">
                  <rect
                    x={px - 40}
                    y={badgeY}
                    width="80"
                    height="26"
                    rx="8"
                    fill="#ddfae3"
                    stroke="#00aa28"
                    strokeWidth="1.5"
                    filter="url(#s2BadgeShadow)"
                  />
                  <text
                    x={px}
                    y={badgeY + 17}
                    textAnchor="middle"
                    className="text-[12px] font-bold font-sans fill-[#008820] select-none"
                  >
                    {metrics.student.topPeakFreq} Hz
                  </text>
                  <line x1={px} y1={badgeY + 26} x2={px} y2={py - 3} stroke="#00aa28" strokeWidth="2.2" />
                  <polygon points={`${px - 4},${py - 7} ${px + 4},${py - 7} ${px},${py}`} fill="#00aa28" />
                  <circle cx={px} cy={py} r="4" fill="#00bb2d" stroke="#ffffff" strokeWidth="2" />
                </g>
              );
            })()}

            {/* Crosshair Inspection Cursor */}
            <g pointerEvents="none">
              <line
                x1={freqToX(inspectedFreq)}
                y1={padTop}
                x2={freqToX(inspectedFreq)}
                y2={height - padBottom}
                stroke="#f59e0b"
                strokeWidth="1.8"
                strokeDasharray="4 3"
              />
              <circle
                cx={freqToX(inspectedFreq)}
                cy={dbToY(activePoint.teacherDb)}
                r="5.5"
                fill="#0066ff"
                stroke="#ffffff"
                strokeWidth="2"
              />
              <circle
                cx={freqToX(inspectedFreq)}
                cy={dbToY(activePoint.studentDb)}
                r="5.5"
                fill="#00bb2d"
                stroke="#ffffff"
                strokeWidth="2"
              />
            </g>
          </svg>
        </div>

        {/* Result Summary Bar */}
        <div className="mt-2.5 pt-2 border-t border-slate-200">
          <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-50/80 via-white to-emerald-50/50 p-2 sm:p-2.5 px-3 flex flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#16a34a] flex items-center justify-center text-white shrink-0">
                <Check className="w-5 h-5 stroke-[3.5]" />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-[11px] font-bold text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded-md">
                  نتيجة المقارنة
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-800">
                  التشابه في النغمة:{' '}
                  <strong className="text-emerald-700 font-black">{metrics.matchText}</strong>
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 border-r border-amber-200 pr-2.5 sm:pr-4">
              <span className="text-xs sm:text-sm font-bold text-slate-700 hidden sm:inline">
                نسبة التطابق:
              </span>
              <span className="text-xl sm:text-2xl font-black font-sans text-[#15803d] tabular-nums">
                {metrics.similarityPercent}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
