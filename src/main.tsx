import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import { useLocaleStore } from '@/shared/i18n/localeStore';
import './index.css';

const query = new URLSearchParams(location.search);
const research = query.get('page') === 'backtest' && query.get('view') === 'research';
const Research = lazy(() => import('@/features/backtest-lab').then((m) => ({ default: m.StrategyResearch })));

function syncDocumentLanguage({ locale }: ReturnType<typeof useLocaleStore.getState>) {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  document.title = research ? 'Toowhale · 策略研究' : locale === 'zh'
    ? 'Toowhale · 智能合约交易演示台'
    : 'Toowhale · Paper Trading';
}

syncDocumentLanguage(useLocaleStore.getState());
useLocaleStore.subscribe(syncDocumentLanguage);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {research ? <Suspense fallback={null}><Research /></Suspense> : <App />}
  </StrictMode>
);
