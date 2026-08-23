-- Trigram indexes for the catalogue search.
--
-- `ILIKE '%term%'` cannot use a B-tree index; pg_trgm turns those substring
-- searches into index scans, which is what keeps /search fast as the catalogue
-- grows. The extension ships with PostgreSQL (contrib) — no external code.
-- Installed into `public` explicitly: the operator classes below are then
-- reachable from any schema (the test suite runs in its own schema).
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE INDEX IF NOT EXISTS "Movie_title_trgm_idx"
  ON "Movie" USING gin ("title" public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Movie_originalTitle_trgm_idx"
  ON "Movie" USING gin ("originalTitle" public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Movie_description_trgm_idx"
  ON "Movie" USING gin ("description" public.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Genre_name_trgm_idx"
  ON "Genre" USING gin ("name" public.gin_trgm_ops);

-- Hot path: "continue watching" and the history list.
CREATE INDEX IF NOT EXISTS "WatchHistory_user_incomplete_idx"
  ON "WatchHistory" ("userId", "updatedAt" DESC)
  WHERE "completed" = false;

-- Dashboard aggregations scan by (type, createdAt); this covers the movie_view
-- rollup used for the timeline chart.
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_type_created_movie_idx"
  ON "AnalyticsEvent" ("type", "createdAt" DESC, "movieId");
