ALTER TABLE request_logs
  ADD COLUMN provider VARCHAR(32) NULL AFTER model;
