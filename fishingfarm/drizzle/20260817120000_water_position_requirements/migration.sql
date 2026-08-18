-- Columns are added idempotently by repairMessageSchedulerSchema so databases
-- whose Drizzle ledger was rebuilt can safely replay this migration.
SELECT 1;
