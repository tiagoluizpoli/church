// usage: bun capture.mjs <outdir> <jobs.json>  jobs: [[route, tela, v, wide]]

import { existsSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [out, jobsFile] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(jobsFile, 'utf8'));
const b = await chromium.launch();
const errs = [];
for (const [route, tela, v, wide] of jobs) {
  const file = `${out}/${route}--${tela}--${v}.jpg`;
  if (existsSync(file)) continue;
  const p = await b.newPage({
    viewport: wide ? { width: 1280, height: 820 } : { width: 430, height: 860 },
    deviceScaleFactor: 1,
  });
  p.on('pageerror', (e) => errs.push(`${tela}/${v}: ${e.message}`));
  await p.goto(
    `http://church-prototype-kids-setup--87a99d4e.tiago-pc.dev.home.arpa:28719/prototype/${route}?tela=${tela}&v=${v}`,
    { waitUntil: 'networkidle' },
  );
  // Let long screens grow instead of scrolling inside main; keep at least a phone's height.
  await p.addStyleTag({
    content: `.h-dvh{height:auto!important;min-height:860px} main{overflow:visible!important} nav[aria-label="Controles do protótipo"]{display:none!important} .h-dvh>div{min-height:${wide ? 820 : 860}px} [class*="TanStack"],.tsqd-parent-container,button[aria-label*="TanStack"],#tsr-devtools,.TanStackRouterDevtools{display:none!important}`,
  });
  await p.waitForTimeout(150);
  const el = p.locator('.h-dvh > div').first();
  await el.screenshot({ path: file, type: 'jpeg', quality: 78 });
  await p.close();
}
await b.close();
console.log(errs.join('\n') || 'ok');
