import { useEffect, useCallback } from 'react';

interface ShortcutHandlers {
  onSearch?: () => void;
  onEscape?: () => void;
  onArrowUp?: () => void;
  onArrowDown?: () => void;
  onEnter?: () => void;
  onCopyCurl?: () => void;
  onBookmark?: () => void;
  onSave?: () => void;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
    const mod = e.metaKey || e.ctrlKey;

    if (mod && e.key === 'k') { e.preventDefault(); handlers.onSearch?.(); return; }
    if (mod && e.key === 's') { e.preventDefault(); handlers.onSave?.(); return; }
    if (e.key === 'Escape') { handlers.onEscape?.(); return; }
    if (isInput) return;
    if (e.key === 'ArrowUp') { e.preventDefault(); handlers.onArrowUp?.(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); handlers.onArrowDown?.(); }
    if (e.key === 'Enter') { handlers.onEnter?.(); }
    if (e.key === 'b' || e.key === 'B') { handlers.onBookmark?.(); }
    if (mod && e.key === 'c' && !window.getSelection()?.toString()) { handlers.onCopyCurl?.(); }
  }, [handlers]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}
