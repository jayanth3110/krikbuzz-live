-- One demo stream. SQLite's integer primary key indexes the sequence without a second write.
CREATE TABLE deliveries (
 match_id TEXT NOT NULL, seq INTEGER PRIMARY KEY CHECK(seq>0), innings INTEGER NOT NULL,
 over_no INTEGER NOT NULL CHECK(over_no BETWEEN 1 AND 5),
 body TEXT NOT NULL CHECK(json_valid(body)), due_ms INTEGER NOT NULL,
 commentary TEXT, attempts INTEGER NOT NULL DEFAULT 0, retry_ms INTEGER,
 FOREIGN KEY(match_id,innings) REFERENCES innings,
 CHECK(json_extract(body,'$.seq') IS seq AND json_extract(body,'$.score.seq') IS seq
 AND json_extract(body,'$.matchId') IS match_id AND json_extract(body,'$.innings') IS innings
 AND json_extract(body,'$.over') IS over_no)
) STRICT;
INSERT INTO deliveries SELECT * FROM balls;
DROP TABLE balls;
ALTER TABLE deliveries RENAME TO balls;
