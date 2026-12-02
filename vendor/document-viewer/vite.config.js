import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Library build: bundle only DocumentViewer's own source; keep React / MUI / Emotion / react-markdown
// EXTERNAL so the consuming app provides a single copy (declared as peerDependencies). Emits ESM
// (.js) and CommonJS (.cjs) into dist/.
export default defineConfig({
  plugins: [react()],
  build: {
    lib: {
      entry: 'src/index.js',
      name: 'DocumentViewer',
      formats: ['es', 'cjs'],
      fileName: (format) => `document-viewer.${format === 'es' ? 'js' : 'cjs'}`,
    },
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        '@emotion/react',
        '@emotion/styled',
        'react-markdown',
        'react-force-graph-2d',
        /^@mui\/material(\/.*)?$/,
        /^@mui\/icons-material(\/.*)?$/,
      ],
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
