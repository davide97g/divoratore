// Screenshot per itch: gioca il bot in Chrome headless e scatta quando il verme è fuori con la bocca aperta.
// node itch/shots.mjs (serve dist su :5417). Playwright di germoglio + Chromium in cache.
import { chromium } from '../../germoglio/node_modules/playwright/index.mjs';
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const OUT = new URL('./out/screens/', import.meta.url).pathname;
const shots = [
  ['01-giorno', 't=0.42&camd=0.8', 18],
  ['02-tramonto', 't=0.735&camd=0.8', 18],
  ['03-tempesta', 't=0.5&storm&camd=0.7', 20],
  ['04-notte', 't=0.9&camd=0.8', 18],
  ['05-oro', 't=0.45&golden&camd=0.9', 26],
  ['cover-bg', 't=0.72&camd=0.6&nohud', 18],
];
const only = process.argv[2];
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
for (const [name, qs, sec] of shots) {
  if (only && !name.startsWith(only)) continue;
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`http://localhost:5417/?bot&shot&seconds=${sec}&${qs}`);
  if (qs.includes('nohud')) await page.addStyleTag({ content: '.hud,#radar,.help,#pops,#banner,#tut{display:none!important}' });
  let ok = false;
  for (let i = 0; i < 400 && !ok; i++) {
    const st = await page.evaluate(() => window.dv?.state);
    ok = st && st.worm.air && st.worm.mouth > 0.7 && st.worm.above > 6;
    if (!ok) await page.waitForTimeout(50);
  }
  await page.screenshot({ path: OUT + name + '.png' });
  console.log(name, ok ? 'ok' : 'nessun balzo');
  await page.close();
}
await browser.close();
