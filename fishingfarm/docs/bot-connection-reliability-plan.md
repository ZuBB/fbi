# Bot Connection-Reliability Plan

## Summary

Update `fishingfarm` to consume the repaired transport and replace its boolean connection model with transport-backed readiness, single-flight recovery, connection-aware sending, explicit uncertain-delivery handling, and structured diagnostics.

Each finding is implemented, tested, built, and committed independently. Commit bodies document the problem, operational impact, cause, change, compatibility, and tests.

## Ordered implementation

1. Commit the investigation and this plan.
2. Pin `@tmi.js/chat` to repaired transport commit `39d37ea` and regenerate `bun.lock`.
3. Introduce injectable chatter dependencies and a deterministic fake transport.
4. Replace `ircConnected` with explicit application readiness derived from transport state and generation.
5. Make recovery single-flight and prefer transport reconnect before replacing the client.
6. Use one non-extending 60-second recovery deadline.
7. Treat typed send failures as connection-health evidence and pause claims while degraded.
8. Persist ambiguous sends as `delivery_unknown` and require explicit administrative requeue.
9. Make sender attempts safe across client and generation replacement.
10. Add structured lifecycle, error, keepalive, and runtime timer-gap diagnostics.
11. Remove obsolete recovery machinery and document final operations.

## Compatibility and persistence

- Production callers of `createChatterService` remain unchanged; test dependencies are optional.
- Existing outgoing rows require no destructive migration because status is stored as text.
- `delivery_unknown` is never selected by automatic claim queries.
- Transient failures recover automatically; ambiguous sends do not retry automatically.
- The transport remains pinned to an immutable Git commit.

## Verification and commits

For every implementation item:

1. Add a focused failing test and confirm the expected failure.
2. Implement only that item.
3. Run `bun test`, `bun run typecheck`, and `bun run build`.
4. Run `git diff --check` and exclude unrelated workspace changes.
5. Commit with detailed `Problem`, `Impact`, `Cause`, `Change`, `Compatibility`, and `Tests` sections.

Final acceptance covers initial readiness gating, half-open detection, single-flight recovery, a non-extending deadline, stale-generation isolation, definite versus ambiguous failures, explicit uncertain-delivery requeue, suspension diagnostics, and the overnight failure pattern.

## Implemented result

The bot now consumes transport commit `39d37ea`, derives readiness from transport state and expected-channel membership, coalesces recovery, enforces one 60-second episode deadline, uses typed send failures as health evidence, holds ambiguous delivery, protects sender generations, and emits structured lifecycle and suspension diagnostics.
