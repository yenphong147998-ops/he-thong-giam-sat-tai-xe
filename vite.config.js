import {defineConfig} from 'vite';
import {readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';

const {version} = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Sau khi build: ghi VERSION và danh sách tệp cần lưu trước (precache) vào dist/sw.js,
// để ứng dụng vẫn chạy được khi không có mạng dù tên tệp đã được băm.
function precacheServiceWorker() {
  let outDir;
  const SKIP = new Set(['sw.js', '_headers']);
  const walk = d => readdirSync(d).flatMap(n => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  return {
    name: 'precache-service-worker',
    apply: 'build',
    configResolved(c) { outDir = join(c.root, c.build.outDir); },
    closeBundle() {
      const files = walk(outDir)
        .map(p => relative(outDir, p).split('\\').join('/'))
        .filter(f => !SKIP.has(f) && !f.startsWith('screenshots/'))
        .map(f => './' + f);
      const list = ['./', ...files];
      const swPath = join(outDir, 'sw.js');
      let sw = readFileSync(swPath, 'utf8');
      sw = sw
        .replace(/const VERSION=.*?\/\*VERSION\*\//, `const VERSION=${JSON.stringify(version)};`)
        .replace(/const FILES=.*?\/\*FILES\*\//, `const FILES=${JSON.stringify(list)};`);
      writeFileSync(swPath, sw);
      console.log(`sw.js: v${version}, ${list.length} tệp lưu trước`);
    }
  };
}

export default defineConfig({
  base: './',               // chạy được ở mọi đường dẫn (Netlify, thư mục con...)
  plugins: [precacheServiceWorker()],
  build: {
    rollupOptions: {
      input: {main: resolve(import.meta.dirname, 'index.html'), settings: resolve(import.meta.dirname, 'settings.html')}
    },
    cssTarget: 'esnext',    // giữ nguyên light-dark() và color-mix()
    chunkSizeWarningLimit: 600
  }
});
