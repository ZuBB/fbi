import type { ControlCommand, ControlEvent } from '../../shared/protocol/control.js';

export type ControlEngineSnapshot = {
  state: 'idle' | 'running' | 'paused' | 'stopped';
  intensity: number;
  tick: number;
  lastScore: number;
};

export class ControlEngine {
  private snapshot: ControlEngineSnapshot = {
    state: 'idle',
    intensity: 50_000,
    tick: 0,
    lastScore: 0,
  };

  applyCommand(command: ControlCommand): ControlEvent[] {
    switch (command.type) {
      case 'chat.command':
        return [];
      case 'bot.start':
        this.snapshot.state = 'running';
        return [{ type: 'bot.log', level: 'info', message: 'Bot started' }];
      case 'bot.stop':
        this.snapshot.state = 'stopped';
        return [{ type: 'bot.log', level: 'info', message: 'Bot stopped' }];
      case 'bot.pause':
        this.snapshot.state = 'paused';
        return [{ type: 'bot.log', level: 'info', message: 'Bot paused' }];
      case 'bot.resume':
        this.snapshot.state = 'running';
        return [{ type: 'bot.log', level: 'info', message: 'Bot resumed' }];
      case 'bot.action':
        // TODO: what is that?
        if (command.action === 'set-intensity') {
          const nextIntensity = Number(
            (command.payload as { intensity?: unknown } | undefined)?.intensity,
          );

          if (Number.isFinite(nextIntensity) && nextIntensity > 0) {
            this.snapshot.intensity = Math.floor(nextIntensity);
            return [
              {
                type: 'bot.log',
                level: 'info',
                message: `Engine intensity set to ${this.snapshot.intensity}`,
              },
            ];
          }

          return [
            {
              type: 'bot.log',
              level: 'warn',
              message: 'Ignored set-intensity action with invalid payload',
            },
          ];
        }

        return [
          {
            type: 'bot.log',
            level: 'info',
            message: `Received action: ${command.action}`,
          },
        ];
    }

    return [];
  }

  tick(): ControlEvent | null {
    if (this.snapshot.state !== 'running') {
      return null;
    }

    this.snapshot.tick += 1;
    this.snapshot.lastScore = this.computeScore(this.snapshot.intensity);

    return {
      type: 'bot.state',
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
      type: 'bot.state',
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
      accumulator += Math.sqrt(index + 1) % 13;
    }

    return Number(accumulator.toFixed(2));
  }
}
