import { render } from 'preact';
import { initVercelAnalytics } from './analytics/vercel';
import './pwa/installPromptStore';
import './index.css';
import { App } from './App';

initVercelAnalytics();

const appRoot = document.getElementById('app')!;
if (appRoot.hasAttribute('data-seo-static')) {
  appRoot.replaceChildren();
  appRoot.removeAttribute('data-seo-static');
}

render(<App />, appRoot);
