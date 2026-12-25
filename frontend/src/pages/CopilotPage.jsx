import { useLocation, useSearchParams } from 'react-router-dom';
import { CopilotPanel } from '../components/copilot/CopilotPanel.jsx';

export function CopilotPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const rawAppId = searchParams.get('applicationId');
  const rawDocId = searchParams.get('documentId');
  const parsedId = rawAppId && /^\d+$/.test(rawAppId) ? Number(rawAppId) : null;
  const parsedDocId = rawDocId && /^\d+$/.test(rawDocId) ? Number(rawDocId) : null;
  const navState = location.state || {};

  return (
    <CopilotPanel
      initialApplicationId={parsedId}
      initialDocumentId={parsedDocId}
      initialJobDescription={typeof navState.jobDescription === 'string' ? navState.jobDescription : ''}
      initialPrompt={typeof navState.initialPrompt === 'string' ? navState.initialPrompt : ''}
    />
  );
}
