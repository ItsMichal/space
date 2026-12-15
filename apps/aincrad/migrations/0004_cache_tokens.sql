-- Prompt caching: tokens written to and read from the cache, billed at 1.25x and about 0.05-0.1x of the input price.
-- input_tokens stays the uncached remainder, as the API reports it.
ALTER TABLE ai_calls ADD COLUMN cache_write_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ai_calls ADD COLUMN cache_read_tokens INTEGER NOT NULL DEFAULT 0;
