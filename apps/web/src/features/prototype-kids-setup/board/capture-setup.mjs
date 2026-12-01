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
const editSwitch = (p) =>
  p.getByRole('switch', { name: 'Check-in de crianças' }).click();
const salaBtn = (p) =>
  p.getByRole('button', { name: 'Sala', exact: true }).last().click();
const editPoint = (p) =>
  p.getByRole('button', { name: 'Editar' }).first().click();
const JOBS = [
  ['ms-on', 'x', min('settings'), null, 'checkin'],
  ['ms-off-confirm', 'x', min('settings'), editSwitch, 'viewport'],
  [
    'ms-off-blocked',
    'x',
    min('settings'),
    async (p) => {
      await running(p);
      await editSwitch(p);
    },
    'viewport',
  ],
  ['church-signup', 'x', '/app/church-settings', null, 'section:Cadastro'],
  ['church-screen', 'x', '/app/church-settings', null, 'section:Telão'],
  ['estrutura', 'x', min('operational')],
  ['sala-dialog', 'x', min('operational'), salaBtn, 'viewport'],
  [
    'sala-blocked',
    'x',
    min('operational'),
    async (p) => {
      await running(p);
      await salaBtn(p);
    },
    'viewport',
  ],
  ['salas', 'x', '/app/kids?tela=salas'],
  ['pontos', 'x', '/app/kids?tela=pontos'],
  ['ponto', 'x', '/app/kids?tela=pontos', editPoint, 'viewport'],
  [
    'ponto-blocked',
    'x',
    '/app/kids?tela=pontos',
    async (p) => {
      await running(p);
      await editPoint(p);
    },
    'viewport',
  ],
  ['cartaz', 'x', '/app/kids?tela=cartaz&id=p-03'],
  [
    'impressora',
    'x',
    '/prototype/kids-impressora?ponto=p-03',
    async (p) => {
      for (const _ of [1, 2, 3])
        await p.getByRole('button', { name: 'Simular um check-in' }).click();
    },
  ],
  ['area', 'x', '/app/kids?tela=ao-vivo'],
  ['preparar', 'x', '/app/kids?tela=preparar'],
  ['area-nova', 'x', '/app/kids?tela=pontos', fresh],
  ['preparar-nova', 'x', '/app/kids?tela=preparar', fresh],
  ['config', 'x', '/app/kids?tela=config'],
  ['criancas', 'x', '/app/kids?tela=criancas'],
  [
    'criancas-filtro',
    'x',
    '/app/kids?tela=criancas',
    async (p) => {
      await p.getByRole('combobox', { name: 'Situação' }).click();
      await p
        .getByRole('option', { name: 'Com restrição de retirada' })
        .click();
    },
  ],
  ['crianca', 'x', '/app/kids?tela=crianca&id=c3'],
  ['visitantes', 'x', '/app/kids?tela=visitantes'],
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
  if (mode?.startsWith('section:')) {
    await p
      .locator('section')
      .filter({
        has: p.getByRole('heading', { name: mode.slice(8), exact: true }),
      })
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
