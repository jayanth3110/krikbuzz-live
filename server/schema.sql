CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY,email text UNIQUE,name text,hash text,role text DEFAULT 'fan');
CREATE TABLE IF NOT EXISTS matches(id text PRIMARY KEY,state jsonb);
CREATE TABLE IF NOT EXISTS balls(seq int PRIMARY KEY,innings int,ov int,body jsonb);
CREATE INDEX IF NOT EXISTS by_over ON balls(innings,ov);
CREATE TABLE IF NOT EXISTS picks(uid int REFERENCES users,innings int,ov int,bucket text,points int,void boolean DEFAULT false,PRIMARY KEY(uid,innings,ov));
CREATE TABLE IF NOT EXISTS chat(id serial PRIMARY KEY,uid int REFERENCES users,body text,ts bigint);
CREATE TABLE IF NOT EXISTS attempts(uid int,ts bigint);
CREATE TABLE IF NOT EXISTS jobs(seq int PRIMARY KEY REFERENCES balls,source text);
