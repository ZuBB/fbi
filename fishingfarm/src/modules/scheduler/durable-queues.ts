import type { OutgoingCommandRow } from '../../infra/db/schema.js';
import type { MessageScheduler } from './message-scheduler.js';
import type { SchedulerMessageInput } from './scheduler.types.js';

const EMERGENCY_VALUE = 'emergency';
const URGENT_VALUE = 'urgent';
const PROBE_VALUE = 'probe';

export class DurableEmergencyQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, EMERGENCY_VALUE);
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.listLane(EMERGENCY_VALUE);
  }
}

export class DurableUrgentQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, URGENT_VALUE);
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.listLane(URGENT_VALUE);
  }
}

// Mute probes: test sends that pass a mute pause, and nothing else does.
export class DurableProbeQueue {
  constructor(private readonly scheduler: MessageScheduler) {}
  appendMessage(input: SchedulerMessageInput): string {
    return this.scheduler.enqueue(input, PROBE_VALUE);
  }
  list(): OutgoingCommandRow[] {
    return this.scheduler.listLane(PROBE_VALUE);
  }
}
