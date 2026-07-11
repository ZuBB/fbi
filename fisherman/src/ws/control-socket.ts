import { runtimeConfig } from '@/src/shared/config/runtime';
import type {
  ControlCommand,
  ControlEvent,
} from '@/src/shared/protocol/control';
import { BaseWebSocket } from '@/src/ws/base-websocket';

export class ControlSocket extends BaseWebSocket<ControlEvent, ControlCommand> {
  constructor(url = runtimeConfig.dashboard.socket.url) {
    super({
      name: 'control',
      url,
      maxQueueSize: runtimeConfig.dashboard.socket.maxQueueSize,
      reconnect: runtimeConfig.dashboard.socket.reconnect,
    });
  }

  sendCommand(command: ControlCommand) {
    return this.send(command);
  }

  protected parseIncoming(raw: string) {
    try {
      return JSON.parse(raw) as ControlEvent;
    } catch {
      return null;
    }
  }
}
