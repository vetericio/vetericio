CREATE TABLE private.oricse_icp_rate_limits (
  document_id uuid NOT NULL,
  window_kind text NOT NULL CHECK (window_kind IN ('ten_minutes', 'day')),
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (document_id, window_kind, window_start)
);
ALTER TABLE private.oricse_icp_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.oricse_icp_rate_limits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.oricse_icp_rate_limit_allow(p_document_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, private, pg_temp
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_window timestamptz;
  v_count integer;
  v_kind text;
  v_seconds integer;
  v_max integer;
BEGIN
  IF p_document_id IS NULL THEN RETURN false; END IF;
  FOR v_kind, v_seconds, v_max IN
    SELECT kind, seconds, max_attempts FROM (VALUES ('ten_minutes',600,12),('day',86400,100)) AS limits(kind,seconds,max_attempts)
  LOOP
    v_window := to_timestamp(floor(extract(epoch FROM v_now) / v_seconds) * v_seconds);
    INSERT INTO private.oricse_icp_rate_limits(document_id,window_kind,window_start,attempts)
      VALUES (p_document_id,v_kind,v_window,1)
    ON CONFLICT (document_id,window_kind,window_start) DO UPDATE
      SET attempts = private.oricse_icp_rate_limits.attempts + 1
      WHERE private.oricse_icp_rate_limits.attempts < v_max
    RETURNING attempts INTO v_count;
    IF NOT FOUND THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.oricse_icp_rate_limit_allow(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.oricse_icp_rate_limit_allow(uuid) TO service_role;
