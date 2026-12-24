import { useEffect, useState } from 'react';
import type { CourseScheduleData } from '../types/flipbook';
import { DEFAULT_WEBHOOK_URL, setPortalAuthContext } from '../portal/bridge/portalApi';
import type { HomeContentBlock } from '../portal/bridge/types';
import {
  fetchHomeContentFromSheets,
  getLocalHomeContentBlocks,
  saveLocalHomeContentBlocks,
  stripSystemHomeBlocks,
} from '../portal/bridge/homeContent';
import { HomeContentAdminManager } from '../portal/components/HomeContentManager';

export interface HomeContentAdminTabProps {
  adminToken: string;
  onSessionExpired?: (message?: string) => void;
  courseSchedule: CourseScheduleData | null;
}

export default function HomeContentAdminTab({
  adminToken,
  onSessionExpired,
  courseSchedule,
}: HomeContentAdminTabProps) {
  setPortalAuthContext({
    adminToken,
    onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
  });

  const [blocks, setBlocks] = useState<HomeContentBlock[]>(() =>
    stripSystemHomeBlocks(getLocalHomeContentBlocks())
  );

  useEffect(() => {
    setPortalAuthContext({
      adminToken,
      onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
    });
    let cancelled = false;
    fetchHomeContentFromSheets()
      .then((res) => {
        if (!cancelled && Array.isArray(res.blocks)) {
          setBlocks(stripSystemHomeBlocks(res.blocks));
          saveLocalHomeContentBlocks(res.blocks);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminToken, onSessionExpired]);

  return (
    <div dir="rtl" className="w-full">
      <HomeContentAdminManager
        webhookUrl={DEFAULT_WEBHOOK_URL}
        blocks={blocks}
        onUpdateBlocks={(next: HomeContentBlock[]) => {
          setBlocks(stripSystemHomeBlocks(next));
          saveLocalHomeContentBlocks(next);
        }}
        coursePrograms={courseSchedule?.programs || []}
        courseSchedule={courseSchedule || undefined}
      />
    </div>
  );
}
