import './core/debugProfiler';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initForceFullscreenOnTouch } from './core/fullscreen';

initForceFullscreenOnTouch();

createRoot(document.getElementById('root')!).render(<App />);
