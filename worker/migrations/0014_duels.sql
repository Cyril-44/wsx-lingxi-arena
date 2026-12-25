-- Store one orientation per pair. A zero result is a draw and never affects formal match stats.
CREATE TABLE duels (
  uuid TEXT PRIMARY KEY,
  played INTEGER NOT NULL,
  a INTEGER NOT NULL REFERENCES players(id),
  b INTEGER NOT NULL REFERENCES players(id),
  result INTEGER NOT NULL CHECK(result IN (-1,0,1)),
  CHECK(a<b)
);
CREATE INDEX duels_pair ON duels(a,b,played);
CREATE INDEX duels_reverse ON duels(b,a,played);
INSERT INTO duels(uuid,played,a,b,result)
SELECT m.uuid,m.played,m.player,n.player,
       CASE WHEN m.rank<n.rank THEN 1 WHEN m.rank>n.rank THEN -1 ELSE 0 END
FROM matches m JOIN matches n ON m.uuid=n.uuid AND m.player<n.player
WHERE m.mode='duel' AND n.mode='duel' AND m.verified=1 AND n.verified=1;
