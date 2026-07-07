type RateLimiterClock = {
  nowMs(): number;
  sleep(ms: number): Promise<void>;
};

const defaultClock: RateLimiterClock = {
  nowMs: Date.now,
  async sleep(ms: number) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  },
};

export class OutgoingMessageRateLimiter {
  private nextAvailableAtMs = 0;
  private previousTurn: Promise<void> = Promise.resolve();

  constructor(
    private readonly minIntervalMs: number,
    private readonly clock: RateLimiterClock = defaultClock,
  ) {}

  async waitForTurn() {
    const turn = this.previousTurn.then(() => this.waitForUnlockedTurn());

    this.previousTurn = turn.catch(() => {});

    await turn;
  }

  private async waitForUnlockedTurn() {
    const waitMs = Math.max(0, this.nextAvailableAtMs - this.clock.nowMs());

    if (waitMs > 0) {
      await this.clock.sleep(waitMs);
    }

    this.nextAvailableAtMs = this.clock.nowMs() + this.minIntervalMs;
  }
}
