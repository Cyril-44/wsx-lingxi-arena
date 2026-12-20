CREATE TABLE character_cards (
  p INTEGER PRIMARY KEY,
  alias TEXT NOT NULL,
  ability TEXT NOT NULL,
  image TEXT NOT NULL,
  revision INTEGER NOT NULL UNIQUE
);
