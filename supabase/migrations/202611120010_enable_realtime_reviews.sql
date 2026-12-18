-- =============================================================================
-- Migración: 202611120010_enable_realtime_reviews.sql
-- Descripción:
--   Agrega `public.reviews` a la publicación `supabase_realtime` para que el
--   panel de Encuestas Post-Test en web-panel se actualice en vivo sin F5.
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'reviews'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.reviews;
  END IF;
END $$;
