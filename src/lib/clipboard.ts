import { clipboardHistory, clipboardSize } from '$lib/stores.svelte';
import { truncateClipboardText } from '$lib/helpers';

export { truncateClipboardText };

/**
 * Add text to clipboard history if not empty and not duplicate of last item.
 */
export function addToClipboardHistory(text: string): void {
  const t = (text || '').trim();
  if (!t) return;

  const history = clipboardHistory.current;
  const last = history[0];
  if (last === t) return;

  const size = clipboardSize.current;
  const next = [t, ...history.filter((x) => x !== t)].slice(0, size);
  clipboardHistory.current = next;
}
