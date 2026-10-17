import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {buildDefines} from './buildInfo.config';

// SINGLE_FILE=1 junta tudo em um único arquivo JS (útil para embutir o jogo numa página só, como a prévia).
const singleFile = process.env.SINGLE_FILE === '1';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    // Número da build (contagem de commits) embutido no jogo; veja src/core/buildInfo.ts
    define: { ...buildDefines(), __NET__: JSON.stringify(!singleFile) },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      // O `three` sozinho tem ~740 kB minificados e o jogo inteiro depende dele: o limite fica logo acima disso para que
      // o aviso continue valendo para o código do jogo (os tetos por arquivo estão em scripts/checkBundleSize.mjs).
      chunkSizeWarningLimit: 800,
      rolldownOptions: {
        output: singleFile
          ? { codeSplitting: false }
          : {
              // Bibliotecas em arquivos próprios: elas quase nunca mudam, então o navegador as mantém em cache entre
              // as atualizações do jogo e só rebaixa o código do jogo.
              codeSplitting: {
                groups: [
                  { name: 'vendor-three', test: /node_modules[\\/]three[\\/]/, priority: 20 },
                  { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 10 },
                ],
              },
            },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
