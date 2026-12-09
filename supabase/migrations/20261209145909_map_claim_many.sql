BEGIN;

CREATE OR REPLACE FUNCTION public.map_claim_many(p_tz text, p_xs int[], p_ys int[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_profile  public.map_profiles%ROWTYPE;
  v_credits  record;
  v_claims   jsonb;
  v_cost     int;
  v_water    boolean;
  v_owned    boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  PERFORM public.map_check_tz(p_tz);
  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text, 0));

  SELECT * INTO v_profile FROM public.map_profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'terrain required';
  END IF;

  IF coalesce(cardinality(p_xs), 0) NOT BETWEEN 1 AND v_profile.width * v_profile.height
     OR cardinality(p_xs) IS DISTINCT FROM cardinality(p_ys) THEN
    RAISE EXCEPTION 'invalid selection';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_xs, p_ys) AS cell(x, y)
    WHERE x IS NULL OR y IS NULL OR x < 0 OR y < 0
      OR x >= v_profile.width OR y >= v_profile.height
  ) THEN
    RAISE EXCEPTION 'out of bounds';
  END IF;

  PERFORM public.map_apply_decay(v_uid, p_tz);
  WITH selected AS (
    SELECT DISTINCT x, y FROM unnest(p_xs, p_ys) AS cell(x, y)
  ), latest AS (
    SELECT DISTINCT ON (e.x, e.y) e.x, e.y, e.kind
    FROM public.map_events e
    JOIN selected s ON s.x = e.x AND s.y = e.y
    WHERE e.user_id = v_uid
    ORDER BY e.x, e.y, e.created_at DESC, e.id DESC
  ), candidates AS (
    SELECT s.x, s.y, latest.kind AS previous_kind,
           substr(v_profile.terrain, s.y * v_profile.width + s.x + 1, 1) AS terrain
    FROM selected s
    LEFT JOIN latest USING (x, y)
  ), claims AS (
    SELECT x, y, terrain, previous_kind,
           CASE WHEN previous_kind = 'lose' THEN 'restore' ELSE 'claim' END AS kind,
           CASE WHEN terrain = 'h' THEN 3 ELSE 1 END AS cost
    FROM candidates
  )
  SELECT jsonb_agg(jsonb_build_object('x', x, 'y', y, 'kind', kind, 'cost', cost)),
         sum(cost), bool_or(terrain = 'w'), bool_or(previous_kind IN ('claim', 'restore'))
    INTO v_claims, v_cost, v_water, v_owned
  FROM claims;

  IF v_water THEN
    RAISE EXCEPTION 'water';
  END IF;
  IF v_owned THEN
    RAISE EXCEPTION 'already owned';
  END IF;
  SELECT * INTO v_credits FROM public.map_credits(v_uid, p_tz, v_profile.started_at);
  IF v_credits.earned - v_credits.spent < v_cost THEN
    RAISE EXCEPTION 'not enough cells';
  END IF;

  INSERT INTO public.map_events (user_id, x, y, kind, cost)
  SELECT v_uid, x, y, kind, cost
  FROM jsonb_to_recordset(v_claims) AS cell(x smallint, y smallint, kind text, cost smallint)
  ORDER BY y, x;

  RETURN public.map_state(v_uid, p_tz);
END;
$$;

-- Single claims use the same validation, credit calculation and lock.
CREATE OR REPLACE FUNCTION public.map_claim(p_tz text, p_x int, p_y int)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.map_claim_many(p_tz, ARRAY[p_x], ARRAY[p_y]);
$$;

REVOKE ALL ON FUNCTION public.map_claim_many(text, int[], int[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.map_claim_many(text, int[], int[]) TO authenticated;

COMMIT;
