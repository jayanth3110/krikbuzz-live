ALTER TABLE games ADD COLUMN outcome TEXT CHECK(outcome IN ('IND','AUS','tie'));
ALTER TABLE games ADD COLUMN final_seq INTEGER;

-- A prediction can be accepted before the target innings exists.
CREATE TABLE future_picks (
 match_id TEXT NOT NULL REFERENCES matches(id), innings INTEGER NOT NULL CHECK(innings>0),
 over_no INTEGER NOT NULL CHECK(over_no BETWEEN 1 AND 5),
 user_id INTEGER NOT NULL REFERENCES users(id),
 bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
 accepted_ms INTEGER NOT NULL, result TEXT CHECK(result IN ('0-5','6-10','11+','void')),
 points INTEGER CHECK(points IN (0,3,10)), settled_seq INTEGER,
 PRIMARY KEY(match_id,innings,over_no,user_id)
) STRICT;
INSERT INTO future_picks SELECT *,NULL FROM predictions;
DROP TABLE predictions;
ALTER TABLE future_picks RENAME TO predictions;
