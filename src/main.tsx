import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AgentWindow} from './components/agent/AgentWindow';
import {agentWindowId} from './components/agent/agentBridge';
import {restoreDesktopLanguage} from './i18n';
import {Tooltips} from './ui/Tooltips';
import './index.css';

if (localStorage.getItem('kie_theme') === 'light') {
  document.documentElement.dataset.theme = 'light';
}

async function start() {
  const agent=agentWindowId();
  if(!agent)await restoreDesktopLanguage();
  else window.addEventListener('storage', event=>{
    if(event.key==='kie_theme') document.documentElement.dataset.theme=event.newValue==='light'?'light':'dark';
  });
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Tooltips/>
      {agent?<AgentWindow id={agent}/>:<App />}
    </StrictMode>,
  );
}
void start();
