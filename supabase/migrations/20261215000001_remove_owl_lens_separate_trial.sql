-- ============================================================================
-- Remove leftover separate Owl Lens "quiet trial" state.
-- Owl Lens follows the organization's Premium plan (including its 14-day free
-- trial) via public.is_premium_org(org.id) and never runs a separate trial.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.owl_lens_run()
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  o       record;
  v_tz    text;
  v_local timestamp;
BEGIN
  FOR o IN
    SELECT org.id, org.settings
    FROM public.organizations org
    WHERE public.is_premium_org(org.id)
      AND EXISTS (SELECT 1 FROM public.block_records b
                   WHERE b.organization_id = org.id
                     AND b.business_date >= current_date - 30)
  LOOP
    BEGIN
      v_tz := CASE WHEN EXISTS (SELECT 1 FROM pg_timezone_names n WHERE n.name = o.settings ->> 'orgTimezone')
                   THEN o.settings ->> 'orgTimezone' ELSE 'UTC' END;
      v_local := now() AT TIME ZONE v_tz;

      PERFORM public.owl_lens_evaluate(o.id, v_local::date);
      IF v_local::time < time '02:00' THEN
        PERFORM public.owl_lens_evaluate(o.id, v_local::date - 1);
      END IF;

      INSERT INTO public.owl_lens_org_state (organization_id, last_run_at, last_error, last_error_at)
      VALUES (o.id, now(), NULL, NULL)
      ON CONFLICT (organization_id) DO UPDATE
        SET last_run_at = excluded.last_run_at, last_error = NULL, last_error_at = NULL;
    EXCEPTION WHEN others THEN
      INSERT INTO public.owl_lens_org_state (organization_id, last_error, last_error_at)
      VALUES (o.id, SQLERRM, now())
      ON CONFLICT (organization_id) DO UPDATE
        SET last_error = excluded.last_error, last_error_at = excluded.last_error_at;
    END;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.owl_lens_run() FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.owl_lens_end_trial(uuid);

ALTER TABLE public.owl_lens_org_state
  DROP COLUMN IF EXISTS trial_until;
