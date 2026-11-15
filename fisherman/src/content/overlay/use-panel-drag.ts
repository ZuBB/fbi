import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';

import {
  clampPanelPosition,
  type PanelPosition,
  type PanelSize,
} from '@/src/content/state/panel-position';

type Bounds = {
  panel: PanelSize;
  viewport: PanelSize;
};

type Drag = {
  pointerId: number;
  // Where the pointer grabbed the panel, from its top-left corner.
  offsetX: number;
  offsetY: number;
  position: PanelPosition;
  moved: boolean;
};

// Reads the real panel size, so other panel widths need no change here.
function readBounds(panel: HTMLElement): Bounds {
  const { width, height } = panel.getBoundingClientRect();
  // clientWidth leaves out the page scrollbar, which would cover the panel.
  const { clientWidth, clientHeight } = document.documentElement;
  return {
    panel: { width, height },
    viewport: { width: clientWidth, height: clientHeight },
  };
}

function sameBounds(a: Bounds | null, b: Bounds): boolean {
  return (
    a !== null &&
    a.panel.width === b.panel.width &&
    a.panel.height === b.panel.height &&
    a.viewport.width === b.viewport.width &&
    a.viewport.height === b.viewport.height
  );
}

function samePosition(a: PanelPosition, b: PanelPosition): boolean {
  return a.x === b.x && a.y === b.y;
}

// Moves the panel by its header grip and saves where it was dropped.
export function usePanelDrag(
  saved: PanelPosition | null,
  save: (position: PanelPosition | null) => void,
) {
  const panelRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [dragPosition, setDragPosition] = useState<PanelPosition | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);

  // A layout effect measures before the first paint, so a saved position never flashes off-screen.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const measure = () => {
      const next = readBounds(panel);
      setBounds((current) => (sameBounds(current, next) ? current : next));
    };
    measure();
    // The panel also changes size when it collapses, expands or gets more rows.
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // The saved position stays as dropped; only the shown one is clamped to the current window.
  const placed = saved && bounds
    ? clampPanelPosition(saved, bounds.panel, bounds.viewport)
    : saved;
  const position = dragPosition ?? placed;
  const panelStyle: CSSProperties | undefined = position
    ? { position: 'fixed', left: position.x, top: position.y }
    : undefined;

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current;
    if (event.button !== 0 || !panel) return;
    const { left, top } = panel.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - left,
      offsetY: event.clientY - top,
      position: { x: left, y: top },
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragPosition({ x: left, y: top });
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const panel = panelRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !panel) return;
    const { panel: size, viewport } = readBounds(panel);
    const next = clampPanelPosition(
      { x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY },
      size,
      viewport,
    );
    if (samePosition(next, drag.position)) return;
    drag.position = next;
    drag.moved = true;
    setDragPosition(next);
  };

  // Pointer up, cancel and lost capture all end here; the first one wins.
  const endDrag = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    // A plain click keeps the default top-right corner instead of pinning the panel there.
    if (drag.moved) save(drag.position);
    setDragPosition(null);
  };

  return {
    panelRef,
    panelStyle,
    dragging: dragPosition !== null,
    gripHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: endDrag,
      onDoubleClick: () => save(null),
    },
  };
}
