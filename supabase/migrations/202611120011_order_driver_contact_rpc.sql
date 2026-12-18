-- =============================================================================
-- Migración: 202611120011_order_driver_contact_rpc.sql
-- Descripción:
--   Expone una RPC segura `public.get_order_driver_contact(p_order_id uuid)`
--   para que el cliente vea el nombre y teléfono de su repartidor asignado
--   únicamente mientras el pedido está activo (`accepted`, `preparing`,
--   `ready`, `picked_up`), preservando la privacidad una vez entregado o
--   cancelado.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_order_driver_contact(p_order_id uuid)
RETURNS TABLE (
  driver_id text,
  driver_name text,
  driver_phone text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid text := auth.jwt() ->> 'sub';
BEGIN
  IF v_uid IS NULL OR p_order_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    d.id::text AS driver_id,
    NULLIF(btrim(d.name), '')::text AS driver_name,
    NULLIF(btrim(d.phone), '')::text AS driver_phone
  FROM public.orders o
  JOIN public.users d ON d.id = o.driver_id
  WHERE o.id = p_order_id
    AND o.driver_id IS NOT NULL
    AND o.status IN ('accepted', 'preparing', 'ready', 'picked_up')
    AND (o.client_id = v_uid OR (SELECT public.is_admin()))
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.get_order_driver_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_driver_contact(uuid) TO authenticated, service_role;

COMMIT;
