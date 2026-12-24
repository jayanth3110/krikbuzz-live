ALTER TABLE predictions ADD COLUMN actual_runs INTEGER CHECK(actual_runs>=0);
CREATE INDEX fan_history ON predictions(match_id,user_id,innings DESC,over_no DESC);
