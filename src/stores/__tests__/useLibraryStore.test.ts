import { beforeEach, describe, expect, it } from 'vitest';
import { getDefaultLabelSize } from '../useDesignStore';
import { useLibraryStore } from '../useLibraryStore';

describe('useLibraryStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useLibraryStore.setState({ designs: [] });
  });

  it('saves, overwrites by name, exports, and validates imported JSON with Valibot', () => {
    const size = getDefaultLabelSize();
    const saved = useLibraryStore.getState().saveDesign('Kitchen Jar', size, []);
    expect(useLibraryStore.getState().designs).toHaveLength(1);

    // Overwriting same name updates in place
    useLibraryStore.getState().saveDesign('kitchen jar', size, []);
    expect(useLibraryStore.getState().designs).toHaveLength(1);
    expect(useLibraryStore.getState().designs[0].id).toBe(saved.id);

    const json = useLibraryStore.getState().exportDesignJson('Kitchen Jar', size, []);
    const ok = useLibraryStore.getState().importDesignJson(json);
    expect(ok.ok).toBe(true);

    const bad = useLibraryStore.getState().importDesignJson('{"bad": true}');
    expect(bad.ok).toBe(false);
  });
});
