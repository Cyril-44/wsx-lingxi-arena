-- NULL player identifies a suggestion recorded by the management console.
CREATE TABLE suggestions_next (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 player INTEGER REFERENCES players(id),
 category TEXT NOT NULL,
 title TEXT NOT NULL,
 content TEXT NOT NULL,
 mode TEXT NOT NULL,
 arena INTEGER NOT NULL,
 created INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'new'
);
INSERT INTO suggestions_next(id,player,category,title,content,mode,arena,created,status)
 SELECT id,player,category,title,content,mode,arena,created,status FROM suggestions;
DROP TABLE suggestions;
ALTER TABLE suggestions_next RENAME TO suggestions;
CREATE INDEX suggestions_created ON suggestions(created DESC);
CREATE INDEX suggestions_by_status ON suggestions(status,id DESC);
