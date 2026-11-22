import { test, expect, Page } from '@playwright/test';
import { waitForAppReady, dismissInfoDialog } from './helpers/app';

const OFFLINE_CSS_SHIM = `
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; }
  svg { width: 16px; height: 16px; }
  .hidden { display: none !important; }
  .flex { display: flex; }
  .flex-col { flex-direction: column; }
  .flex-1 { flex: 1 1 0%; }
  .flex-shrink-0 { flex-shrink: 0; }
  .items-center { align-items: center; }
  .justify-center { justify-content: center; }
  .justify-between { justify-content: space-between; }
  .overflow-hidden { overflow: hidden; }
  .overflow-auto { overflow: auto; }
  .relative { position: relative; }
  .absolute { position: absolute; }
  .fixed { position: fixed; }
  .inset-0 { inset: 0; }
  .inset-y-0 { top: 0; bottom: 0; }
  .right-0 { right: 0; }
  .left-0 { left: 0; }
  .top-0 { top: 0; }
  .bottom-0 { bottom: 0; }
  .h-screen { height: 100vh; }
  .w-full { width: 100%; }
  .w-72 { width: 18rem; }
  .z-40 { z-index: 40; }
  .z-50 { z-index: 50; }
  .grid { display: grid; }
  .grid-cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  @media (min-width: 768px) {
    .md\\:relative { position: relative; }
    .md\\:translate-x-0 { transform: translateX(0); }
    .md\\:hidden { display: none; }
  }
`;

