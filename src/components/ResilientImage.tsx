import { useEffect, useMemo, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { getImageCandidates } from '../utils/mediaLinks';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  onClick?: () => void;
  onLoadedSrc?: (workingSrc: string) => void;
  onAllFailed?: () => void;
  compactFallback?: boolean;
}

export default function ResilientImage({
  src,
  alt,
  className = '',
  onClick,
  onLoadedSrc,
  onAllFailed,
  compactFallback = false,
}: ResilientImageProps) {
  const candidates = useMemo(() => getImageCandidates(src), [src]);
  const [attemptIndex, setAttemptIndex] = useState(0);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setAttemptIndex(0);
    const noCandidates = candidates.length === 0;
    setFailedAll(noCandidates);
    if (noCandidates) onAllFailed?.();
  }, [src, candidates.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSrc = candidates[attemptIndex] || '';

  if (failedAll || !activeSrc) {
    if (compactFallback) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-slate-100 text-amber-600">
          <AlertCircle className="w-4 h-4" />
        </div>
      );
    }
    return (
      <div className="h-56 flex flex-col items-center justify-center gap-2 text-slate-500 p-4 text-center bg-slate-50">
        <AlertCircle className="w-7 h-7 text-amber-600" />
        <p className="text-sm font-medium text-slate-700">تعذر عرض الصورة من الرابط</p>
        <p className="text-xs text-slate-500 max-w-md">
          تأكد أن ملف Google Drive مضبوط على "أي شخص لديه الرابط" وأنه رابط ملف صورة وليس رابط مجلد.
        </p>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onClick={onClick}
      onLoad={() => onLoadedSrc?.(activeSrc)}
      onError={() => {
        if (attemptIndex + 1 < candidates.length) {
          setAttemptIndex((idx) => idx + 1);
        } else {
          setFailedAll(true);
          onAllFailed?.();
        }
      }}
      className={className}
    />
  );
}
