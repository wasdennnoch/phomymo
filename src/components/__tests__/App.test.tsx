import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDesignStore, getDefaultLabelSize } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { DEFAULT_PRINT_SETTINGS, usePrinterStore } from '@/stores/usePrinterStore';
import { ElementInspector } from '../inspector/ElementInspector';
import { DesktopToolbar, MobileBottomBar } from '../toolbar/EditorToolbars';
import { SettingsPage } from '@/routes/SettingsPage';

describe('React UI components (jsdom)', () => {
  beforeEach(() => {
    localStorage.clear();
    useDesignStore.setState({
      elements: [],
      labelSize: getDefaultLabelSize(),
      currentDesignName: 'Untitled Label',
    });
    useDesignStore.temporal.getState().clear();
    useEditorStore.setState({
      selectedIds: [],
      zoom: 1,
      panOffset: { x: 0, y: 0 },
      ditherPreview: false,
      alignmentGuides: [],
      editingTextId: null,
      mobileInspectorOpen: false,
    });
    usePrinterStore.setState({
      settings: { ...DEFAULT_PRINT_SETTINGS },
      connected: false,
      connecting: false,
      printing: false,
      printProgress: 0,
      deviceName: '',
    });
  });

  it('adds text via DesktopToolbar and displays text properties with Auto-fit ON by default', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <DesktopToolbar onOpenImagePicker={() => {}} />
        <ElementInspector />
      </div>
    );

    expect(screen.getByText(/Select an element on the canvas/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('add-text-btn'));

    // Adding text immediately enters inline editing mode
    const createdId = useDesignStore.getState().elements[0].id;
    expect(useEditorStore.getState().editingTextId).toBe(createdId);

    const textarea = screen.getByLabelText('Text') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Text');

    // Auto-fit & auto-width switches should both be checked by default
    const autoFit = screen.getByRole('switch', { name: /auto-fit text to box/i });
    expect(autoFit).toHaveAttribute('aria-checked', 'true');
    const autoWidth = screen.getByRole('switch', { name: /auto-fit width to content/i });
    expect(autoWidth).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Font Size')).toBeDisabled();

    // Turning Auto-fit off enables manual font size input
    await user.click(autoFit);
    expect(autoFit).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByLabelText('Font Size')).not.toBeDisabled();

    // Updating text updates the Zustand store
    await user.clear(textarea);
    await user.type(textarea, 'SPICES');
    const el = useDesignStore.getState().elements[0];
    expect(el.type === 'text' && el.text).toBe('SPICES');
  });

  it('shows P12 1-4 density scale, density test, label size, mm margins, and updates store', () => {
    render(<SettingsPage />);

    expect(screen.getByTestId('density-value')).toHaveTextContent('3 / 4');
    expect(screen.getByTestId('density-value')).toHaveTextContent('Dark');
    expect(screen.getByTestId('density-test-btn')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: /feed after print/i })).toHaveAttribute(
      'aria-checked',
      'true'
    );

    const leadInput = screen.getByLabelText(/gap before print/i) as HTMLInputElement;
    fireEvent.change(leadInput, { target: { value: '3' } });
    expect(usePrinterStore.getState().settings.leadMarginMm).toBe(3);

    const trailInput = screen.getByLabelText(/gap after print/i) as HTMLInputElement;
    fireEvent.change(trailInput, { target: { value: '6' } });
    expect(usePrinterStore.getState().settings.trailMarginMm).toBe(6);

    const copiesInput = screen.getByLabelText('Copies') as HTMLInputElement;
    fireEvent.change(copiesInput, { target: { value: '3' } });
    expect(usePrinterStore.getState().settings.copies).toBe(3);
  });

  it('exposes both Undo and Redo in MobileBottomBar', async () => {
    const user = userEvent.setup();
    render(<MobileBottomBar onOpenImagePicker={() => {}} />);

    const undoBtn = screen.getByTestId('mobile-undo-btn');
    const redoBtn = screen.getByTestId('mobile-redo-btn');
    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    act(() => {
      useDesignStore.getState().addShape('rectangle');
    });
    expect(useDesignStore.getState().elements).toHaveLength(1);
    expect(undoBtn).not.toBeDisabled();

    await user.click(undoBtn);
    expect(useDesignStore.getState().elements).toHaveLength(0);
    expect(redoBtn).not.toBeDisabled();

    await user.click(redoBtn);
    expect(useDesignStore.getState().elements).toHaveLength(1);
  });

  it('switches printer profiles in Settings, updates density scale and label presets, and toggles auto-detect', async () => {
    const user = userEvent.setup();
    render(<SettingsPage />);

    // Auto-detect switch is ON by default and persists to store
    const autoDetectSwitch = screen.getByRole('switch', { name: /auto-detect printer on connect/i });
    expect(autoDetectSwitch).toHaveAttribute('aria-checked', 'true');
    await user.click(autoDetectSwitch);
    expect(usePrinterStore.getState().settings.autoDetectPrinter).toBe(false);

    // Switch printer from P12 to M110 -> 1-8 density, 40x30 default label, no lead-margin input
    act(() => {
      usePrinterStore.getState().selectPrinter('m110');
    });

    expect(screen.getByTestId('density-value')).toHaveTextContent('6 / 8');
    expect(screen.queryByLabelText(/gap before print/i)).not.toBeInTheDocument();
    expect(useDesignStore.getState().labelSize.autoWidth).toBe(false);
    expect(useDesignStore.getState().labelSize.presetId).toBe('40x30');

    // Switch to M02 (supports feed/trail gap, no lead margin)
    act(() => {
      usePrinterStore.getState().selectPrinter('m02');
    });
    expect(screen.queryByLabelText(/gap before print/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/gap after print/i)).toBeInTheDocument();
  });

  it('allows clearing, backspacing, and typing multi-digit custom label sizes without snapping back', async () => {
    const user = userEvent.setup();
    act(() => {
      useDesignStore.getState().setCustomLabelSize(40, 12);
    });

    render(<SettingsPage />);
    const widthInput = screen.getByLabelText(/custom width/i) as HTMLInputElement;
    expect(widthInput.value).toBe('40');

    // Clearing and typing a single digit below min (10) must NOT snap back to 40
    await user.clear(widthInput);
    expect(widthInput.value).toBe('');
    await user.type(widthInput, '2');
    expect(widthInput.value).toBe('2');
    expect(useDesignStore.getState().labelSize.widthMm).toBe(40);

    // Completing the number commits immediately
    await user.type(widthInput, '5');
    expect(widthInput.value).toBe('25');
    expect(useDesignStore.getState().labelSize.widthMm).toBe(25);

    // Blurring an out-of-range value clamps to min (10)
    await user.clear(widthInput);
    await user.type(widthInput, '5');
    await user.tab();
    expect(widthInput.value).toBe('10');
    expect(useDesignStore.getState().labelSize.widthMm).toBe(10);
  });

  it('allows clearing and typing multi-digit numbers in ElementInspector without snapping back', async () => {
    const user = userEvent.setup();
    act(() => {
      const id = useDesignStore.getState().addText({ autoScale: false, autoWidth: false, fontSize: 32, width: 120 });
      useEditorStore.getState().select([id]);
    });

    render(<ElementInspector />);

    const fontInput = screen.getByLabelText('Font Size') as HTMLInputElement;
    expect(fontInput.value).toBe('32');

    await user.clear(fontInput);
    expect(fontInput.value).toBe('');
    await user.type(fontInput, '4');
    expect(fontInput.value).toBe('4');
    // Still below min (6), so store remains 32 until finished or blurred
    const firstEl = useDesignStore.getState().elements[0];
    expect(firstEl.type === 'text' && firstEl.fontSize).toBe(32);

    await user.type(fontInput, '8');
    expect(fontInput.value).toBe('48');
    const updatedEl = useDesignStore.getState().elements[0];
    expect(updatedEl.type === 'text' && updatedEl.fontSize).toBe(48);

    const widthInput = screen.getByLabelText('Width') as HTMLInputElement;
    await user.clear(widthInput);
    expect(widthInput.value).toBe('');
    await user.type(widthInput, '180');
    expect(widthInput.value).toBe('180');
    expect(useDesignStore.getState().elements[0].width).toBe(180);
  });
});
