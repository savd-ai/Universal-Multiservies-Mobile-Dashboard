"use client";

import { useEffect } from "react";

// While the human-check game is on screen: opening developer tools or editing the game's HTML reloads the page,
// which deals a new game. This is a deterrent, not the protection — the dashboard isn't in the page at all until
// the server has replayed a won game, and every data API refuses until then.

const DEVTOOLS_KEYS = new Set(["I", "J", "C", "K", "U"]);

function devtoolsShortcut(e: KeyboardEvent): boolean {
  if (e.key === "F12") return true;
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (!DEVTOOLS_KEYS.has(key)) return false;
  if (e.ctrlKey && e.shiftKey) return true; // Windows/Linux: Ctrl+Shift+I/J/C/K
  if (e.metaKey && e.altKey) return true; // macOS: ⌘⌥I/J/C/U
  return (e.ctrlKey || e.metaKey) && key === "U"; // view source
}

const WATCHED_ATTRIBUTES = ["style", "class", "hidden", "inert", "aria-hidden", "data-human-check"];
/** px the viewport may shrink without the window changing before it counts as a docked developer tools panel */
const DOCKED_PANEL_PX = 120;

export function useAntiTamper(root: React.RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const el = root.current;
    if (!enabled || !el) return;
    let reloading = false;
    const reload = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const onKey = (e: KeyboardEvent) => {
      if (!devtoolsShortcut(e)) return;
      e.preventDefault();
      e.stopPropagation();
      reload();
    };
    const onMenu = (e: MouseEvent) => e.preventDefault(); // no "Inspect" from the context menu
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("contextmenu", onMenu, true);

    // A docked panel shrinks the viewport while the window keeps its size. Zoom (devicePixelRatio) and real window
    // resizes start a new baseline; phones are skipped (browser bars and keyboards resize the viewport).
    const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    let base = { ow: window.outerWidth, oh: window.outerHeight, iw: window.innerWidth, ih: window.innerHeight, dpr: window.devicePixelRatio };
    const onResize = () => {
      const cur = { ow: window.outerWidth, oh: window.outerHeight, iw: window.innerWidth, ih: window.innerHeight, dpr: window.devicePixelRatio };
      const windowChanged = Math.abs(cur.ow - base.ow) > 8 || Math.abs(cur.oh - base.oh) > 8 || cur.dpr !== base.dpr;
      if (!windowChanged && (base.iw - cur.iw > DOCKED_PANEL_PX || base.ih - cur.ih > DOCKED_PANEL_PX)) return reload();
      base = cur;
    };
    if (!coarse) window.addEventListener("resize", onResize);

    // Removing, hiding or restyling the game's container (Elements panel, extensions, scripts) reloads.
    const observer = new MutationObserver((records) => {
      if (!el.isConnected) return reload();
      if (records.some((r) => r.type === "attributes" && r.target === el)) reload();
    });
    observer.observe(el, { attributes: true, attributeFilter: WATCHED_ATTRIBUTES });
    if (el.parentNode) observer.observe(el.parentNode, { childList: true });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "hidden", "inert"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["style", "hidden", "inert"] });

    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("contextmenu", onMenu, true);
      window.removeEventListener("resize", onResize);
      observer.disconnect();
    };
  }, [root, enabled]);
}
