import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const read = (file: string) => readFileSync(new URL(file, import.meta.url));
const pwaFiles = [
  'manifest.webmanifest',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'icon-512-maskable.png',
  'screenshot-narrow.webp',
  'screenshot-wide.webp',
];

export function pagesPwa(): Plugin {
  return {
    name: 'pages-pwa',
    enforce: 'post',
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: './manifest.webmanifest' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: './icon-180.png' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'theme-color', content: '#1e2128' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Printworks' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }, injectTo: 'head' },
        { tag: 'style', children: read('update.css').toString(), injectTo: 'head' },
      ];
    },
    generateBundle: {
      // Include dynamic chunks and every font subset so they can be opened for the first time offline.
      order: 'post',
      handler(_options, bundle) {
        const files = Object.keys(bundle).filter(file => file !== '.vite/manifest.json').sort();
        const worker = read('sw.js');
        const hash = createHash('sha256').update(worker);
        for (const file of files) {
          const output = bundle[file];
          hash.update(file).update(output.type === 'asset' ? output.source : output.code);
        }
        for (const file of pwaFiles) {
          const source = read(file);
          hash.update(file).update(source);
          this.emitFile({ type: 'asset', fileName: file, source });
        }
        const source = `const revision = '${hash.digest('hex')}';\nconst files = ${JSON.stringify([...files, ...pwaFiles])};\n${worker}`;
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}
