-- voto D1 catalog: undo 14_create_job_run
DROP INDEX IF EXISTS idx_job_run_retry;
DROP TABLE IF EXISTS job_run;
