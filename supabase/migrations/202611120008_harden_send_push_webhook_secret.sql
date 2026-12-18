-- =============================================================================
-- Migración: 202611120008_harden_send_push_webhook_secret.sql
-- Descripción:
--   1. Genera y almacena un secreto aleatorio `push_webhook_secret` en
--      `vault.secrets` (sin exponer secretos en código ni en Git).
--   2. Crea la RPC `public.verify_push_webhook_secret(text)` restringida
--      exclusivamente a `service_role` para que la Edge Function `send-push`
--      valide el header `x-push-webhook-secret`.
--   3. Actualiza `public.trg_fn_dispatch_push_notification()` para adjuntar
--      `x-push-webhook-secret` en las llamadas `pg_net` hacia `send-push`.
-- =============================================================================

BEGIN;

-- 1. Crear secreto en Supabase Vault si aún no existe
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets WHERE name = 'push_webhook_secret'
  ) THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'push_webhook_secret',
      'Shared webhook secret authenticating pg_net push calls to send-push Edge Function'
    );
  END IF;
END $$;

-- 2. RPC privada (solo service_role) para verificar el secreto contra Vault
CREATE OR REPLACE FUNCTION public.verify_push_webhook_secret(p_candidate text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, extensions, pg_temp
AS $$
DECLARE
  v_expected text;
BEGIN
  IF p_candidate IS NULL OR length(btrim(p_candidate)) = 0 THEN
    RETURN false;
  END IF;

  SELECT decrypted_secret
    INTO v_expected
    FROM vault.decrypted_secrets
   WHERE name = 'push_webhook_secret'
   LIMIT 1;

  IF v_expected IS NULL OR length(v_expected) = 0 THEN
    RETURN false;
  END IF;

  RETURN extensions.digest(btrim(p_candidate), 'sha256')
       = extensions.digest(v_expected, 'sha256');
END;
$$;

REVOKE ALL ON FUNCTION public.verify_push_webhook_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_push_webhook_secret(text) TO service_role;

-- 3. Actualizar trigger de despacho push para incluir `x-push-webhook-secret`
CREATE OR REPLACE FUNCTION public.trg_fn_dispatch_push_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net, vault, pg_temp
AS $$
DECLARE
  v_secret text;
BEGIN
  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'push_webhook_secret'
   LIMIT 1;

  IF v_secret IS NULL OR length(v_secret) = 0 THEN
    RETURN NEW;
  END IF;

  PERFORM net.http_post(
    url := 'https://zevxgrjcoctpukbbiibn.supabase.co/functions/v1/send-push',
    body := jsonb_build_object('notification_id', NEW.id),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-webhook-secret', v_secret
    ),
    timeout_milliseconds := 5000
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_fn_dispatch_push_notification() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trg_fn_dispatch_push_notification() TO service_role;

COMMIT;
