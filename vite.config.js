import { defineConfig } from 'vite';

// GitHub Pages 用。相対パスにしておくと、リポジトリ名に関係なく
// https://<user>.github.io/<repo>/ でそのまま動く。
// リポジトリ名で固定したい場合は base: '/kokuten/' のように書き換える。
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
});
