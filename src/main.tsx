import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AgentWindow} from './components/agent/AgentWindow';
import {agentWindowId} from './components/agent/agentBridge';
import {restoreDesktopLanguage} from './i18n';
import './index.css';

if (localStorage.getItem('kie_theme') === 'light') {
  document.documentElement.dataset.theme = 'light';
}

async function start() {
  const agent=agentWindowId();
  if(!agent)await restoreDesktopLanguage();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {agent?<AgentWindow id={agent}/>:<App />}
    </StrictMode>,
  );
}
void start();
