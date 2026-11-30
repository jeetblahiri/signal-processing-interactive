import { build } from 'esbuild';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
const result = await build({
  entryPoints: ['scripts/standalone.tsx'],
  outdir: 'dist',
  bundle: true,
  write: false,
  minify: true,
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'eof',
});
const js = result.outputFiles
  .find((f) => f.path.endsWith('.js'))
  .text.replaceAll('</script', '<\\/script');
const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text;
const notices = await Promise.all(
  ['react', 'react-dom', 'scheduler', 'lucide-react'].map(async (name) => {
    const license = await readFile(new URL('../node_modules/' + name + '/LICENSE', import.meta.url), 'utf8');
    return name + '\n' + license;
  }),
);
const icon = await readFile(new URL('../public/phaseform.svg', import.meta.url));
const iconURL = 'data:image/svg+xml;base64,' + icon.toString('base64');
await mkdir('dist', { recursive: true });
await writeFile(
  'dist/index.html',
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f7f7fb"><link rel="icon" href="' + iconURL + '"><title>Phaseform | Signal Studio</title><style>' +
    css +
    '</style></head><body><div id="app"></div><script>' +
    js +
    '</script><script type="text/plain" id="third-party-notices">' +
    notices.join('\n\n').replaceAll('</script', '<\\/script') +
    '</script></body></html>',
);
