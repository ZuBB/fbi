import { and, eq, gte, lte, or } from 'drizzle-orm';

import type {
  AppDatabase,
  ObservationsRepository,
} from '../../infra/db/index.js';
import {
  outgoingCommands,
  type ObservationRow,
} from '../../infra/db/schema.js';
import type { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';
import { commands } from '../../shared/protocol/commands/commands.js';

// Twitch timestamps and our clock may disagree by a little.
const CLOCK_SKEW_MS = 2_000;
// A command typed by hand shortly before ours can still be answered after it.
const HAND_TYPED_LOOKBACK_MS = 5_000;
// How close our own echo is to the moment we sent the same text.
const ECHO_WINDOW_MS = 2_000;
const COMMAND_PREFIX = /^!/u;
const WORD_SEPARATOR = /\s+/u;

const toIso = (timeMs: number): string => new Date(timeMs).toISOString();

const firstWord = (text: string): string =>
  text.trim().replace(COMMAND_PREFIX, '').split(WORD_SEPARATOR)[0] ?? '';

const COMMAND_WORDS = new Set(
  Object.values(commands)
    .flatMap((command): string[] =>
      [command.text, ...(command.aliases ?? [])].map((text): string =>
        firstWord(text).toLowerCase(),
      ),
    )
    .filter((word): boolean => word.length > 0),
);

const looksLikeGameCommand = (text: string): boolean =>
  COMMAND_WORDS.has(firstWord(text).toLowerCase());

export type ReplyMatch = {
  reply: ObservationRow;
  ambiguous: boolean;
};

export class ReplyMatcher {
  constructor(
    private readonly db: AppDatabase,
    private readonly observations: ObservationsRepository,
  ) {}

  findReply(
    playerId: string,
    definition: CommandDefinition,
    attemptAt: string,
  ): ReplyMatch | null {
    const types = Object.keys(definition.replies ?? {}) as BotsMessageType[];
    const attemptMs = Date.parse(attemptAt);
    const [reply] = this.observations.repliesSince({
      playerId,
      includeShared: definition.broadcastReply === true,
      types,
      occurredAfter: toIso(attemptMs - CLOCK_SKEW_MS),
      recordedAfter: attemptAt,
    });

    if (!reply) {
      return null;
    }

    return {
      reply,
      ambiguous: this.handTypedBefore(playerId, attemptMs, reply),
    };
  }

  private handTypedBefore(
    playerId: string,
    attemptMs: number,
    reply: ObservationRow,
  ): boolean {
    const typed = this.observations.playerMessagesBetween(
      playerId,
      toIso(attemptMs - HAND_TYPED_LOOKBACK_MS),
      reply.occurred_at,
    );

    return typed.some(
      (message): boolean =>
        looksLikeGameCommand(message.text) && !this.isOwnEcho(message),
    );
  }

  private isOwnEcho(message: ObservationRow): boolean {
    const typedMs = Date.parse(message.occurred_at);

    return (
      this.db
        .select({ id: outgoingCommands.id })
        .from(outgoingCommands)
        .where(
          and(
            eq(outgoingCommands.message, message.text),
            or(
              and(
                gte(outgoingCommands.sent_at, toIso(typedMs - ECHO_WINDOW_MS)),
                lte(outgoingCommands.sent_at, toIso(typedMs + ECHO_WINDOW_MS)),
              ),
              and(
                gte(
                  outgoingCommands.last_attempt_at,
                  toIso(typedMs - ECHO_WINDOW_MS),
                ),
                lte(
                  outgoingCommands.last_attempt_at,
                  toIso(typedMs + ECHO_WINDOW_MS),
                ),
              ),
            ),
          ),
        )
        .limit(1)
        .get() !== undefined
    );
  }
}
