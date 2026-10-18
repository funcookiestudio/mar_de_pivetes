import './core/debugProfiler';
import { Profiler } from 'react';
import {createRoot} from 'react-dom/client';
import { onReactRender } from './debug/offLoop';
import App from './App.tsx';
import './index.css';

// Profiler: tempo de commit do React no painel de desempenho (só mede em build de desenvolvimento/perfilamento; em
// produção é um repasse sem custo)
createRoot(document.getElementById('root')!).render(
  <Profiler id="App" onRender={onReactRender}>
    <App />
  </Profiler>,
);
