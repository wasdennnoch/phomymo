import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  safeParseExportedDesign,
  safeParseSavedDesigns,
  type ExportedDesign,
  type LabelElement,
  type LabelSize,
  type SavedDesign,
} from '@/core/schemas/label';

function createDesignId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `design_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface LibraryState {
  designs: SavedDesign[];
  saveDesign: (name: string, labelSize: LabelSize, elements: LabelElement[]) => SavedDesign;
  deleteDesign: (id: string) => void;
  exportDesignJson: (name: string, labelSize: LabelSize, elements: LabelElement[]) => string;
  importDesignJson: (jsonText: string) => { ok: true; design: ExportedDesign } | { ok: false; error: string };
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set, get) => ({
      designs: [],

      saveDesign: (name, labelSize, elements) => {
        const trimmed = name.trim() || 'Untitled Label';
        const existing = get().designs.find(
          (d) => d.name.toLowerCase() === trimmed.toLowerCase()
        );
        const entry: SavedDesign = {
          id: existing?.id ?? createDesignId(),
          name: trimmed,
          updatedAt: Date.now(),
          labelSize,
          elements,
        };

        const others = get().designs.filter((d) => d.id !== entry.id);
        set({ designs: [entry, ...others] });
        return entry;
      },

      deleteDesign: (id) =>
        set((state) => ({
          designs: state.designs.filter((d) => d.id !== id),
        })),

      exportDesignJson: (name, labelSize, elements) => {
        const payload: ExportedDesign = {
          version: 2,
          name: name.trim() || 'Label',
          labelSize,
          elements,
        };
        return JSON.stringify(payload, null, 2);
      },

      importDesignJson: (jsonText) => {
        try {
          const raw: unknown = JSON.parse(jsonText);
          const parsed = safeParseExportedDesign(raw);
          if (!parsed.success) {
            return {
              ok: false,
              error: parsed.issues[0]?.message || 'Invalid design file format',
            };
          }
          return { ok: true, design: parsed.output };
        } catch {
          return { ok: false, error: 'File is not valid JSON' };
        }
      },
    }),
    {
      name: 'phomymo-saved-designs-v2',
      partialize: (state) => ({ designs: state.designs }),
      merge: (persisted, current) => {
        const candidate = (persisted as { designs?: unknown } | undefined)?.designs;
        const parsed = safeParseSavedDesigns(candidate);
        if (!parsed.success) return current;
        return { ...current, designs: parsed.output };
      },
    }
  )
);
