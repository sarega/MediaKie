import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {restoreDesktopLanguage} from './i18n';
import './index.css';

if (localStorage.getItem('kie_theme') === 'light') {
  document.documentElement.dataset.theme = 'light';
}

async function start() {
  await restoreDesktopLanguage();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
