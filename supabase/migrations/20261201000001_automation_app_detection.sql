-- Migration: 20261201000001_automation_app_detection.sql
--
-- 1. Add `automation_app` column to `public.activity_samples` so the desktop
--    tracker can record detected auto-clickers, mouse jigglers, and macro
--    recorders even when they run in the background or system tray.
-- 2. Add `'automation_app'` to `owl_lens_highlights.kind` and restrict viewing
--    to Owners and Admins (same as `input_pattern`).
-- 3. Add an instant AFTER INSERT trigger on `activity_samples` that upserts a
--    `critical` Owl Lens highlight immediately whenever `automation_app` is set.

ALTER TABLE public.activity_samples
  ADD COLUMN IF NOT EXISTS automation_app text;

ALTER TABLE public.owl_lens_highlights
  DROP CONSTRAINT IF EXISTS owl_lens_highlights_kind_check;

ALTER TABLE public.owl_lens_highlights
  ADD CONSTRAINT owl_lens_highlights_kind_check CHECK (kind IN (
    'not_started', 'long_day', 'idle', 'low_input',
    'input_pattern', 'app_mix', 'focus', 'non_productive',
    'automation_app'
  ));

CREATE OR REPLACE FUNCTION public.owl_lens_can_view(p_org uuid, p_member uuid, p_kind text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_me   uuid;
  v_role text;
BEGIN
  SELECT me.member_id, me.role INTO v_me, v_role FROM public.owl_lens_me(p_org) me;
  IF v_me IS NULL THEN RETURN false; END IF;
  IF v_role IN ('Owner', 'Admin') THEN RETURN true; END IF;
  IF p_kind IN ('input_pattern', 'automation_app') THEN RETURN false; END IF;
  IF v_role = 'Viewer' THEN RETURN true; END IF;
  IF v_role = 'Manager' THEN
    RETURN p_member = v_me OR EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.member_id = p_member
        AND tm.team_id IN (
          SELECT t.id FROM public.teams t
          WHERE t.manager_id = v_me AND t.organization_id = p_org
          UNION
          SELECT tl.team_id FROM public.team_members tl
          WHERE tl.member_id = v_me AND tl.is_lead
        )
    );
  END IF;
  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.owl_lens_on_automation_sample()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_member_id uuid;
  v_org_id    uuid;
  v_tz        text;
  v_bdate     date;
  v_fg_app    text;
  v_detail    text;
  v_evidence  jsonb;
BEGIN
  IF NEW.automation_app IS NULL OR btrim(NEW.automation_app) = '' THEN
    RETURN NEW;
  END IF;

  SELECT s.user_id,
         s.organization_id,
         COALESCE(NULLIF(o.settings->>'orgTimezone', ''), 'UTC')
    INTO v_member_id, v_org_id, v_tz
    FROM public.sessions s
    JOIN public.organizations o ON o.id = s.organization_id
   WHERE s.id = NEW.session_id;

  IF v_member_id IS NULL OR v_org_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_bdate  := (NEW.recorded_at AT TIME ZONE v_tz)::date;
  v_fg_app := COALESCE(NULLIF(btrim(NEW.app_name), ''), 'Desktop');
  v_detail := 'Automation / auto-clicker app detected: ' || NEW.automation_app
              || ' (running while ' || v_fg_app || ' was in focus).';
  v_evidence := jsonb_build_object(
    'apps', NEW.automation_app,
    'app', NEW.automation_app,
    'foreground_app', v_fg_app,
    'clicks', COALESCE(NEW.mouse_clicks, 0),
    'keystrokes', COALESCE(NEW.key_presses, 0),
    'last_seen_at', NEW.recorded_at
  );

  INSERT INTO public.owl_lens_highlights (
    organization_id, member_id, business_date, kind, severity,
    detail, evidence, baseline_source, window_start, window_end,
    status, detected_at, updated_at
  )
  VALUES (
    v_org_id, v_member_id, v_bdate, 'automation_app', 'critical',
    v_detail, v_evidence, 'rule', NEW.recorded_at, NEW.recorded_at,
    'active', now(), now()
  )
  ON CONFLICT (organization_id, member_id, kind, business_date) DO UPDATE
  SET severity     = 'critical',
      detail       = EXCLUDED.detail,
      evidence     = EXCLUDED.evidence,
      window_start = LEAST(COALESCE(public.owl_lens_highlights.window_start, EXCLUDED.window_start), EXCLUDED.window_start),
      window_end   = GREATEST(COALESCE(public.owl_lens_highlights.window_end, EXCLUDED.window_end), EXCLUDED.window_end),
      status       = CASE
                       WHEN public.owl_lens_highlights.status IN ('acknowledged', 'dismissed', 'expected')
                         THEN public.owl_lens_highlights.status
                       ELSE 'active'
                     END,
      updated_at   = now();

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block activity_samples ingestion if highlight creation fails
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_owl_lens_automation_sample ON public.activity_samples;
CREATE TRIGGER trg_owl_lens_automation_sample
  AFTER INSERT ON public.activity_samples
  FOR EACH ROW
  WHEN (NEW.automation_app IS NOT NULL AND btrim(NEW.automation_app) <> '')
  EXECUTE FUNCTION public.owl_lens_on_automation_sample();
