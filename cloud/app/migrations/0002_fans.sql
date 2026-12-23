CREATE TABLE predictions (
 match_id TEXT NOT NULL, innings INTEGER NOT NULL,
 over_no INTEGER NOT NULL CHECK(over_no BETWEEN 1 AND 5),
 user_id INTEGER NOT NULL REFERENCES users(id),
 bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
 accepted_ms INTEGER NOT NULL, result TEXT CHECK(result IN ('0-5','6-10','11+','void')),
 points INTEGER CHECK(points IN (0,3,10)),
 PRIMARY KEY(match_id,innings,over_no,user_id),
 FOREIGN KEY(match_id,innings) REFERENCES innings
) STRICT;
CREATE TABLE chat (
 id INTEGER PRIMARY KEY, match_id TEXT NOT NULL REFERENCES matches(id),
 user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_ms INTEGER NOT NULL
) STRICT;
CREATE INDEX chat_history ON chat(match_id,id);
CREATE TABLE chat_attempts (
 user_id INTEGER NOT NULL REFERENCES users(id), submitted_ms INTEGER NOT NULL
) STRICT;
CREATE INDEX recent_attempts ON chat_attempts(user_id,submitted_ms);
