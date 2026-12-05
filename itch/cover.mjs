import { chromium } from '../../germoglio/node_modules/playwright/index.mjs';
const EXE = `${process.env.HOME}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`;
const b = await chromium.launch({ executablePath: EXE });
const p = await b.newPage({ viewport: { width: 630, height: 500 } });
await p.goto('file://' + new URL('./cover.html', import.meta.url).pathname);
await p.waitForTimeout(1500);
await p.screenshot({ path: new URL('./cover.png', import.meta.url).pathname });
await b.close();
