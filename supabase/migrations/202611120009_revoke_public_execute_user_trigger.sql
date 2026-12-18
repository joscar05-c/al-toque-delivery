-- =============================================================================
-- Migración: 202611120009_revoke_public_execute_user_trigger.sql
-- Descripción:
--   Revoca el privilegio EXECUTE heredado de PUBLIC/anon/authenticated en la
--   función trigger SECURITY DEFINER `public.trg_fn_protect_user_sensitive_columns()`
--   para cerrar el aviso de seguridad `0028_anon_security_definer_function_executable`
--   de Supabase Advisors.
-- =============================================================================

BEGIN;

REVOKE ALL ON FUNCTION public.trg_fn_protect_user_sensitive_columns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_fn_protect_user_sensitive_columns() TO service_role;

COMMIT;
