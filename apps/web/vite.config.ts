import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Fase 4.7 (#57) — code-splitting do bundle.
    //
    // 1) As telas e os editores pesados saem do caminho crítico via `React.lazy`
    //    (ver `apps/web/src/App.tsx` e `components/TextAnalysisEditor.tsx`), então
    //    o carregamento deles é decidido em código, não aqui.
    // 2) Os `groups` abaixo isolam as famílias de vendor que mais pesam, para que
    //    elas sejam um chunk cacheável à parte (mudar o código do app não invalida
    //    o cache do vendor, e vice-versa). O tiptap só é baixado junto do chunk do
    //    editor rico; não entra no payload inicial.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'tiptap', test: /node_modules[\\/]@tiptap[\\/]/, priority: 20 },
            { name: 'lucide-react', test: /node_modules[\\/]lucide-react[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
