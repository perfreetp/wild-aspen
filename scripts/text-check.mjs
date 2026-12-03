/** 诊断 Pixi Text 是否渲染：打印 textLayer 状态 + 2x 舞台元素截图 */
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
mkdirSync(join(__dir, 'shots'), { recursive: true });
const browser = await puppeteer.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
});
try {
  const page = await browser.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto('http://127.0.0.1:5188/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('pixi-stage canvas');
  await new Promise((r) => setTimeout(r, 2500));

  const info = await page.evaluate(() => {
    const st = document.querySelector('pixi-stage');
    const out = {
      hasApp: !!st.app,
      scale: st.scale, tx: st.tx, ty: st.ty,
      worldChildren: st.world?.children?.length,
      textChildren: st.textLayer?.children?.length,
      vectorChildren: st.vector?.children?.length,
      errs: [],
    };
    const t = st.textLayer?.children?.[0];
    if (t) {
      out.firstText = {
        text: t.text,
        fontSize: t.style?.fontSize,
        anchorX: t.anchor?.x, anchorY: t.anchor?.y,
        posX: t.x, posY: t.y,
        visible: t.visible,
        worldAlpha: t.worldAlpha,
        bounds: (() => { try { const b = t.getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height }; } catch (e) { return String(e); } })(),
        textureValid: !!t.texture,
        textureW: t.texture?.width, textureH: t.texture?.height,
      };
    }
    // 统计所有文本的字号与文本
    out.allTexts = (st.textLayer?.children ?? []).slice(0, 12).map((c) => ({
      text: String(c.text).slice(0, 24), fs: c.style?.fontSize, x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100,
      tw: c.texture?.width, th: c.texture?.height,
    }));
    return out;
  });
  console.log(JSON.stringify(info, null, 1));
  console.log('PAGE ERRORS:', errs);

  // 切到剖面东壁状态后拍舞台特写
  await page.evaluate(() => {
    window.__domeStudio.store.patchParams({ springHeight: 2.5 });
    window.__domeStudio.store.actionCutEast();
  });
  await new Promise((r) => setTimeout(r, 1500));
  const stage = await page.$('.stage-wrap');
  await stage.screenshot({ path: join(__dir, 'shots', 'diag-section-2x.png') });
  await page.screenshot({ path: join(__dir, 'shots', 'diag-full-2x.png') });
  console.log('shots saved');
} finally {
  await browser.close();
}
