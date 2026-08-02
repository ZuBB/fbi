import type {
  ControlCommand,
  ControlEvent,
} from '../../shared/protocol/control.js';

const IDLE_VALUE = 'idle';
const CHAT_COMMAND_VALUE = 'chat.command';
const BOT_START_VALUE = 'bot.start';
const RUNNING_VALUE = 'running';
const BOT_LOG_VALUE = 'bot.log';
const INFO_VALUE = 'info';
const BOT_STARTED_VALUE = 'Bot started';
const BOT_STOP_VALUE = 'bot.stop';
const STOPPED_VALUE = 'stopped';
const BOT_STOPPED_VALUE = 'Bot stopped';
const BOT_PAUSE_VALUE = 'bot.pause';
const PAUSED_VALUE = 'paused';
const BOT_PAUSED_VALUE = 'Bot paused';
const BOT_RESUME_VALUE = 'bot.resume';
const BOT_RESUMED_VALUE = 'Bot resumed';
const BOT_ACTION_VALUE = 'bot.action';
const SET_INTENSITY_VALUE = 'set-intensity';
const WARN_VALUE = 'warn';
const IGNORED_SET_INTENSITY_ACTION_WITH_INVALID_PAYLOAD_VALUE =
  'Ignored set-intensity action with invalid payload';
const BOT_STATE_VALUE = 'bot.state';
const DEFAULT_ENGINE_INTENSITY = 50_000;
const SCORE_MODULUS = 13;
const SCORE_DECIMAL_PLACES = 2;

export type ControlEngineSnapshot = {
  state: 'idle' | 'running' | 'paused' | 'stopped';
  intensity: number;
  tick: number;
  lastScore: number;
};

export class ControlEngine {
  private snapshot: ControlEngineSnapshot = {
    state: IDLE_VALUE,
    intensity: DEFAULT_ENGINE_INTENSITY,
    tick: 0,
    lastScore: 0,
  };

  applyCommand(command: ControlCommand): ControlEvent[] {
    switch (command.type) {
      case CHAT_COMMAND_VALUE:
        return [];
      case BOT_START_VALUE:
        this.snapshot.state = RUNNING_VALUE;
        return [
          {
            type: BOT_LOG_VALUE,
            level: INFO_VALUE,
            message: BOT_STARTED_VALUE,
          },
        ];
      case BOT_STOP_VALUE:
        this.snapshot.state = STOPPED_VALUE;
        return [
          {
            type: BOT_LOG_VALUE,
            level: INFO_VALUE,
            message: BOT_STOPPED_VALUE,
          },
        ];
      case BOT_PAUSE_VALUE:
        this.snapshot.state = PAUSED_VALUE;
        return [
          { type: BOT_LOG_VALUE, level: INFO_VALUE, message: BOT_PAUSED_VALUE },
        ];
      case BOT_RESUME_VALUE:
        this.snapshot.state = RUNNING_VALUE;
        return [
          {
            type: BOT_LOG_VALUE,
            level: INFO_VALUE,
            message: BOT_RESUMED_VALUE,
          },
        ];
      case BOT_ACTION_VALUE:
        // TODO: what is that?
        if (command.action === SET_INTENSITY_VALUE) {
          const nextIntensity = Number(
            (command.payload as { intensity?: unknown } | undefined)?.intensity,
          );

          if (Number.isFinite(nextIntensity) && nextIntensity > 0) {
            this.snapshot.intensity = Math.floor(nextIntensity);
            return [
              {
                type: BOT_LOG_VALUE,
                level: INFO_VALUE,
                message: `Engine intensity set to ${this.snapshot.intensity}`,
              },
            ];
          }

          return [
            {
              type: BOT_LOG_VALUE,
              level: WARN_VALUE,
              message: IGNORED_SET_INTENSITY_ACTION_WITH_INVALID_PAYLOAD_VALUE,
            },
          ];
        }

        return [
          {
            type: BOT_LOG_VALUE,
            level: INFO_VALUE,
            message: `Received action: ${command.action}`,
          },
        ];
    }

    return [];
  }

  tick(): ControlEvent | null {
    if (this.snapshot.state !== RUNNING_VALUE) {
      return null;
    }

    this.snapshot.tick += 1;
    this.snapshot.lastScore = this.computeScore(this.snapshot.intensity);

    return {
      type: BOT_STATE_VALUE,
      state: this.snapshot.state,
      details: {
        tick: this.snapshot.tick,
        lastScore: this.snapshot.lastScore,
        intensity: this.snapshot.intensity,
      },
    };
  }

  currentState(): ControlEvent {
    return {
      type: BOT_STATE_VALUE,
      state: this.snapshot.state,
      details: {
        tick: this.snapshot.tick,
        lastScore: this.snapshot.lastScore,
        intensity: this.snapshot.intensity,
      },
    };
  }

  private computeScore(intensity: number): number {
    let accumulator = 0;

    for (let index = 0; index < intensity; index += 1) {
      accumulator += Math.sqrt(index + 1) % SCORE_MODULUS;
    }

    return Number(accumulator.toFixed(SCORE_DECIMAL_PLACES));
  }
}
