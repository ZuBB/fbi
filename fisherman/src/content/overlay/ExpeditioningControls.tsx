import { useEffect, useState } from 'react';

import { getCountdownDisplay } from '@/src/content/overlay/countdown';
import { DRILL_ACTION_LABELS } from '@/src/content/overlay/drill-controls';
import {
  buildExpeditioningOptions,
  AUTO_EXPEDITION,
  DEFAULT_COUNT,
  EXPEDITION_CHOICES,
  EXPEDITIONING_DRILL_ID,
  GOAL_CHOICES,
  type ExpeditioningGoal,
  type ExpeditioningView,
} from '@/src/content/overlay/expeditioning';
import type { OverlayActions } from '@/src/content/overlay/overlay-actions';

type ExpeditioningControlsProps = {
  view: ExpeditioningView;
  playerId: string;
  connected: boolean;
  actions: OverlayActions;
};

// Ticks on its own so the rest of the panel re-renders only on bot events.
function Countdown({ until }: { until: string }) {
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  return <time>{getCountdownDisplay(until, nowMs).text}</time>;
}

// Expeditioning runs beside the blocking drill, so it has a block of its own:
// what to send and for how long, then its status and what it waits for. The
// pickers lock while a run is active; a run keeps the options it started with.
export function ExpeditioningControls({
  view,
  playerId,
  connected,
  actions,
}: ExpeditioningControlsProps) {
  const [expedition, setExpedition] = useState(AUTO_EXPEDITION);
  const [goal, setGoal] = useState<ExpeditioningGoal>('next-level');
  const [count, setCount] = useState(DEFAULT_COUNT);
  const action = view.action ?? 'stop';

  return (
    <>
      <div className="fisherman-row">
        <label className="fisherman-label" htmlFor="fisherman-expedition">Expedition</label>
        <select
          id="fisherman-expedition"
          value={expedition}
          disabled={view.active}
          onChange={(event) => setExpedition(event.target.value)}
        >
          {EXPEDITION_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>{choice.label}</option>
          ))}
        </select>
        <select
          aria-label="Run until"
          value={goal}
          disabled={view.active}
          onChange={(event) => setGoal(event.target.value as ExpeditioningGoal)}
        >
          {GOAL_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>{choice.label}</option>
          ))}
        </select>
        {goal === 'count' && (
          <input
            className="fisherman-count"
            type="number"
            min={1}
            step={1}
            aria-label="Expeditions to run"
            value={count}
            disabled={view.active}
            onChange={(event) => setCount(Number(event.target.value))}
          />
        )}
      </div>

      <div className="fisherman-row">
        <span className="fisherman-label" />
        <span className="fisherman-status" data-status={view.status}>{view.status}</span>
        <span className="fisherman-stage" title={view.detail ?? undefined}>{view.detail}</span>
        {view.until && <Countdown until={view.until} />}
        <button
          type="button"
          className="fisherman-drill-action"
          data-action={action}
          disabled={!connected || !view.action || (goal === 'count' && !(count >= 1))}
          onClick={() => {
            if (!view.action) return;
            actions.controlDrill(
              view.action,
              playerId,
              EXPEDITIONING_DRILL_ID,
              view.action === 'start'
                ? buildExpeditioningOptions(expedition, goal, count)
                : undefined,
            );
          }}
        >
          {DRILL_ACTION_LABELS[action]}
        </button>
      </div>
    </>
  );
}
