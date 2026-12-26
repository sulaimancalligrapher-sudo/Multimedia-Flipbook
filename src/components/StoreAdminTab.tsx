import { useCallback, useEffect, useState } from 'react';
import type { CourseScheduleData } from '../types/flipbook';
import {
  DEFAULT_WEBHOOK_URL,
  fetchIDRegistrantsDetailed,
  setPortalAuthContext,
} from '../portal/bridge/portalApi';
import type {
  PortalPublicData,
  ProgramRequestRecord,
  StorePublicData,
  StudentRegistrant,
} from '../portal/bridge/types';
import {
  fetchPortalDataFromSheets,
  fetchProgramRequestsFromSheets,
  getLocalPortalData,
  saveLocalPortalData,
} from '../portal/utils/portalSheets';
import {
  fetchStoreDataFromSheets,
  getLocalStoreData,
  saveLocalStoreData,
} from '../portal/utils/storeSheets';
import { StoreAdminManager } from '../portal/components/store/StoreAdminManager';

interface StoreAdminTabProps {
  adminToken: string;
  courseSchedule?: CourseScheduleData | null;
  onSessionExpired: (message?: string) => void;
  onOpenStorefront: () => void;
}

export default function StoreAdminTab({
  adminToken,
  courseSchedule,
  onSessionExpired,
  onOpenStorefront,
}: StoreAdminTabProps) {
  setPortalAuthContext({
    adminToken,
    onSessionExpired: () => onSessionExpired(),
  });

  const [storeData, setStoreData] = useState<StorePublicData>(() => getLocalStoreData());
  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());
  const [registrants, setRegistrants] = useState<StudentRegistrant[]>([]);
  const [programRequests, setProgramRequests] = useState<ProgramRequestRecord[]>([]);
  const [loadingProgramRequests, setLoadingProgramRequests] = useState(false);

  const loadRegistrants = useCallback(async () => {
    const res = await fetchIDRegistrantsDetailed(DEFAULT_WEBHOOK_URL);
    if (res.success && Array.isArray(res.registrants)) {
      setRegistrants(res.registrants);
    }
  }, []);

  const loadProgramRequests = useCallback(async () => {
    setLoadingProgramRequests(true);
    try {
      const res = await fetchProgramRequestsFromSheets(DEFAULT_WEBHOOK_URL);
      if (Array.isArray(res.requests)) {
        setProgramRequests(res.requests);
      }
      return {
        success: Boolean(res.success),
        count: Array.isArray(res.requests) ? res.requests.length : 0,
      };
    } finally {
      setLoadingProgramRequests(false);
    }
  }, []);

  useEffect(() => {
    setPortalAuthContext({
      adminToken,
      onSessionExpired: () => onSessionExpired(),
    });
    let cancelled = false;
    fetchStoreDataFromSheets(DEFAULT_WEBHOOK_URL, true)
      .then((res) => {
        if (!cancelled && res.data) {
          setStoreData(res.data);
          saveLocalStoreData(res.data);
        }
      })
      .catch(() => {});
    fetchPortalDataFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && res.data) {
          setPortalData(res.data);
          saveLocalPortalData(res.data);
        }
      })
      .catch(() => {});
    void loadRegistrants();
    void loadProgramRequests();
    return () => {
      cancelled = true;
    };
  }, [adminToken, onSessionExpired, loadRegistrants, loadProgramRequests]);

  return (
    <div dir="rtl" className="w-full">
      <StoreAdminManager
        storeData={storeData}
        onUpdateStoreData={(next) => {
          setStoreData(next);
          saveLocalStoreData(next);
        }}
        portalData={portalData}
        onUpdatePortalData={(next) => {
          setPortalData(next);
          saveLocalPortalData(next);
        }}
        programs={courseSchedule?.programs || []}
        courseClassrooms={courseSchedule?.classrooms || []}
        registrants={registrants}
        programRequests={programRequests}
        loadingProgramRequests={loadingProgramRequests}
        onRefreshProgramRequests={loadProgramRequests}
        onRefreshRegistrants={() => {
          void loadRegistrants();
        }}
        webhookUrl={DEFAULT_WEBHOOK_URL}
        onOpenStorePreview={onOpenStorefront}
      />
    </div>
  );
}
