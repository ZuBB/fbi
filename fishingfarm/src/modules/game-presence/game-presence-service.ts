import { and, count, eq, gt, min } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { outgoingCommands } from '../../infra/db/schema.js';
import { isFishingBotName } from '../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../shared/protocol/chat.js';
import {
  commands,
  OthersCommands,
} from '../../shared/protocol/commands/others.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { GAME_OFFLINE_PAUSE } from '../scheduler/mute-pauses.js';
import {
  isGameSilent,
  StreamStatus,
  type UnansweredSends,
} from './game-silence.decision.js';

type GamePresenceOptions = {
  channel: string;
  db: AppDatabase;
  // Probes are recorded but not sent.
  dryRun: boolean;
  logger: Logger;
  now?: () => Date;
  // Called once the game answers again.
  onRecovered: () => void;
  // In order of preference for sending probes.
  playerIds: string[];
  readStreamStatus: () => Promise<StreamStatus>;
  scheduler: MessageScheduler;
};

export type GamePresenceService = ServiceLifecycle & {
  observe(event: MessageEventEnvelope): void;
  tick(): Promise<void>;
};

const TICK_MS = 10_000;
const STREAM_CHECK_MS = 60_000;
const PROBE_INTERVAL_MS = 300_000;
const PROBE_TTL_MS = 30_000;
const SENT_STATUS = 'sent';

// Pauses everyone while the game does not answer. The evidence is the game
// bot's silence after our sends; the stream status from Helix only shortens
// the wait. Any message from the game bot lifts the pause.
export const createGamePresenceService = (
  options: GamePresenceOptions,
): GamePresenceService => {
  const { db, logger, scheduler } = options;
  const now = options.now ?? ((): Date => new Date());
  // Sends before this are answered, or too old to say anything.
  let heardAt = now();
  let stream = StreamStatus.Unknown;
  let streamCheckedAt = 0;
  let probedAt = 0;
  // When the pause began, or when this process first saw it.
  let pausedAt: Date | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const isPaused = (): boolean =>
    scheduler
      .getPauseState()
      .some((pause): boolean => pause.reason === GAME_OFFLINE_PAUSE);

  const readUnanswered = (): UnansweredSends => {
    const row = db
      .select({ count: count(), since: min(outgoingCommands.sent_at) })
      .from(outgoingCommands)
      .where(
        and(
          eq(outgoingCommands.status, SENT_STATUS),
          gt(outgoingCommands.sent_at, heardAt.toISOString()),
        ),
      )
      .get();

    return {
      count: row?.count ?? 0,
      since: row?.since ? new Date(row.since) : null,
    };
  };

  // A player held by something else, such as a mute, could not send it.
  const probe = (): void => {
    const at = now();
    const playerId = options.playerIds.find((id): boolean =>
      scheduler
        .getPauseState(id)
        .every((pause): boolean => pause.reason === GAME_OFFLINE_PAUSE),
    );

    probedAt = at.getTime();

    if (!playerId) {
      logger.warn('No player is free to probe the game');
      return;
    }

    scheduler.probe.appendMessage({
      channel: options.channel,
      message: commands[OthersCommands.WEATHER].text,
      playerId,
      skipCommandSending: options.dryRun,
      expiresAt: new Date(at.getTime() + PROBE_TTL_MS),
    });
    logger.info('Probing the game', { playerId, stream });
  };

  const pause = (unanswered: UnansweredSends): void => {
    pausedAt = now();
    probedAt = pausedAt.getTime();
    scheduler.pauseAll(GAME_OFFLINE_PAUSE);
    logger.warn('The game is not answering; pausing everyone', {
      unanswered: unanswered.count,
      silentSince: unanswered.since?.toISOString(),
      stream,
    });
  };

  const recover = async (heard: Date): Promise<void> => {
    const pausedForMs = pausedAt ? heard.getTime() - pausedAt.getTime() : null;

    pausedAt = null;
    await scheduler.resume(GAME_OFFLINE_PAUSE);
    logger.info('The game answers again; resuming', { pausedForMs, stream });
    options.onRecovered();
  };

  const checkStream = async (): Promise<void> => {
    if (now().getTime() - streamCheckedAt < STREAM_CHECK_MS) return;

    streamCheckedAt = now().getTime();
    const previous = stream;
    stream = await options.readStreamStatus();

    if (stream === previous) return;

    logger.info(`Stream status: ${previous} -> ${stream}`);

    // No need to wait out the interval when the stream has just come back.
    if (previous === StreamStatus.Offline && stream === StreamStatus.Live) {
      probedAt = 0;
    }
  };

  const tick = async (): Promise<void> => {
    await checkStream();

    if (isPaused()) {
      // A pause left by an earlier process is probed at once.
      pausedAt ??= now();
      if (now().getTime() - probedAt >= PROBE_INTERVAL_MS) probe();
      return;
    }

    // Lifted from outside: count only what is sent from now on.
    if (pausedAt) {
      pausedAt = null;
      heardAt = now();
      return;
    }

    const unanswered = readUnanswered();

    if (isGameSilent(unanswered, stream, now())) pause(unanswered);
  };

  const safeTick = (): void => {
    void tick().catch((error: unknown): void => {
      logger.error('Game presence check failed', { error });
    });
  };

  return {
    tick,
    observe(event: MessageEventEnvelope): void {
      const heard = new Date(event.occuredAt);

      // A drained backlog says nothing about the game now.
      if (
        !isFishingBotName(event.transformedEvent.author) ||
        heard <= heardAt
      ) {
        return;
      }

      heardAt = heard;

      if (isPaused() && (!pausedAt || heard > pausedAt)) {
        void recover(heard).catch((error: unknown): void => {
          logger.error('Failed to resume after the game came back', { error });
        });
      }
    },
    async start(): Promise<void> {
      if (isPaused()) pausedAt = now();
      safeTick();
      timer = setInterval(safeTick, TICK_MS);
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
};
