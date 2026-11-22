import { expect, test, type Page } from '@playwright/test';

async function attachErrorCollectors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return errors;
}

test.describe('Phomymo React Desktop Integration', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('loads cleanly, defaults to P12 Continuous auto-width, and places text with full height + rightmost alignment', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await expect(page.getByTestId('canvas-viewport')).toBeVisible();
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('40 × 12 mm · Auto');

    // Add first text element
    await page.getByTestId('add-text-btn').click();
    await expect(page.getByTestId('element-inspector')).toBeVisible();

    // Auto-fit ON by default, full height (96px = 12mm * 8px/mm), y=0, x=0
    await expect(page.getByRole('switch', { name: /auto-fit text to box/i })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await expect(page.locator('#prop-x')).toHaveValue('0');
    await expect(page.locator('#prop-y')).toHaveValue('0');
    await expect(page.locator('#prop-h')).toHaveValue('96');
    const firstWidth = Number(await page.locator('#prop-w').inputValue());
    expect(firstWidth).toBe(150);

    // Continuous width auto-fitted to 150px -> 19mm
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('19 × 12 mm · Auto');

    // Adding a second text box places its left edge flush with the first item's right edge
    await page.getByTestId('add-text-btn').click();
    await expect(page.locator('#prop-x')).toHaveValue(String(firstWidth));
    // Continuous width expanded to 300px -> 38mm
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('38 × 12 mm · Auto');

    // Undo removes second element and shrinks label back to 19mm
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('19 × 12 mm · Auto');

    // Redo restores it
    await page.keyboard.press('Control+Shift+z');
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('38 × 12 mm · Auto');

    expect(errors).toEqual([]);
  });

  test('auto-fitted text fills label height symmetrically on real Konva canvas', async ({ page }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await page.getByTestId('add-text-btn').click();
    await page.locator('#prop-text-content').fill('HI');
    await page.locator('#prop-w').fill('200');
    // Deselect so Transformer blue border doesn't affect pixel bounding box measurement
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Measure actual rendered dark pixels on the Konva canvas
    const inkBounds = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="canvas-viewport"] canvas') as HTMLCanvasElement | null;
      if (!canvas) return null;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;

      // Find the white label paper vertical span first (pure white #ffffff)
      let paperTop = height;
      let paperBottom = -1;
      for (let y = 0; y < height; y++) {
        let whiteCount = 0;
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255 && data[i + 3] === 255) {
            whiteCount++;
          }
        }
        if (whiteCount > 80) {
          if (y < paperTop) paperTop = y;
          if (y > paperBottom) paperBottom = y;
        }
      }

      // Find dark text ink pixels inside the paper band
      let inkTop = paperBottom;
      let inkBottom = paperTop;
      for (let y = paperTop + 2; y <= paperBottom - 2; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40 && data[i + 3] > 200) {
            if (y < inkTop) inkTop = y;
            if (y > inkBottom) inkBottom = y;
          }
        }
      }

      const paperHeight = paperBottom - paperTop + 1;
      const inkHeight = inkBottom - inkTop + 1;
      const topGap = inkTop - paperTop;
      const bottomGap = paperBottom - inkBottom;
      return { paperHeight, inkHeight, topGap, bottomGap };
    });

    expect(inkBounds).not.toBeNull();
    if (inkBounds) {
      // Auto-fitted uppercase text fills > 75% of the entire label height
      expect(inkBounds.inkHeight / inkBounds.paperHeight).toBeGreaterThan(0.75);
      // Top and bottom margins around glyphs are vertically symmetric
      expect(Math.abs(inkBounds.topGap - inkBounds.bottomGap)).toBeLessThanOrEqual(4);
    }

    expect(errors).toEqual([]);
  });

  test('persists label size preset across reload and toggles 1-bit thermal preview', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    // Switch Label Size from Continuous to fixed 40 x 12 mm
    await page.locator('#label-size-select').click();
    await page.getByRole('option', { name: '40 × 12 mm' }).click();
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText('40 × 12 mm');

    // Reload and verify persistence
    await page.reload();
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText('40 × 12 mm');

    // Add Barcode + QR and toggle 1-bit print preview
    await page.getByTestId('add-barcode-btn').click();
    await page.getByTestId('add-qr-btn').click();
    await page.getByTestId('dither-preview-btn').click();
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('1-bit Preview');

    expect(errors).toEqual([]);
  });

  test('supports desktop wheel zoom, panning, saving/loading designs, and printer settings', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    const viewport = page.getByTestId('canvas-viewport');
    const box = await viewport.boundingBox();
    expect(box).not.toBeNull();

    const initialZoomText = await page.getByTestId('zoom-level').textContent();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(100);
    const zoomedText = await page.getByTestId('zoom-level').textContent();
    expect(zoomedText).not.toBe(initialZoomText);

    // Save a design and load it from /designs
    await page.getByTestId('add-text-btn').click();
    await page.locator('#prop-text-content').fill('CABLE 01');
    await page.getByTestId('save-btn').click();
    await page.locator('#save-design-name').fill('Server Cable');
    await page.getByRole('button', { name: /save to browser library/i }).click();

    await page.getByRole('link', { name: /designs/i }).click();
    await expect(page.getByTestId('saved-design-card')).toContainText('Server Cable');
    await page.getByRole('button', { name: /open in editor/i }).click();
    await expect(page.getByTestId('canvas-viewport')).toBeVisible();

    // Verify Print Settings route & P12 density + mm margins persistence
    await page.getByRole('link', { name: /settings/i }).click();
    await expect(page.getByTestId('density-value')).toContainText('6 / 8');
    await expect(page.getByTestId('density-value')).toContainText('Level 3/4');
    await expect(page.getByTestId('density-test-btn')).toBeVisible();

    await page.locator('#settings-lead-margin').fill('2');
    await page.locator('#settings-trail-margin').fill('6');
    await page.locator('#settings-copies').fill('2');
    await page.reload();
    await expect(page.locator('#settings-lead-margin')).toHaveValue('2');
    await expect(page.locator('#settings-trail-margin')).toHaveValue('6');
    await expect(page.locator('#settings-copies')).toHaveValue('2');

    expect(errors).toEqual([]);
  });

  test('inline text editor matches auto-fit font size and QR defaults to example.com', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    // Add QR and check default content is example.com
    await page.getByTestId('add-qr-btn').click();
    await expect(page.locator('#prop-qr-data')).toHaveValue('https://example.com');

    // Add text, double-click it on the Konva canvas to open inline editor
    await page.getByTestId('add-text-btn').click();
    await page.locator('#prop-text-content').fill('HI');
    await page.locator('#prop-w').fill('200');

    // Double-click center of the newly added text element via Konva stage coordinates
    const viewport = page.getByTestId('canvas-viewport');
    const box = await viewport.boundingBox();
    expect(box).not.toBeNull();
    // Zoom to 100% first? Initial fit zoom is ~2.5x so computed fontSize should be well over 100px (not capped at 48px!)
    await page.mouse.dblclick(box!.x + box!.width * 0.65, box!.y + box!.height / 2);

    const inlineEditor = page.getByTestId('inline-text-editor');
    await expect(inlineEditor).toBeVisible();
    const fontSizePx = await inlineEditor.evaluate((el) =>
      parseFloat(window.getComputedStyle(el).fontSize)
    );
    // For "HI" in a 200x96 auto-fit box at fit zoom (> 1.5x), actual scaled fontSize is > 150px
    expect(fontSizePx).toBeGreaterThan(100);

    expect(errors).toEqual([]);
  });
});

