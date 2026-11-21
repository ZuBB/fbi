import type { ScreenshotDetails } from '@/src/shared/protocol/control';

export type StreamFrame =
  | { ok: true; image: string; details: ScreenshotDetails }
  | { ok: false; error: string; details: ScreenshotDetails };

type VideoLike = Pick<
  HTMLVideoElement,
  'readyState' | 'videoWidth' | 'videoHeight' | 'clientWidth' | 'clientHeight'
>;

// HTMLMediaElement.HAVE_CURRENT_DATA: a frame is there to draw.
const HAVE_CURRENT_DATA = 2;
const IMAGE_TYPE = 'image/jpeg';
const IMAGE_QUALITY = 0.92;

const shownArea = (video: VideoLike): number =>
  video.clientWidth * video.clientHeight;

const sourceArea = (video: VideoLike): number =>
  video.videoWidth * video.videoHeight;

// The stream is the biggest video on the page with a frame to draw; an ad or
// a preview may sit beside it. Twitch's player can report a shown size of
// 0×0, so the source resolution breaks ties.
export const pickStreamVideo = <T extends VideoLike>(
  videos: readonly T[],
): T | null =>
  videos
    .filter(
      (video) => video.readyState >= HAVE_CURRENT_DATA && video.videoWidth > 0,
    )
    .toSorted(
      (left, right) =>
        shownArea(right) - shownArea(left) ||
        sourceArea(right) - sourceArea(left),
    )[0] ?? null;

const bufferedAhead = (video: HTMLVideoElement): number | null => {
  const { buffered } = video;
  if (buffered.length === 0) return null;
  return buffered.end(buffered.length - 1) - video.currentTime;
};

// Draws the stream's current frame at its own resolution, without the
// overlay or anything else on top. The details say what the page and the
// video were doing, so a black or stale frame can be explained later.
export function captureStreamFrame(doc: Document = document): StreamFrame {
  const videos = [...doc.querySelectorAll('video')];
  const page: ScreenshotDetails = {
    capturedAt: new Date().toISOString(),
    url: doc.location?.href ?? null,
    visibility: doc.visibilityState,
    focused: doc.hasFocus(),
    videos: videos.length,
  };
  const video = pickStreamVideo(videos);

  if (!video) {
    return {
      ok: false,
      error: 'No video with a frame on the page',
      details: {
        ...page,
        readyStates: videos.map((candidate) => candidate.readyState),
      },
    };
  }

  const details: ScreenshotDetails = {
    ...page,
    width: video.videoWidth,
    height: video.videoHeight,
    shownWidth: video.clientWidth,
    shownHeight: video.clientHeight,
    currentTime: video.currentTime,
    bufferedAhead: bufferedAhead(video),
    paused: video.paused,
    muted: video.muted,
    readyState: video.readyState,
  };
  const canvas = doc.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext('2d');

  if (!context) {
    return { ok: false, error: 'No 2D canvas to draw on', details };
  }

  try {
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return { ok: true, image: canvas.toDataURL(IMAGE_TYPE, IMAGE_QUALITY), details };
  } catch (error) {
    // A cross-origin stream taints the canvas, and reading it throws.
    return {
      ok: false,
      error: `Could not read the video frame: ${String(error)}`,
      details,
    };
  }
}
