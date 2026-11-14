import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

function copyStaticAssetsPlugin() {
  return {
    name: 'copy-static-assets',
    writeBundle(options) {
      const outDir = options.dir || 'dist';
      const files = ['script.js', 'android-chrome-512x512.png', 'site.webmanifest'];
      for (const file of files) {
        const src = path.resolve(process.cwd(), file);
        const dest = path.resolve(outDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }
    },
  };
}

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  plugins: [copyStaticAssetsPlugin()],
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(process.cwd(), 'index.html'),
        openAnimation: path.resolve(process.cwd(), 'open-animation.html'),
        redirect: path.resolve(process.cwd(), 'redirect.html'),
      },
    },
  },
});
