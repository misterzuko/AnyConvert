import { render } from 'preact';
import { initVercelAnalytics } from './analytics/vercel';
import './pwa/installPromptStore';
import './index.css';
import { App } from './App';

initVercelAnalytics();

render(<App />, document.getElementById('app')!);
