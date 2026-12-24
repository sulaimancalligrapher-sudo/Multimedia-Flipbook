import { useEffect, useState } from 'react';
import { DEFAULT_WEBHOOK_URL } from '../portal/bridge/portalApi';
import type {
  PortalContentItem,
  PortalPublicData,
  RegistrationQuestion,
} from '../portal/bridge/types';
import type { SupportedLang } from '../portal/bridge/translations';
import {
  fetchPortalDataFromSheets,
  fetchRegistrationQuestionsFromSheets,
  getLocalPortalData,
  getLocalRegistrationQuestions,
  saveLocalPortalData,
} from '../portal/utils/portalSheets';
import { PublicPortalView } from '../portal/components/PublicPortalView';
import { PortalRegistrationModal } from '../portal/components/PortalRegistrationModal';
import { ProgramRequestModal } from '../portal/components/ProgramRequestModal';

interface PortalPublicPageProps {
  onOpenStudentLogin: () => void;
  highlightedProgramSlug?: string;
}

export default function PortalPublicPage({
  onOpenStudentLogin,
  highlightedProgramSlug,
}: PortalPublicPageProps) {
  const [lang, setLang] = useState<SupportedLang>('ar');
  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());
  const [questions, setQuestions] = useState<RegistrationQuestion[]>(() =>
    getLocalRegistrationQuestions()
  );
  const [regOpen, setRegOpen] = useState(false);
  const [regProgramTitle, setRegProgramTitle] = useState<string | undefined>(undefined);
  const [programRequestItem, setProgramRequestItem] = useState<PortalContentItem | null>(null);

  useEffect(() => {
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
        if (!cancelled && Array.isArray(res.questions) && res.questions.length > 0) {
          setQuestions(res.questions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PublicPortalView
        portalData={portalData}
        webhookUrl={DEFAULT_WEBHOOK_URL}
        onUpdatePortalData={(next) => {
          setPortalData(next);
          saveLocalPortalData(next);
        }}
        currentLang={lang}
        onSelectLang={setLang}
        onOpenUnifiedAccess={onOpenStudentLogin}
        onOpenStudentLogin={onOpenStudentLogin}
        onOpenRegistration={(title) => {
          setRegProgramTitle(title);
          setRegOpen(true);
        }}
        onOpenProgramRequest={(item) => setProgramRequestItem(item)}
        highlightedProgramSlug={highlightedProgramSlug}
      />

      {regOpen && (
        <PortalRegistrationModal
          isOpen={regOpen}
          onClose={() => setRegOpen(false)}
          webhookUrl={DEFAULT_WEBHOOK_URL}
          questions={questions}
          portalSettings={portalData.settings}
          preselectedProgramLabel={regProgramTitle}
          currentLang={lang}
          onSelectLang={setLang}
          onInstantEnterStudentPage={() => {
            setRegOpen(false);
            onOpenStudentLogin();
          }}
          onOpenExistingLogin={() => {
            setRegOpen(false);
            onOpenStudentLogin();
          }}
        />
      )}

      {programRequestItem && (
        <ProgramRequestModal
          isOpen={Boolean(programRequestItem)}
          onClose={() => setProgramRequestItem(null)}
          programItem={programRequestItem}
          webhookUrl={DEFAULT_WEBHOOK_URL}
          currentLang={lang}
          onSwitchToRegister={(_prefill, title) => {
            setRegProgramTitle(title || programRequestItem.title);
            setProgramRequestItem(null);
            setRegOpen(true);
          }}
        />
      )}
    </>
  );
}
