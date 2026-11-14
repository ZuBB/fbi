// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import { clampPanelPosition, parsePanelPosition } from '../panel-position';

const PANEL = { width: 360, height: 200 };
const VIEWPORT = { width: 1280, height: 720 };

describe('parsePanelPosition', () => {
  test('keeps a saved position', () => {
    expect(parsePanelPosition({ x: 40, y: 12.5 })).toEqual({ x: 40, y: 12.5 });
  });

  test('drops fields other than x and y', () => {
    expect(parsePanelPosition({ x: 1, y: 2, z: 3 })).toEqual({ x: 1, y: 2 });
  });

  test('falls back to the top-right corner for preferences saved without a position', () => {
    expect(parsePanelPosition(undefined)).toBeNull();
    expect(parsePanelPosition(null)).toBeNull();
  });

  test.each([
    ['a string', '40,12'],
    ['a number', 40],
    ['an array', [40, 12]],
    ['a missing axis', { x: 40 }],
    ['a string axis', { x: '40', y: 12 }],
    ['NaN', { x: Number.NaN, y: 12 }],
    ['Infinity', { x: 40, y: Number.POSITIVE_INFINITY }],
  ] as [string, unknown][])('rejects %s', (_label: string, value: unknown) => {
    expect(parsePanelPosition(value)).toBeNull();
  });
});

describe('clampPanelPosition', () => {
  test('leaves a position that fits unchanged', () => {
    expect(clampPanelPosition({ x: 100, y: 50 }, PANEL, VIEWPORT)).toEqual({ x: 100, y: 50 });
  });

  test('allows the panel to touch the right and bottom edges', () => {
    expect(clampPanelPosition({ x: 920, y: 520 }, PANEL, VIEWPORT)).toEqual({ x: 920, y: 520 });
  });

  test('pulls a panel past the right and bottom edges back inside', () => {
    expect(clampPanelPosition({ x: 2000, y: 900 }, PANEL, VIEWPORT)).toEqual({ x: 920, y: 520 });
  });

  test('pulls a panel past the left and top edges back inside', () => {
    expect(clampPanelPosition({ x: -30, y: -5 }, PANEL, VIEWPORT)).toEqual({ x: 0, y: 0 });
  });

  test('re-clamps a saved position after the window shrinks', () => {
    expect(
      clampPanelPosition({ x: 900, y: 500 }, PANEL, { width: 800, height: 600 }),
    ).toEqual({ x: 440, y: 400 });
  });

  test('pins a panel larger than the viewport to the top-left corner', () => {
    expect(
      clampPanelPosition({ x: 50, y: 50 }, PANEL, { width: 300, height: 150 }),
    ).toEqual({ x: 0, y: 0 });
  });
});
