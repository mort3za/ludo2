import { onMounted, onUnmounted, ref } from "vue";

/**
 * The shortcuts guide is open. Set it to open or close the guide (the dialog
 * follows it); while it is true, the page's own shortcuts wait.
 */
export const shortcutsGuideOpen = ref(false);

/** Input types that take text: their keys belong to the field, not to a shortcut. */
const NON_TEXT_INPUTS = [
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "file",
];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.includes(target.type);
}

/**
 * The shortcut a key press names, or null when it is not one: typing in a
 * field, Ctrl/Alt/Meta held, or a held key repeating. Letters use the physical
 * key (`code`, e.g. "KeyM"), so they work on every keyboard layout. "?" is
 * Shift + / on any layout (on a Persian one the key gives "؟").
 */
function shortcutKey(event: KeyboardEvent): string | null {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isTyping(event.target)) return null;
  if (event.key === "?" || (event.shiftKey && event.code === "Slash")) return "?";
  if (event.shiftKey) return null;
  return event.code;
}

/** Handlers by shortcut key. Returning false leaves the key to the browser. */
export type Shortcuts = Record<string, (event: KeyboardEvent) => boolean | void>;

/**
 * Listen for keyboard shortcuts while the calling component is mounted. Keys
 * are `KeyboardEvent.code` values ("Space", "KeyM", "ArrowLeft") or "?". A
 * handled key's default action is prevented; a handler that returns false
 * declines, so the browser does its own thing (Space on a focused button).
 */
export function useShortcuts(shortcuts: Shortcuts, { whileGuideOpen = false } = {}): void {
  function onKeyDown(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (shortcutsGuideOpen.value && !whileGuideOpen) return;
    const key = shortcutKey(event);
    const handler = key === null ? undefined : shortcuts[key];
    if (!handler || handler(event) === false) return;
    event.preventDefault();
  }

  onMounted(() => window.addEventListener("keydown", onKeyDown));
  onUnmounted(() => window.removeEventListener("keydown", onKeyDown));
}
