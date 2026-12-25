-- Verified scores are append-only. Keep the profile projections in the same
-- transaction as the score, including when importing an earlier SQLite backup.
CREATE TABLE profile_totals (
  player INTEGER NOT NULL REFERENCES players(id),
  power INTEGER NOT NULL,
  mode TEXT NOT NULL,
  year INTEGER NOT NULL,
  games INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  mvp INTEGER NOT NULL,
  gold INTEGER NOT NULL,
  silver INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  deaths INTEGER NOT NULL,
  assists INTEGER NOT NULL,
  damage INTEGER NOT NULL,
  feat INTEGER NOT NULL,
  PRIMARY KEY(player,power,mode,year)
) WITHOUT ROWID;
CREATE INDEX profile_power ON profile_totals(power,player);

-- A single orientation per opposing pair and Beijing calendar year. Draws
-- count for the most frequent opponent, but do not count as wins or losses.
CREATE TABLE rival_year (
  a INTEGER NOT NULL REFERENCES players(id),
  b INTEGER NOT NULL REFERENCES players(id),
  year INTEGER NOT NULL,
  games INTEGER NOT NULL,
  a_wins INTEGER NOT NULL,
  b_wins INTEGER NOT NULL,
  PRIMARY KEY(a,year,b),
  CHECK(a<b)
) WITHOUT ROWID;
CREATE INDEX rival_year_reverse ON rival_year(b,year,a);

INSERT INTO profile_totals
SELECT player,power,mode,CAST(strftime('%Y',played/1000,'unixepoch','+8 hours') AS INTEGER),
  count(*),sum(won),sum(mvp),sum(won AND mvp),sum(NOT won AND (mvp OR silver)),
  sum(kills),sum(deaths),sum(assists),sum(damage),max(feat)
FROM matches WHERE verified=1 GROUP BY 1,2,3,4;

INSERT INTO rival_year
SELECT m.player,n.player,CAST(strftime('%Y',m.played/1000,'unixepoch','+8 hours') AS INTEGER),
  count(*),sum(m.rank<n.rank),sum(n.rank<m.rank)
FROM matches m JOIN matches n ON m.uuid=n.uuid AND m.player<n.player
WHERE m.verified=1 AND n.verified=1 AND (m.team<>n.team OR m.mode IN ('solo','duel'))
GROUP BY 1,2,3;

CREATE TRIGGER profile_verified AFTER INSERT ON matches WHEN NEW.verified=1 BEGIN
  INSERT INTO profile_totals VALUES(
    NEW.player,NEW.power,NEW.mode,CAST(strftime('%Y',NEW.played/1000,'unixepoch','+8 hours') AS INTEGER),
    1,NEW.won,NEW.mvp,NEW.won AND NEW.mvp,NOT NEW.won AND (NEW.mvp OR NEW.silver),
    NEW.kills,NEW.deaths,NEW.assists,NEW.damage,NEW.feat)
  ON CONFLICT DO UPDATE SET games=games+1,wins=wins+excluded.wins,mvp=mvp+excluded.mvp,
    gold=gold+excluded.gold,silver=silver+excluded.silver,kills=kills+excluded.kills,
    deaths=deaths+excluded.deaths,assists=assists+excluded.assists,damage=damage+excluded.damage,
    feat=max(feat,excluded.feat);

  -- Only the second of the two scores can observe the first, regardless of import order.
  INSERT INTO rival_year SELECT min(NEW.player,player),max(NEW.player,player),
    CAST(strftime('%Y',NEW.played/1000,'unixepoch','+8 hours') AS INTEGER),1,
    CASE WHEN NEW.player<player THEN NEW.rank<rank ELSE rank<NEW.rank END,
    CASE WHEN NEW.player<player THEN NEW.rank>rank ELSE rank>NEW.rank END
  FROM matches WHERE uuid=NEW.uuid AND verified=1 AND player<>NEW.player
    AND (team<>NEW.team OR NEW.mode IN ('solo','duel'))
  ON CONFLICT DO UPDATE SET games=games+1,a_wins=a_wins+excluded.a_wins,b_wins=b_wins+excluded.b_wins;
END;

-- Leaderboards now use profile_power. Cover the opposing side of the rivalry
-- join without adding a second index write to each verified match.
DROP INDEX matches_power;
DROP INDEX matches_opponents;
CREATE INDEX matches_opponents ON matches(uuid,rank,team,player,power) WHERE verified=1;
