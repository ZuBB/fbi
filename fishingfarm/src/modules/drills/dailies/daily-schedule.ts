import { DailyTask, type PlayerWorld } from '../../world/world.types.js';
import { zonedTime, type CalendarDate } from './game-day.js';

// When a task becomes due on a game day. Each task has its own rule, so one
// can change without the others.
export type DailySchedule = (day: CalendarDate, world: PlayerWorld) => Date;

const LOCAL_TIME_ZONE = 'Europe/Warsaw';
const MORNING_HOUR = 10;

// For now every task waits for the same local hour.
const localMorning: DailySchedule = (day: CalendarDate): Date =>
  zonedTime(day, MORNING_HOUR, 0, LOCAL_TIME_ZONE);

export const DAILY_SCHEDULES: Record<DailyTask, DailySchedule> = {
  [DailyTask.Bonus]: localMorning,
  [DailyTask.Wish]: localMorning,
  [DailyTask.Quest]: localMorning,
};
