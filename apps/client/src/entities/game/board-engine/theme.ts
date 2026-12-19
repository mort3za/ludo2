/**
 * The board's colors, read from the `--board-*` CSS variables once per theme
 * change, so no frame ever asks the browser for a style. This and the renderer
 * are the only files of the engine that touch the DOM.
 */

export interface BoardTheme {
  panel: string;
  panelSolid: string;
  rim: string;
  ribbon: string;
  cell: string;
  cellEdge: string;
  socket: string;
  center: string;
  nestOpacity: number;
  badge: string;
  badgeInk: string;
  tokenShadow: string;
  /** The text color, for ghosts without an own color. */
  ink: string;
  fontFamily: string;
}

export function readBoardTheme(el: Element): BoardTheme {
  const style = getComputedStyle(el);
  const v = (name: string) => style.getPropertyValue(name).trim();
  return {
    panel: v("--board-panel"),
    panelSolid: v("--board-panel-solid"),
    rim: v("--board-rim"),
    ribbon: v("--board-ribbon"),
    cell: v("--board-cell"),
    cellEdge: v("--board-cell-edge"),
    socket: v("--board-socket"),
    center: v("--board-center"),
    nestOpacity: Number.parseFloat(v("--board-nest-opacity")) || 0,
    badge: v("--board-badge"),
    badgeInk: v("--board-badge-ink"),
    tokenShadow: v("--board-token-shadow"),
    ink: style.color,
    fontFamily: style.fontFamily,
  };
}

/** Call `onChange` with a fresh theme when the theme or language changes or a font loads. Returns a stop function. */
export function watchBoardTheme(el: Element, onChange: (theme: BoardTheme) => void): () => void {
  const notify = () => onChange(readBoardTheme(el));
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "lang"],
  });
  // The badge font may arrive after the first draw.
  document.fonts?.addEventListener("loadingdone", notify);
  return () => {
    observer.disconnect();
    document.fonts?.removeEventListener("loadingdone", notify);
  };
}
