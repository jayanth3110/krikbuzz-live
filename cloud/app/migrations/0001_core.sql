CREATE TABLE users (
 id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE CHECK(email=lower(trim(email))),
 name TEXT NOT NULL, digest TEXT NOT NULL, created_ms INTEGER NOT NULL,
 role TEXT NOT NULL DEFAULT 'fan' CHECK(role IN ('admin','fan'))
) STRICT;
CREATE UNIQUE INDEX one_owner ON users(role) WHERE role='admin';

CREATE TABLE matches (
 id TEXT PRIMARY KEY, teams TEXT NOT NULL CHECK(json_valid(teams))
) STRICT;
INSERT INTO matches VALUES ('demo','["AUS","IND"]');

-- The current game, score, cursor and deadline come from the last committed ball.
CREATE TABLE games (
 match_id TEXT NOT NULL REFERENCES matches(id), game INTEGER NOT NULL,
 roster TEXT NOT NULL CHECK(json_valid(roster)), PRIMARY KEY(match_id,game)
) STRICT;
CREATE TABLE innings (
 match_id TEXT NOT NULL, innings INTEGER NOT NULL, game INTEGER NOT NULL,
 team TEXT NOT NULL, target INTEGER NOT NULL,
 PRIMARY KEY(match_id,innings), FOREIGN KEY(match_id,game) REFERENCES games
) STRICT;
CREATE TABLE balls (
 match_id TEXT NOT NULL, seq INTEGER NOT NULL CHECK(seq>0), innings INTEGER NOT NULL,
 over_no INTEGER NOT NULL CHECK(over_no BETWEEN 1 AND 5),
 body TEXT NOT NULL CHECK(json_valid(body)), due_ms INTEGER NOT NULL,
 commentary TEXT, attempts INTEGER NOT NULL DEFAULT 0, retry_ms INTEGER,
 PRIMARY KEY(match_id,seq), FOREIGN KEY(match_id,innings) REFERENCES innings,
 CHECK(json_extract(body,'$.seq') IS seq AND json_extract(body,'$.score.seq') IS seq
 AND json_extract(body,'$.matchId') IS match_id AND json_extract(body,'$.innings') IS innings
 AND json_extract(body,'$.over') IS over_no)
) STRICT;
CREATE INDEX over_history ON balls(match_id,innings,over_no,seq);
