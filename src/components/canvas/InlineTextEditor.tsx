import { useEffect, useRef } from 'react';
import type { TextElement } from '@/core/schemas/label';

export interface InlineTextEditorProps {
  element: TextElement;
  stageX: number;
  stageY: number;
  zoom: number;
  onChange: (text: string) => void;
  onClose: () => void;
}

export function InlineTextEditor({
  element,
  stageX,
  stageY,
  zoom,
  onChange,
  onClose,
}: InlineTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    el.select();
  }, [element.id]);

  const left = stageX + element.x * zoom;
  const top = stageY + element.y * zoom;
  const width = Math.max(60, element.width * zoom);
  const height = Math.max(32, element.height * zoom);
  const fontSize = Math.max(12, Math.min(48, (element.autoScale ? element.height * 0.45 : element.fontSize) * zoom));

  return (
    <textarea
      ref={textareaRef}
      data-testid="inline-text-editor"
      value={element.text}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          onClose();
        }
      }}
      style={{
        position: 'absolute',
        left: `${left}px`,
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        fontSize: `${fontSize}px`,
        fontFamily: element.fontFamily,
        fontWeight: element.fontWeight,
        fontStyle: element.fontStyle,
        textAlign: element.align,
        transform: element.rotation ? `rotate(${element.rotation}deg)` : undefined,
        transformOrigin: 'center center',
      }}
      className="z-30 rounded border-2 border-blue-600 bg-white/95 px-1 py-0.5 text-neutral-950 shadow-md outline-none resize-none leading-tight"
    />
  );
}
