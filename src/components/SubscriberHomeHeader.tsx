import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import type { CourseScheduleData, SubscriberProfile } from '../types/flipbook';
import {
  fetchHomeContentFromSheets,
  getLocalHomeContentBlocks,
  stripSystemHomeBlocks,
} from '../portal/bridge/homeContent';
import type { HomeContentBlock } from '../portal/bridge/types';
import { HomeContentShowcase } from '../portal/components/HomeContentManager';
import { DEFAULT_WEBHOOK_URL as MARKING_URL, setMarkingAuthContext } from '../correction/bridge/markingApi';
import { fetchStudentMarkingCorrections } from '../correction/utils/markingSheets';
import type { TeacherCorrectionRecord } from '../correction/bridge/types';

const StudentCorrectionsModal = lazy(() =>
  import('../correction/components/StudentCorrectionsModal').then((m) => ({
    default: m.StudentCorrectionsModal,
  }))
);

interface SubscriberHomeHeaderProps {
  subscriber: SubscriberProfile | null;
  subscriberToken: string | null;
  courseSchedule: CourseScheduleData | null;
}

export default function SubscriberHomeHeader({
  subscriber,
  subscriberToken,
  courseSchedule,
}: SubscriberHomeHeaderProps) {
  const [blocks, setBlocks] = useState<HomeContentBlock[]>(() =>
    stripSystemHomeBlocks(getLocalHomeContentBlocks())
  );
  const [corrections, setCorrections] = useState<TeacherCorrectionRecord[]>([]);
  const [corrOpen, setCorrOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchHomeContentFromSheets()
      .then((res) => {
        if (!cancelled && Array.isArray(res.blocks)) {
          setBlocks(res.blocks);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const loadCorrections = useCallback(async () => {
    if (!subscriber?.id) return;
    setMarkingAuthContext({ subscriberToken });
    const list = await fetchStudentMarkingCorrections(
      MARKING_URL,
      subscriber.id,
      subscriber.name
    );
    setCorrections(Array.isArray(list) ? list : []);
  }, [subscriber?.id, subscriber?.name, subscriberToken]);

  useEffect(() => {
    if (!subscriber?.id || !subscriberToken) return;
    void loadCorrections();
  }, [subscriber?.id, subscriberToken, loadCorrections]);

  const activeBlocks = stripSystemHomeBlocks(blocks).filter((b) => {
    if (!b.enabled) return false;
    const targets = (b.programIds || []).filter((id) => id && id !== 'all');
    if (targets.length === 0) return true;
    return subscriber?.programId ? targets.includes(subscriber.programId) : false;
  });

  if (activeBlocks.length === 0 && !subscriber) return null;

  return (
    <div dir="rtl" className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 space-y-3">
      {subscriber && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setCorrOpen(true);
              void loadCorrections();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4 text-emerald-700" />
            <span>تصحيحات المعلم</span>
            {corrections.length > 0 && (
              <span className="inline-flex items-center justify-center rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold">
                {corrections.length}
              </span>
            )}
          </button>
        </div>
      )}

      {activeBlocks.length > 0 && (
        <HomeContentShowcase
          blocks={blocks}
          activeProgramId={subscriber?.programId}
          programsList={courseSchedule?.programs || []}
          lang="ar"
        />
      )}

      {corrOpen && subscriber && (
        <Suspense fallback={null}>
          <StudentCorrectionsModal
            isOpen={corrOpen}
            onClose={() => setCorrOpen(false)}
            studentId={subscriber.id}
            studentName={subscriber.name}
            corrections={corrections}
            onRefresh={loadCorrections}
            currentLang="ar"
          />
        </Suspense>
      )}
    </div>
  );
}