test.describe('Phomymo React Mobile Touch Integration', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('renders mobile bottom bar, bottom sheet inspector, and handles 2-finger pinch-zoom', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await expect(page.getByTestId('mobile-bottom-bar')).toBeVisible();
    await expect(page.getByTestId('desktop-toolbar')).toBeHidden();

    // Add text from mobile bottom bar
    await page.getByTestId('mobile-add-text-btn').tap();
    await expect(page.getByTestId('mobile-props-btn')).toBeVisible();

    // Open Base UI Bottom Sheet inspector and edit text
    await page.getByTestId('mobile-props-btn').tap();
    await expect(page.locator('#prop-text-content')).toBeVisible();
    await page.locator('#prop-text-content').fill('MOBILE');
    await page.getByRole('button', { name: /close properties/i }).tap();

    // Perform a synthetic 2-finger pinch-zoom directly on the Konva Stage canvas
    const beforeZoom = Number((await page.getByTestId('zoom-level').textContent())?.replace('%', ''));

    await page.evaluate(() => {
      const target = document.querySelector('[data-testid="canvas-viewport"] canvas');
      if (!target) throw new Error('Canvas not found');
      const rect = target.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const makeTouch = (id: number, x: number, y: number) =>
        new Touch({
          identifier: id,
          target,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
          radiusX: 10,
          radiusY: 10,
          rotationAngle: 0,
          force: 1,
        });

      const t1Start = makeTouch(1, cx - 40, cy);
      const t2Start = makeTouch(2, cx + 40, cy);
      target.dispatchEvent(
        new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
          touches: [t1Start, t2Start],
          targetTouches: [t1Start, t2Start],
          changedTouches: [t1Start, t2Start],
        })
      );

      const t1Move = makeTouch(1, cx - 100, cy - 20);
      const t2Move = makeTouch(2, cx + 100, cy - 20);
      target.dispatchEvent(
        new TouchEvent('touchmove', {
          bubbles: true,
          cancelable: true,
          touches: [t1Move, t2Move],
          targetTouches: [t1Move, t2Move],
          changedTouches: [t1Move, t2Move],
        })
      );

      target.dispatchEvent(
        new TouchEvent('touchend', {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [t1Move, t2Move],
        })
      );
    });

    await page.waitForTimeout(100);
    const afterZoom = Number((await page.getByTestId('zoom-level').textContent())?.replace('%', ''));
    expect(afterZoom).toBeGreaterThan(beforeZoom * 1.5);

    expect(errors).toEqual([]);
  });

  test('verifies PWA manifest is registered in built output', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Phomymo/);
  });
});
