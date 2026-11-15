// The panel's top-left corner, in viewport pixels.
export type PanelPosition = {
  x: number;
  y: number;
};

export type PanelSize = {
  width: number;
  height: number;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

// A panel larger than the viewport sticks to the top-left edge, so its header stays reachable.
function clampAxis(value: number, max: number): number {
  return Math.max(0, Math.min(value, max));
}

// Older saved preferences have no position and a malformed one is dropped:
// both leave the panel in its default top-right corner.
export function parsePanelPosition(value: unknown): PanelPosition | null {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as Partial<Record<'x' | 'y', unknown>>;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return null;
  return { x, y };
}

// Keeps the whole panel inside the viewport.
export function clampPanelPosition(
  position: PanelPosition,
  panel: PanelSize,
  viewport: PanelSize,
): PanelPosition {
  return {
    x: clampAxis(position.x, viewport.width - panel.width),
    y: clampAxis(position.y, viewport.height - panel.height),
  };
}
