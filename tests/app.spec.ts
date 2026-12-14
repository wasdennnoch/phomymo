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

  test('loads cleanly, auto-enters text edit, auto-fits width to content, and places items flush right', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await expect(page.getByTestId('canvas-viewport')).toBeVisible();
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('40 × 12 mm · Auto');

    // Clicking Add Text immediately opens the inline text editor with matching scaled font size
    await page.getByTestId('add-text-btn').click();
    const inlineEditor = page.getByTestId('inline-text-editor');
    await expect(inlineEditor).toBeVisible();

    const fontSizePx = await inlineEditor.evaluate((el) =>
      parseFloat(window.getComputedStyle(el).fontSize)
    );
    expect(fontSizePx).toBeGreaterThan(80);

    // Inline editor must not clip vertically or spuriously wrap/overflow horizontally
    const overflow = await inlineEditor.evaluate((el) => ({
      verticalOverflow: el.scrollHeight - el.clientHeight,
      horizontalOverflow: el.scrollWidth - el.clientWidth,
    }));
    expect(overflow.verticalOverflow).toBeLessThanOrEqual(4);
    expect(overflow.horizontalOverflow).toBeLessThanOrEqual(4);

    // Type short text -> auto-width shrinks box snugly; type longer text -> grows box automatically
    await inlineEditor.fill('HI');
    const shortWidth = Number(await page.locator('#prop-w').inputValue());
    await inlineEditor.fill('KITCHEN SPICES');
    const longWidth = Number(await page.locator('#prop-w').inputValue());
    expect(longWidth).toBeGreaterThan(shortWidth * 3);

    // Exit inline editor with Escape
    await page.keyboard.press('Escape');
    await expect(inlineEditor).toBeHidden();

    // Auto-fit & auto-width ON by default, full height (96px = 12mm * 8px/mm), y=0, x=0
    const autoScaleSwitch = page.getByRole('switch', { name: /auto-fit text to box/i });
    await expect(autoScaleSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('switch', { name: /auto-fit width to content/i })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    await expect(page.locator('#prop-x')).toHaveValue('0');
    await expect(page.locator('#prop-y')).toHaveValue('0');
    await expect(page.locator('#prop-h')).toHaveValue('96');

    // Disabled font size input displays the live calculated auto-fit size (> 80px),
    // and unticking auto-fit preserves that calculated font size instead of reverting to 24.
    const fontSizeInput = page.locator('#prop-font-size');
    await expect(fontSizeInput).toBeDisabled();
    const calculatedFontSize = Number(await fontSizeInput.inputValue());
    expect(calculatedFontSize).toBeGreaterThan(80);

    await autoScaleSwitch.click();
    await expect(fontSizeInput).toBeEnabled();
    await expect(fontSizeInput).toHaveValue(String(calculatedFontSize));
    await autoScaleSwitch.click();
    await expect(fontSizeInput).toBeDisabled();

    // Adding a second text box places its left edge flush with the first item's right edge
    await page.getByTestId('add-text-btn').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#prop-x')).toHaveValue(String(longWidth));

    const expandedBadge = await page.getByTestId('label-dimensions-badge').textContent();

    // Undo removes second element and shrinks continuous label width
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('label-dimensions-badge')).not.toHaveText(expandedBadge ?? '');

    // Redo restores it
    await page.keyboard.press('Control+Shift+z');
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText(expandedBadge ?? '');

    expect(errors).toEqual([]);
  });

  test('rotating an element via the Transformer handle persists rotation without snapping back', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    // Add a barcode (selected immediately, no inline text editor) and drag its top rotater handle
    await page.getByTestId('add-barcode-btn').click();
    await expect(page.locator('#prop-rotation')).toHaveValue('0');

    // Locate the white label box on screen and compute the exact rotater handle position
    // (centered horizontally on the selected element, 26px above its top edge).
    const rotaterPoint = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="canvas-viewport"] canvas') as HTMLCanvasElement | null;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const dpr = canvas.width / rect.width;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;

      // Find the topmost blue Transformer pixel (the rotater anchor square at stroke #2563eb)
      let minY = height;
      let sumX = 0;
      let count = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          // #2563eb -> r~37, g~99, b~235
          if (data[i] < 80 && data[i + 1] > 60 && data[i + 1] < 140 && data[i + 2] > 200) {
            if (y < minY) {
              minY = y;
              sumX = x;
              count = 1;
            } else if (y <= minY + 4) {
              sumX += x;
              count++;
            }
          }
        }
      }
      if (count === 0) return null;
      return {
        x: rect.left + sumX / count / dpr,
        y: rect.top + (minY + 5 * dpr) / dpr,
      };
    });

    expect(rotaterPoint).not.toBeNull();
    await page.mouse.move(rotaterPoint!.x, rotaterPoint!.y);
    await page.mouse.down();
    await page.mouse.move(rotaterPoint!.x + 80, rotaterPoint!.y + 40, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(100);

    const rotAfter = Number(await page.locator('#prop-rotation').inputValue());
    expect(rotAfter).toBeGreaterThan(10);
    expect(rotAfter).toBeLessThan(90);

    expect(errors).toEqual([]);
  });

  test('auto-fitted text fills label height symmetrically on real Konva canvas', async ({ page }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await page.getByTestId('add-text-btn').click();
    await page.getByTestId('inline-text-editor').fill('HI');
    await page.keyboard.press('Escape');
    // Deselect so Transformer blue border doesn't affect pixel bounding box measurement
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    const inkBounds = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="canvas-viewport"] canvas') as HTMLCanvasElement | null;
      if (!canvas) return null;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;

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
        if (whiteCount > 60) {
          if (y < paperTop) paperTop = y;
          if (y > paperBottom) paperBottom = y;
        }
      }

      let inkTop = paperBottom;
      let inkBottom = paperTop;
      let paperLeft = width;
      let inkLeft = width;
      for (let y = paperTop + 2; y <= paperBottom - 2; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255 && data[i + 3] === 255) {
            if (x < paperLeft) paperLeft = x;
          }
          if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40 && data[i + 3] > 200) {
            if (y < inkTop) inkTop = y;
            if (y > inkBottom) inkBottom = y;
            if (x < inkLeft) inkLeft = x;
          }
        }
      }

      const paperHeight = paperBottom - paperTop + 1;
      const inkHeight = inkBottom - inkTop + 1;
      const topGap = inkTop - paperTop;
      const bottomGap = paperBottom - inkBottom;
      const leftGap = inkLeft - paperLeft;
      return { paperHeight, inkHeight, topGap, bottomGap, leftGap };
    });

    expect(inkBounds).not.toBeNull();
    if (inkBounds) {
      expect(inkBounds.inkHeight / inkBounds.paperHeight).toBeGreaterThan(0.75);
      expect(Math.abs(inkBounds.topGap - inkBounds.bottomGap)).toBeLessThanOrEqual(4);
    }

    // Leading spaces must be preserved in rendered Konva canvas (not stripped by wrapText)
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByTestId('add-text-btn').click();
    await page.getByTestId('inline-text-editor').fill('    HI');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    const indentedLeftGap = await page.evaluate(() => {
      const canvas = document.querySelector('[data-testid="canvas-viewport"] canvas') as HTMLCanvasElement | null;
      if (!canvas) return null;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      const { width, height } = canvas;
      const data = ctx.getImageData(0, 0, width, height).data;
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
        if (whiteCount > 60) {
          if (y < paperTop) paperTop = y;
          if (y > paperBottom) paperBottom = y;
        }
      }
      let paperLeft = width;
      let inkLeft = width;
      for (let y = paperTop + 2; y <= paperBottom - 2; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255 && data[i + 3] === 255) {
            if (x < paperLeft) paperLeft = x;
          }
          if (data[i] < 40 && data[i + 1] < 40 && data[i + 2] < 40 && data[i + 3] > 200) {
            if (x < inkLeft) inkLeft = x;
          }
        }
      }
      return inkLeft - paperLeft;
    });

    expect(indentedLeftGap).not.toBeNull();
    expect(indentedLeftGap!).toBeGreaterThan((inkBounds?.leftGap ?? 0) + 40);

    expect(errors).toEqual([]);
  });

  test('persists label size preset configured in Settings across reload and toggles 1-bit thermal preview', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    // Switch Label Size from Continuous to fixed 40 x 12 mm via Settings
    await page.getByRole('link', { name: /settings/i }).click();
    await page.locator('#label-size-select').click();
    await page.getByRole('option', { name: '40 × 12 mm' }).click();

    await page.getByRole('link', { name: /phomymo/i }).click();
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText('40 × 12 mm');

    // Reload and verify persistence
    await page.reload();
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText('40 × 12 mm');

    // Add Barcode + QR (verifying example.com default, full 96px height, square lock, and large QR render)
    await page.getByTestId('add-barcode-btn').click();
    await page.getByTestId('add-qr-btn').click();
    await expect(page.locator('#prop-qr-data')).toHaveValue('https://example.com');
    await expect(page.locator('#prop-h')).toHaveValue('96');
    await expect(page.locator('#prop-w')).toHaveValue('96');
    await page.locator('#prop-w').fill('64');
    await expect(page.locator('#prop-h')).toHaveValue('64');
    await page.getByTestId('dither-preview-btn').click();
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('1-bit Preview');

    expect(errors).toEqual([]);
  });

  test('supports desktop wheel zoom, saving/loading designs, and 1-4 P12 density + mm margin settings', async ({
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
    await page.getByTestId('inline-text-editor').fill('CABLE 01');
    await page.keyboard.press('Escape');
    await page.getByTestId('save-btn').click();
    await page.locator('#save-design-name').fill('Server Cable');
    await page.getByRole('button', { name: /save to browser library/i }).click();

    await page.getByRole('link', { name: /designs/i }).click();
    await expect(page.getByTestId('saved-design-card')).toContainText('Server Cable');
    await page.getByRole('button', { name: /open in editor/i }).click();
    await expect(page.getByTestId('canvas-viewport')).toBeVisible();

    // Verify Print Settings route & 1-4 P12 density + mm margins persistence
    await page.getByRole('link', { name: /settings/i }).click();
    await expect(page.getByTestId('density-value')).toContainText('3 / 4');
    await expect(page.getByTestId('density-value')).toContainText('Dark');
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

  test('switches between printer families in Settings with per-printer label presets and tall-label defaults', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/settings');

    // Header printer & label size selectors are hidden while the Settings page is open
    await expect(page.locator('#header-printer-select')).toHaveCount(0);
    await expect(page.locator('#header-label-size-select')).toHaveCount(0);

    // Switch from P12 to M110 / M120 (fixed die-cut printer: no Continuous auto-width, 1-8 density)
    await page.locator('#settings-printer').click();
    await page.getByRole('option', { name: 'M110 / M120', exact: true }).click();
    await expect(page.getByTestId('density-value')).toContainText('6 / 8');

    // Open label size dropdown for M110 -> must NOT offer Continuous auto-width, must offer 40x30 & round presets
    await page.locator('#label-size-select').click();
    await expect(page.getByRole('option', { name: /continuous/i })).toHaveCount(0);
    await expect(page.getByRole('option', { name: '40 × 30 mm' })).toBeVisible();
    await expect(page.getByRole('option', { name: '30 mm Round' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Switch to PM-241-BT shipping printer (102 x 152 mm default)
    await page.locator('#settings-printer').click();
    await page.getByRole('option', { name: 'PM-241-BT (Shipping)' }).click();
    await page.getByRole('link', { name: /phomymo/i }).click();
    await expect(page.getByTestId('label-dimensions-badge')).toHaveText('102 × 152 mm');

    // Adding a QR code on a tall 152mm shipping label caps default height at 128px (16mm) instead of 1216px
    await page.getByTestId('add-qr-btn').click();
    await expect(page.locator('#prop-h')).toHaveValue('128');
    await expect(page.locator('#prop-w')).toHaveValue('128');

    // Desktop header also exposes Printer Model and Label Size dropdowns directly,
    // and changing printer/size re-fits the canvas zoom automatically.
    await expect(page.locator('#header-printer-select')).toBeVisible();
    await expect(page.locator('#header-label-size-select')).toBeVisible();
    const shippingZoom = Number(
      (await page.getByTestId('zoom-level').textContent())?.replace('%', '')
    );
    expect(shippingZoom).toBeLessThan(80);
    await page.locator('#header-printer-select').click();
    await page.getByRole('option', { name: 'Phomemo P12 / P12 Pro' }).click();
    await expect(page.getByTestId('label-dimensions-badge')).toContainText('12 mm · Auto');
    const tapeZoom = Number((await page.getByTestId('zoom-level').textContent())?.replace('%', ''));
    expect(tapeZoom).toBeGreaterThan(shippingZoom * 2);

    expect(errors).toEqual([]);
  });
});

test.describe('Phomymo React Mobile Touch Integration', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('has non-overlapping mobile header, auto-edits new text, opens bottom sheet, and handles 2-finger pinch-zoom', async ({
    page,
  }) => {
    const errors = await attachErrorCollectors(page);
    await page.goto('/');

    await expect(page.getByTestId('mobile-bottom-bar')).toBeVisible();
    await expect(page.getByTestId('mobile-undo-btn')).toBeVisible();
    await expect(page.getByTestId('mobile-redo-btn')).toBeVisible();
    await expect(page.getByTestId('desktop-toolbar')).toBeHidden();
    await expect(page.locator('#header-printer-select')).toBeHidden();
    await expect(page.locator('#header-label-size-select')).toBeHidden();

    // Initial load must fit the 40mm (320px) label cleanly inside the 390px mobile viewport
    const initialMobileZoom = Number(
      (await page.getByTestId('zoom-level').textContent())?.replace('%', '')
    );
    expect(initialMobileZoom).toBeLessThanOrEqual(115);
    expect(initialMobileZoom).toBeGreaterThanOrEqual(90);

    // Verify zero horizontal overlap or viewport overflow among all interactive header controls
    const headerOverlap = await page.evaluate(() => {
      const header = document.querySelector('header');
      if (!header) return 'no header';
      const items = Array.from(header.querySelectorAll('a, button'))
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.height > 0)
        .sort((a, b) => a.left - b.left);

      for (let i = 0; i < items.length; i++) {
        if (items[i].right > window.innerWidth + 1) {
          return `overflow right: ${items[i].right} > ${window.innerWidth}`;
        }
        if (i > 0 && items[i - 1].right > items[i].left + 1) {
          return `overlap between item ${i - 1} (${items[i - 1].right}) and ${i} (${items[i].left})`;
        }
      }
      return null;
    });
    expect(headerOverlap).toBeNull();

    // Add text from mobile bottom bar -> enters inline editing immediately
    await page.getByTestId('mobile-add-text-btn').tap();
    const inlineEditor = page.getByTestId('inline-text-editor');
    await expect(inlineEditor).toBeVisible();
    await inlineEditor.fill('MOBILE');
    await inlineEditor.blur();

    // Open docked mobile properties drawer — live canvas must remain visible above it!
    await expect(page.getByTestId('mobile-props-btn')).toBeVisible();
    await page.getByTestId('mobile-props-btn').tap();
    const drawer = page.getByTestId('mobile-properties-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.locator('#prop-text-content')).toHaveValue('MOBILE');

    const canvasBox = await page.getByTestId('canvas-viewport').boundingBox();
    const drawerBox = await drawer.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(drawerBox).not.toBeNull();
    expect(canvasBox!.height).toBeGreaterThan(200);
    expect(canvasBox!.y + canvasBox!.height).toBeLessThanOrEqual(drawerBox!.y + 2);

    await page.getByRole('button', { name: /close properties/i }).tap();

    // Synthetic 2-finger pinch-zoom on the Konva Stage canvas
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
});
