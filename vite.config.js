import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file, so it can be opened by double-clicking it.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: { outDir: 'docs' }, // GitHub Pages serves this folder
  test: { environment: 'jsdom' },
});
