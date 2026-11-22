import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useDesignStore, getDefaultLabelSize } from '@/stores/useDesignStore';
import { useEditorStore } from '@/stores/useEditorStore';
import { usePrinterStore } from '@/stores/usePrinterStore';
import { ElementInspector } from '../inspector/ElementInspector';
import { DesktopToolbar } from '../toolbar/EditorToolbars';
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
      settings: {
        printerId: 'p12',
        density: 6,
        copies: 1,
        feedAfterPrint: true,
        leadMarginMm: 0,
        trailMarginMm: 4,
      },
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

    const textarea = screen.getByLabelText('Text') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Text');

    // Auto-fit switch should be checked and font-size input disabled
    const autoFit = screen.getByRole('switch', { name: /auto-fit text to box/i });
    expect(autoFit).toHaveAttribute('aria-checked', 'true');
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

  it('shows P12 hardware density mapping, density test, mm margins, and updates store', () => {
    render(<SettingsPage />);

    expect(screen.getByTestId('density-value')).toHaveTextContent('6 / 8');
    expect(screen.getByTestId('density-value')).toHaveTextContent('Level 3/4');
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
});
