import { defineConfig } from 'vite';

// GitHub Pages 用（https://syofa1029.github.io/what-dot-is-this/ に置く）。
// base はビルド（npm run build）と確認用のサーバー（npm run preview）だけに付ける。
// 開発用のサーバー（npm run dev）は、今までどおり http://localhost:5173/ で開ける
export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? '/what-dot-is-this/' : '/',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
}));