async function setupOfflineIfNeeded(page: Page) {
  if (!process.env.OFFLINE_TEST) return;
  await page.route('https://cdn.tailwindcss.com**', route => {
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(OFFLINE_CSS_SHIM)}; document.head.appendChild(s); })();`,
    });
  });
  await page.route('https://**/*', route => {
    if (route.request().url().startsWith('https://cdn.tailwindcss.com')) {
      return route.fallback();
    }
    return route.abort();
  });
}

async function dismissOverlays(page: Page) {
  const compatBtn = page.locator('#dismiss-warning-btn');
  if (await compatBtn.isVisible({ timeout: 500 }).catch(() => false)) {
    await compatBtn.click();
  }
  await dismissInfoDialog(page);
}

test.describe('Phomymo Improvements', () => {
  test.beforeEach(async ({ page }) => {
    await setupOfflineIfNeeded(page);
    await page.goto('/', { waitUntil: process.env.OFFLINE_TEST ? 'domcontentloaded' : 'networkidle' });
    await waitForAppReady(page);
    await dismissOverlays(page);
  });

  test('P12 protocol sends 1F 11 02 density command mapped from 1-8 to 1-4', async ({ page }) => {
    const results = await page.evaluate(async () => {
      const printer = await import('./printer.js?v=129');
      await printer.loadPrinterDefinitions();

      const outputs: Record<number, number[][]> = {};
      for (const density of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const sent: number[][] = [];
        const mockTransport = {
          send: async (bytes: Uint8Array) => { sent.push(Array.from(bytes)); },
          delay: async () => {},
          waitForResponse: async () => {},
        };
        const raster = {
          data: new Uint8Array(12 * 8),
          widthBytes: 12,
          heightLines: 8,
        };
        await printer.print(mockTransport, raster, {
          isBLE: true,
          deviceName: 'P12 PRO',
          printerModel: 'p12',
          density,
        });
        outputs[density] = sent;
      }
      return outputs;
    });

    const expectedLevel: Record<number, number> = {
      1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4,
    };
    for (const [densityStr, level] of Object.entries(expectedLevel)) {
      const sent = results[Number(densityStr)];
      // 6 init packets (indices 0..5), then density packet at index 6, then ESC @ header at index 7
      expect(sent[6]).toEqual([0x1f, 0x11, 0x02, level]);
      expect(sent[7][0]).toBe(0x1b);
      expect(sent[7][1]).toBe(0x40);
    }
  });

  test('text auto-fit is on by default, new text matches label height, and new items align to rightmost edge', async ({ page }) => {
    // Switch to custom 50x12mm (400x96px)
    await page.selectOption('#label-size', 'custom');
    await page.fill('#custom-width', '50');
    await page.fill('#custom-height', '12');
    await page.locator('#custom-height').dispatchEvent('change');
    await page.waitForTimeout(100);

    // Add first text element
    await page.click('#add-text');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);

    await expect(page.locator('#prop-auto-scale')).toBeChecked();
    expect(await page.locator('#prop-x').inputValue()).toBe('0');
    expect(await page.locator('#prop-y').inputValue()).toBe('0');
    expect(await page.locator('#prop-width').inputValue()).toBe('150');
    expect(await page.locator('#prop-height').inputValue()).toBe('96');

    // Add second text element -> left edge aligned to right edge of first (x = 150)
    await page.click('#add-text');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);

    expect(await page.locator('#prop-x').inputValue()).toBe('150');
    expect(await page.locator('#prop-y').inputValue()).toBe('0');
    expect(await page.locator('#prop-height').inputValue()).toBe('96');

    // Add shape element -> left edge aligned to right edge of second (x = 300)
    await page.click('#add-shape-btn');
    await page.click('button[data-shape="rectangle"]');
    await page.waitForTimeout(100);

    expect(await page.locator('#prop-x').inputValue()).toBe('300');
  });

  test('auto-fit text fills full box height and vertical centering is pixel-symmetric', async ({ page }) => {
    const metrics = await page.evaluate(async () => {
      const { CanvasRenderer } = await import('./canvas.js?v=116');
      const canvas = document.createElement('canvas');
      const renderer = new CanvasRenderer(canvas);
      renderer.setDimensions(60, 12, 1, false); // 480 x 96 px

      const measureInkBounds = (el: any) => {
        const { pixels, width, height } = renderer._renderToPixels([el]);
        let minY = height;
        let maxY = -1;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            if (pixels[idx] < 200) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        return { minY, maxY, inkHeight: maxY - minY + 1, boxHeight: height };
      };

      // Height-constrained auto-fit (wide enough to fill vertical box height)
      const autoFitCaps = measureInkBounds({
        id: 't1', type: 'text', x: 0, y: 0, width: 480, height: 96, rotation: 0,
        text: 'HI', fontSize: 24, color: 'black', align: 'center', verticalAlign: 'middle',
        fontFamily: 'sans-serif', fontWeight: 'bold', fontStyle: 'normal',
        textDecoration: 'none', background: 'transparent', noWrap: true, clipOverflow: false, autoScale: true,
      });

      const autoFitDescender = measureInkBounds({
        id: 't2', type: 'text', x: 0, y: 0, width: 480, height: 96, rotation: 0,
        text: 'Hi g', fontSize: 24, color: 'black', align: 'center', verticalAlign: 'middle',
        fontFamily: 'sans-serif', fontWeight: 'normal', fontStyle: 'normal',
        textDecoration: 'none', background: 'transparent', noWrap: true, clipOverflow: false, autoScale: true,
      });

      // Width-constrained auto-fit (still vertically centered!)
      const autoFitWidthLimited = measureInkBounds({
        id: 't3', type: 'text', x: 0, y: 0, width: 320, height: 96, rotation: 0,
        text: 'HELLO', fontSize: 24, color: 'black', align: 'center', verticalAlign: 'middle',
        fontFamily: 'sans-serif', fontWeight: 'bold', fontStyle: 'normal',
        textDecoration: 'none', background: 'transparent', noWrap: true, clipOverflow: false, autoScale: true,
      });

      const fixedLarge = measureInkBounds({
        id: 't4', type: 'text', x: 0, y: 0, width: 480, height: 96, rotation: 0,
        text: 'HELLO', fontSize: 64, color: 'black', align: 'center', verticalAlign: 'middle',
        fontFamily: 'sans-serif', fontWeight: 'bold', fontStyle: 'normal',
        textDecoration: 'none', background: 'transparent', noWrap: true, clipOverflow: false, autoScale: false,
      });

      return { autoFitCaps, autoFitDescender, autoFitWidthLimited, fixedLarge };
    });

    // Height-constrained auto-fit fills >= 92% of the 96px box height without wasted top/bottom margin
    expect(metrics.autoFitCaps.inkHeight).toBeGreaterThanOrEqual(88);
    expect(metrics.autoFitDescender.inkHeight).toBeGreaterThanOrEqual(88);

    // Vertical centering is symmetric within 2px for all cases (auto-fit + fixed large font)
    for (const m of [metrics.autoFitCaps, metrics.autoFitDescender, metrics.autoFitWidthLimited, metrics.fixedLarge]) {
      const topMargin = m.minY;
      const bottomMargin = m.boxHeight - 1 - m.maxY;
      expect(Math.abs(topMargin - bottomMargin)).toBeLessThanOrEqual(2);
    }
  });

  test('resizing snaps to label edges and adjacent elements', async ({ page }) => {
    // Use 40x30mm (320x240px) label
    await page.click('#add-shape-btn');
    await page.click('button[data-shape="rectangle"]');
    await page.waitForTimeout(100);

    // Move rectangle to x=20, y=20, w=80, h=60
    await page.fill('#prop-x', '20');
    await page.locator('#prop-x').dispatchEvent('change');
    await page.fill('#prop-y', '20');
    await page.locator('#prop-y').dispatchEvent('change');
    await page.fill('#prop-width', '80');
    await page.locator('#prop-width').dispatchEvent('change');
    await page.fill('#prop-height', '60');
    await page.locator('#prop-height').dispatchEvent('change');

    // Add second rectangle -> starts at x=100, move to x=200
    await page.click('#add-shape-btn');
    await page.click('button[data-shape="rectangle"]');
    await page.waitForTimeout(100);
    await page.fill('#prop-x', '200');
    await page.locator('#prop-x').dispatchEvent('change');

    // Select first rectangle again by clicking inside it (x=60, y=50 in label coords)
    const canvasBox = await page.locator('#preview-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    // OVERFLOW_PADDING = 120 at zoom=1
    const ox = canvasBox!.x + 120;
    const oy = canvasBox!.y + 120;

    await page.mouse.click(ox + 60, oy + 50);
    await page.waitForTimeout(100);
    expect(await page.locator('#prop-x').inputValue()).toBe('20');

    // Drag E handle (at x=100, y=50) to x=198 (within 5px of second rectangle's left edge at 200)
    await page.mouse.move(ox + 100, oy + 50);
    await page.mouse.down();
    await page.mouse.move(ox + 198, oy + 50, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(100);

    // Width should snap to 200 - 20 = 180
    expect(await page.locator('#prop-width').inputValue()).toBe('180');

    // Drag N handle (at x=110, y=20) to y=2 (within 5px of label top edge at 0)
    await page.mouse.move(ox + 110, oy + 20);
    await page.mouse.down();
    await page.mouse.move(ox + 110, oy + 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(100);

    expect(await page.locator('#prop-y').inputValue()).toBe('0');
    expect(await page.locator('#prop-height').inputValue()).toBe('80');
  });

  test('desktop panning and wheel zoom toward cursor', async ({ page }) => {
    const viewportBox = await page.locator('#canvas-viewport').boundingBox();
    expect(viewportBox).not.toBeNull();

    // Drag on empty area (top-left of viewport, outside elements) to pan
    const startX = viewportBox!.x + 30;
    const startY = viewportBox!.y + 30;
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 80, startY + 50, { steps: 5 });
    await page.mouse.up();

    const transformAfterPan = await page.locator('#canvas-container').evaluate(el => el.style.transform);
    expect(transformAfterPan).toContain('translate(80px, 50px)');

    // Wheel zoom at an off-center point (right side of viewport)
    const canvasBefore = await page.locator('#preview-canvas').boundingBox();
    const zoomTargetX = canvasBefore!.x + canvasBefore!.width * 0.8;
    const zoomTargetY = canvasBefore!.y + canvasBefore!.height * 0.5;
    await page.mouse.move(zoomTargetX, zoomTargetY);
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(100);

    const zoomText = await page.locator('#zoom-level').textContent();
    expect(parseInt(zoomText || '100', 10)).toBeGreaterThan(100);

    // Pan offset should have shifted left to keep the right-side target point anchored
    const transformAfterZoom = await page.locator('#canvas-container').evaluate(el => el.style.transform);
    const match = transformAfterZoom.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1])).toBeLessThan(80);
  });

  test('Continuous auto-width mode resizes label to fit content and persists across reload', async ({ page }) => {
    // Select P12 in Print Settings so tape width is 12mm
    await page.click('#print-settings-btn');
    await page.selectOption('#printer-model', 'p12');
    await page.click('#print-settings-save');
    await page.waitForTimeout(100);

    // Select Continuous auto-width mode
    await page.selectOption('#label-size', 'continuous');
    await page.waitForTimeout(100);
    expect(await page.locator('#print-size').textContent()).toContain('x 12 mm (auto)');

    // Add first text element (x=0, w=150 -> ceil(150/8) = 19mm)
    await page.click('#add-text');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    expect(await page.locator('#print-size').textContent()).toBe('19 x 12 mm (auto)');

    // Add second text element (x=150, w=150 -> right=300 -> ceil(300/8) = 38mm)
    await page.click('#add-text');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);
    expect(await page.locator('#print-size').textContent()).toBe('38 x 12 mm (auto)');

    // Resize second text wider (w=250 -> right=400 -> 50mm)
    await page.fill('#prop-width', '250');
    await page.locator('#prop-width').dispatchEvent('change');
    await page.waitForTimeout(100);
    expect(await page.locator('#print-size').textContent()).toBe('50 x 12 mm (auto)');

    // Delete second text element -> shrinks back to 19mm
    await page.click('#delete-btn');
    await page.waitForTimeout(100);
    expect(await page.locator('#print-size').textContent()).toBe('19 x 12 mm (auto)');

    // Reload page -> Continuous mode and P12 printer model should be persisted
    await page.reload({ waitUntil: process.env.OFFLINE_TEST ? 'domcontentloaded' : 'networkidle' });
    await waitForAppReady(page);
    await dismissOverlays(page);

    expect(await page.locator('#label-size').inputValue()).toBe('continuous');
    expect(await page.locator('#print-size').textContent()).toContain('x 12 mm (auto)');
  });
});

test.describe('Mobile Touch Pan & Pinch-Zoom', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test('two-finger simultaneous pinch-zoom and pan works reliably anywhere in viewport', async ({ page }) => {
    await setupOfflineIfNeeded(page);
    await page.goto('/', { waitUntil: process.env.OFFLINE_TEST ? 'domcontentloaded' : 'networkidle' });
    await waitForAppReady(page);
    await dismissOverlays(page);

    // Add a text element so we can also verify 1->2 finger transition doesn't move it
    await page.click('#mobile-add-text');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(100);

    const before = await page.evaluate(() => {
      const vp = document.querySelector('#canvas-viewport')!;
      const rect = vp.getBoundingClientRect();
      return {
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        zoom: document.querySelector('#zoom-level')?.textContent,
      };
    });

    // Simulate realistic Android/iOS two-finger gesture (including pointerdown before touchstart):
    // finger 1 lands, then finger 2 lands, both spread outward (2x zoom) AND shift right (+40px pan)
    await page.evaluate(({ cx, cy }) => {
      const vp = document.querySelector('#canvas-viewport')!;
      const makeTouch = (id: number, x: number, y: number) =>
        new Touch({ identifier: id, target: vp, clientX: x, clientY: y, pageX: x, pageY: y });

      // Simulate Chrome Android firing pointerdown(touch) right before touchstart
      vp.dispatchEvent(new PointerEvent('pointerdown', {
        pointerId: 101, pointerType: 'touch', clientX: cx - 40, clientY: cy, bubbles: true, cancelable: true,
      }));

      const t1a = makeTouch(1, cx - 40, cy);
      vp.dispatchEvent(new TouchEvent('touchstart', {
        touches: [t1a], targetTouches: [t1a], changedTouches: [t1a], bubbles: true, cancelable: true,
      }));

      // Finger 2 lands
      const t2a = makeTouch(2, cx + 40, cy);
      vp.dispatchEvent(new TouchEvent('touchstart', {
        touches: [t1a, t2a], targetTouches: [t1a, t2a], changedTouches: [t2a], bubbles: true, cancelable: true,
      }));

      // Move in realistic small 2px steps (previously failed ~80% of the time)
      for (let step = 1; step <= 20; step++) {
        const halfSpread = 40 + step * 2; // 80px -> 160px (2x zoom)
        const panShift = step * 2;        // +40px pan
        const t1 = makeTouch(1, cx - halfSpread + panShift, cy);
        const t2 = makeTouch(2, cx + halfSpread + panShift, cy);
        vp.dispatchEvent(new TouchEvent('touchmove', {
          touches: [t1, t2], targetTouches: [t1, t2], changedTouches: [t1, t2], bubbles: true, cancelable: true,
        }));
      }

      // Lift finger 2, then finger 1
      const t1End = makeTouch(1, cx - 80 + 40, cy);
      const t2End = makeTouch(2, cx + 80 + 40, cy);
      vp.dispatchEvent(new TouchEvent('touchend', {
        touches: [t1End], targetTouches: [t1End], changedTouches: [t2End], bubbles: true, cancelable: true,
      }));
      vp.dispatchEvent(new TouchEvent('touchend', {
        touches: [], targetTouches: [], changedTouches: [t1End], bubbles: true, cancelable: true,
      }));
    }, { cx: before.cx, cy: before.cy });

    const after = await page.evaluate(() => ({
      zoom: parseInt(document.querySelector('#zoom-level')?.textContent || '100', 10),
      transform: (document.querySelector('#canvas-container') as HTMLElement).style.transform,
    }));

    // Zoom should have roughly doubled
    const initialZoom = parseInt(before.zoom || '100', 10);
    expect(after.zoom).toBeGreaterThanOrEqual(Math.round(initialZoom * 1.8));
    // Pan should have moved right (~+40px)
    const match = after.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    expect(match).not.toBeNull();
    expect(parseFloat(match![1])).toBeGreaterThan(20);

    // 1-finger pan on empty viewport space (well above the 2x zoomed label)
    await page.evaluate(() => {
      const vp = document.querySelector('#canvas-viewport')!;
      const canvasRect = document.querySelector('#preview-canvas')!.getBoundingClientRect();
      const makeTouch = (id: number, x: number, y: number) =>
        new Touch({ identifier: id, target: vp, clientX: x, clientY: y, pageX: x, pageY: y });
      // Pick a point in the overflow/empty area clearly above the label (top of canvas is 120*zoom above label)
      const x0 = Math.max(10, canvasRect.left + 10);
      const y0 = Math.max(10, canvasRect.top + 10);
      const t0 = makeTouch(3, x0, y0);
      vp.dispatchEvent(new TouchEvent('touchstart', {
        touches: [t0], targetTouches: [t0], changedTouches: [t0], bubbles: true, cancelable: true,
      }));
      const t1 = makeTouch(3, x0 + 50, y0 + 30);
      vp.dispatchEvent(new TouchEvent('touchmove', {
        touches: [t1], targetTouches: [t1], changedTouches: [t1], bubbles: true, cancelable: true,
      }));
      vp.dispatchEvent(new TouchEvent('touchend', {
        touches: [], targetTouches: [], changedTouches: [t1], bubbles: true, cancelable: true,
      }));
    });

    const afterOneFingerPan = await page.evaluate(() =>
      (document.querySelector('#canvas-container') as HTMLElement).style.transform
    );
    const match2 = afterOneFingerPan.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    expect(match2).not.toBeNull();
    expect(parseFloat(match2![1])).toBeGreaterThan(parseFloat(match![1]) + 30);
  });
});
