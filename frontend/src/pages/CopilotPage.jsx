import { useSearchParams } from 'react-router-dom';
import { CopilotPanel } from '../components/copilot/CopilotPanel.jsx';

export function CopilotPage() {
  const [searchParams] = useSearchParams();
  const rawAppId = searchParams.get('applicationId');
  const parsedId = rawAppId && /^\d+$/.test(rawAppId) ? Number(rawAppId) : null;

  return <CopilotPanel initialApplicationId={parsedId} />;
}
