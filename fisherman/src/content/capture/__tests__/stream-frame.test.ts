// @ts-expect-error Bun runs this focused test; the extension does not ship Bun types.
import { describe, expect, test } from 'bun:test';

import { pickStreamVideo } from '../stream-frame';

const video = (
  name: string,
  readyState: number,
  shown: [number, number],
  videoWidth = 1920,
) => ({
  name,
  readyState,
  videoWidth,
  videoHeight: videoWidth === 0 ? 0 : 1080,
  clientWidth: shown[0],
  clientHeight: shown[1],
});

describe('pickStreamVideo', () => {
  test('takes the biggest video that has a frame', () => {
    expect(
      pickStreamVideo([
        video('ad', 4, [320, 180]),
        video('stream', 4, [1280, 720]),
        video('loading', 1, [1920, 1080]),
      ])?.name,
    ).toBe('stream');
  });

  test('falls back to the sharper source when nothing reports a shown size', () => {
    expect(
      pickStreamVideo([
        video('preview', 4, [0, 0], 640),
        video('stream', 4, [0, 0], 1920),
      ])?.name,
    ).toBe('stream');
  });

  test('skips a video that has no picture yet', () => {
    expect(pickStreamVideo([video('empty', 4, [1280, 720], 0)])).toBeNull();
  });

  test('finds nothing on a page without videos', () => {
    expect(pickStreamVideo([])).toBeNull();
  });
});
