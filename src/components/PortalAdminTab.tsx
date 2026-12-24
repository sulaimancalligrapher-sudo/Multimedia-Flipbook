import { useEffect, useState } from 'react';
import type { CourseScheduleData } from '../types/flipbook';
import { DEFAULT_WEBHOOK_URL, setPortalAuthContext } from '../portal/bridge/portalApi';
import type { PortalPublicData, RegistrationQuestion } from '../portal/bridge/types';
import {
  fetchPortalDataFromSheets,
  fetchRegistrationQuestionsFromSheets,
  getLocalPortalData,
  getLocalRegistrationQuestions,
  saveLocalPortalData,
  saveLocalRegistrationQuestions,
} from '../portal/utils/portalSheets';
import { PortalAdminManager } from '../portal/components/PortalAdminManager';

export interface PortalAdminTabProps {
  adminToken: string;
  onSessionExpired?: (message?: string) => void;
  courseSchedule: CourseScheduleData | null;
}

export default function PortalAdminTab({
  adminToken,
  onSessionExpired,
  courseSchedule,
}: PortalAdminTabProps) {
  setPortalAuthContext({
    adminToken,
    onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
  });

  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());
  const [questions, setQuestions] = useState<RegistrationQuestion[]>(() =>
    getLocalRegistrationQuestions()
  );

  useEffect(() => {
    setPortalAuthContext({
      adminToken,
      onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
    });
    let cancelled = false;
    fetchPortalDataFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && res.data) {
          setPortalData(res.data);
          saveLocalPortalData(res.data);
        }
      })
      .catch(() => {});
    fetchRegistrationQuestionsFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && Array.isArray(res.questions)) {
          setQuestions(res.questions);
          saveLocalRegistrationQuestions(res.questions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminToken, onSessionExpired]);

  return (
    <div dir="rtl" className="w-full">
      <PortalAdminManager
        webhookUrl={DEFAULT_WEBHOOK_URL}
        portalData={portalData}
        onUpdatePortalData={(next) => {
          setPortalData(next);
          saveLocalPortalData(next);
        }}
        questions={questions}
        onUpdateQuestions={(next) => {
          setQuestions(next);
          saveLocalRegistrationQuestions(next);
        }}
        programs={courseSchedule?.programs || []}
        courseClassrooms={courseSchedule?.classrooms || []}
      />
    </div>
  );
}
