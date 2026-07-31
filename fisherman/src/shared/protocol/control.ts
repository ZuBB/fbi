export type ControlCommand =
  | { type: 'chat.command'; command: string }
  | { type: 'bot.start' }
  | { type: 'bot.stop' }
  | { type: 'bot.pause' }
  | { type: 'bot.resume' }
  | { type: 'bot.action'; action: string; payload?: unknown };

export type ControlEvent =
  | {
      type: 'connection.state';
      state: 'connecting' | 'open' | 'closed' | 'error';
    }
  | { type: 'bot.state'; state: string; details?: unknown }
  | { type: 'bot.log'; level: 'info' | 'warn' | 'error'; message: string }
  | {
      type: 'scheduler.next-command';
      command: string | null;
      sendAt: string | null;
    };
