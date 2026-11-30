// usage (from apps/web): bun capture-setup.mjs <outdir>
// Signs in as the seeded ChurchAdmin and captures every setup screen as setup--<tela>--<v>.jpg.
import { chromium } from '@playwright/test';

const OUT = process.argv[2];
const BASE =
  'http://church-prototype-kids-setup--87a99d4e.tiago-pc.dev.home.arpa:28719';
const HIDE = `[aria-label="Controles do protótipo"],.tsqd-parent-container,.tsqd-open-btn-container,#tsr-devtools,button[aria-label*="TanStack"],[class*="TanStackRouterDevtools"],footer:has(button[aria-label*="Router"]){display:none!important}`;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1280, height: 820 } });
const login = await ctx.newPage();
await login.goto(`${BASE}/login`);
await login.getByLabel(/e-?mail/i).fill('helena.duarte@igreja-semente.test');
await login.getByLabel(/senha/i).first().fill('dev-password-123');
await login.getByRole('button', { name: /entrar/i }).click();
await login.waitForURL(/\/app/, { timeout: 30000 });
await login.waitForTimeout(1500);
if (login.url().includes('select-church')) {
  await login
    .getByText('Igreja Semente', { exact: true })
    .locator('visible=true')
    .first()
    .click();
  await login.waitForTimeout(2500);
}
await login.goto(`${BASE}/app/ministries`);
await login.waitForTimeout(2000);
// The Telas map knows the Kids Ministry id; read it from its link.
await login.goto(`${BASE}/app/kids`);
await login.waitForTimeout(1500);
await login.getByRole('button', { name: 'Telas' }).click();
await login
  .locator('a[href$="/operational"]')
  .first()
  .waitFor({ timeout: 15000 });
const kidsMin = (
  await login.locator('a[href$="/operational"]').first().getAttribute('href')
).split('/')[3];
console.log('kids ministry', kidsMin);
await login.close();

const min = (tab) => `/app/ministries/${kidsMin}/${tab}`;
const running = (p) =>
  p.getByRole('switch', { name: /Culto em andamento/ }).click({ force: true });
const fresh = (p) =>
  p.getByRole('button', { name: 'Igreja nova' }).click({ force: true });
const JOBS = [
  ['ms-on', 'x', min('settings'), null, 'checkin'],
  [
    'ms-off-confirm',
    'x',
    min('settings'),
    (p) => p.getByRole('switch', { name: 'Check-in de crianças' }).click(),
    'viewport',
  ],
  [
    'ms-off-blocked',
    'x',
    min('settings'),
    async (p) => {
      await running(p);
      await p.getByRole('switch', { name: 'Check-in de crianças' }).click();
    },
    'viewport',
  ],
  ['church-signup', 'x', '/app/church-settings', null, 'signup'],
  ['estrutura', 'x', min('operational')],
  [
    'sala-dialog',
    'x',
    min('operational'),
    (p) => p.getByRole('button', { name: 'Sala', exact: true }).last().click(),
    'viewport',
  ],
  [
    'sala-blocked',
    'x',
    min('operational'),
    async (p) => {
      await running(p);
      await p.getByRole('button', { name: 'Sala', exact: true }).last().click();
    },
    'viewport',
  ],
  ['salas', 'x', '/app/kids?v=A&tela=salas'],
  ['pontos', 'x', '/app/kids?v=A&tela=pontos'],
  [
    'ponto',
    'A',
    '/app/kids?v=A&f=dialogo&tela=pontos',
    (p) => p.getByRole('button', { name: 'Editar' }).first().click(),
    'viewport',
  ],
  ['ponto', 'B', '/app/kids?v=A&f=pagina&tela=ponto&id=p-03'],
  [
    'ponto-blocked',
    'x',
    '/app/kids?v=A&f=dialogo&tela=pontos',
    async (p) => {
      await running(p);
      await p.getByRole('button', { name: 'Editar' }).first().click();
    },
    'viewport',
  ],
  ['cartaz', 'x', '/app/kids?v=A&tela=cartaz&id=p-03'],
  [
    'impressora',
    'x',
    '/prototype/kids-impressora?ponto=p-03',
    async (p) => {
      for (const _ of [1, 2, 3])
        await p.getByRole('button', { name: 'Simular um check-in' }).click();
    },
  ],
  ['area', 'A', '/app/kids?v=A&tela=inicio'],
  ['area', 'B', '/app/kids?v=B&tela=inicio'],
  ['area', 'C', '/app/kids?v=C&tela=inicio'],
  ['area-nova', 'A', '/app/kids?v=A&tela=inicio', fresh],
  ['area-nova', 'B', '/app/kids?v=B&tela=inicio', fresh],
  ['area-nova', 'C', '/app/kids?v=C&tela=inicio', fresh],
  ['config', 'x', '/app/kids?v=A&tela=config'],
  ['criancas', 'x', '/app/kids?v=A&tela=criancas'],
  ['crianca', 'x', '/app/kids?v=A&tela=crianca&id=c3'],
  ['visitantes', 'x', '/app/kids?v=A&tela=visitantes'],
];

const errs = [];
for (const [tela, v, url, act, mode] of JOBS) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(`${tela}/${v}: ${e.message}`));
  await p.goto(BASE + url);
  await p.waitForTimeout(2000);
  if (act) {
    await act(p);
    await p.waitForTimeout(900);
  }
  await p.addStyleTag({ content: HIDE });
  await p.waitForTimeout(150);
  const path = `${OUT}/setup--${tela}--${v}.jpg`;
  if (mode === 'signup') {
    await p
      .locator('section', { hasText: 'Cadastro e telão' })
      .last()
      .screenshot({ path, type: 'jpeg', quality: 80 });
  } else if (mode === 'checkin') {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path, type: 'jpeg', quality: 80, fullPage: true });
  } else {
    await p.screenshot({
      path,
      type: 'jpeg',
      quality: 80,
      fullPage: mode !== 'viewport',
    });
  }
  await p.close();
}
await b.close();
console.log(errs.join('\n') || 'ok');
