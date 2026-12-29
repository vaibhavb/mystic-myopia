-- Some roles only suit certain group sizes (for example, a full poem for 1-2 guests, one line of it for 3-6).
ALTER TABLE roles ADD COLUMN min_group INTEGER NOT NULL DEFAULT 1;
ALTER TABLE roles ADD COLUMN max_group INTEGER NOT NULL DEFAULT 6;
