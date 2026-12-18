-- ============================================================================
-- Automatic Outbound Webhook Dispatching (Owl Lens flags & missed shifts)
--
-- Queues new active Owl Lens highlights (critical/warning + not_started) into
-- public.integration_event_outbox for organizations that have an enabled alert
-- or automation webhook, then flushes the outbox every 5 minutes via pg_net
-- calling the dispatch-integration-webhook Edge Function.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.integration_internal_config (
  id           integer PRIMARY KEY CHECK (id = 1),
  cron_secret  text NOT NULL,
  function_url text NOT NULL DEFAULT 'https://lgmggbnaoyoapxqsfgzv.supabase.co/functions/v1/dispatch-integration-webhook',
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.integration_internal_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_internal_config FROM PUBLIC, anon, authenticated;

INSERT INTO public.integration_internal_config (id, cron_secret)
VALUES (1, encode(gen_random_bytes(24), 'hex'))
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.integration_event_outbox (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_type      text NOT NULL,
  payload         jsonb NOT NULL,
  attempts        integer NOT NULL DEFAULT 0,
  processed_at    timestamptz,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integration_event_outbox_pending
  ON public.integration_event_outbox (created_at ASC)
  WHERE processed_at IS NULL;

ALTER TABLE public.integration_event_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.integration_event_outbox FROM PUBLIC, anon, authenticated;

-- Enqueue new Owl Lens critical/warning/not_started highlights automatically
CREATE OR REPLACE FUNCTION public.enqueue_owl_lens_webhook_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_type text;
  v_member     text;
  v_title      text;
BEGIN
  IF NEW.status <> 'active' THEN
    RETURN NEW;
  END IF;

  IF NEW.kind = 'not_started' THEN
    v_event_type := 'shift.not_started';
  ELSIF NEW.severity IN ('critical', 'warning') THEN
    v_event_type := 'owl_lens.flagged';
  ELSE
    RETURN NEW;
  END IF;

  -- Skip if org has no enabled alert/webhook integrations
  IF NOT EXISTS (
    SELECT 1
    FROM public.org_integrations oi
    WHERE oi.organization_id = NEW.organization_id
      AND oi.enabled = true
      AND oi.provider IN ('slack', 'ms_teams', 'discord', 'google_chat', 'webhook')
  ) THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(full_name, email, 'Team member')
    INTO v_member
    FROM public.members
   WHERE id = NEW.member_id;

  v_title := CASE
    WHEN NEW.kind = 'not_started' THEN 'Workday Not Started: ' || coalesce(v_member, 'Team member')
    ELSE 'Owl Lens ' || initcap(NEW.severity) || ': ' || coalesce(v_member, 'Team member')
  END;

  INSERT INTO public.integration_event_outbox (organization_id, event_type, payload)
  VALUES (
    NEW.organization_id,
    v_event_type,
    jsonb_build_object(
      'event_type', v_event_type,
      'title', v_title,
      'summary', coalesce(NEW.detail, 'Activity flagged in Owl Lens.'),
      'severity', NEW.severity,
      'url', 'https://www.trackowl.io/dashboard/owl-lens',
      'fields', jsonb_build_array(
        jsonb_build_object('label', 'Member', 'value', coalesce(v_member, 'Unknown')),
        jsonb_build_object('label', 'Date', 'value', NEW.business_date::text),
        jsonb_build_object('label', 'Severity', 'value', initcap(NEW.severity))
      )
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_owl_lens_enqueue_webhook ON public.owl_lens_highlights;
CREATE TRIGGER trg_owl_lens_enqueue_webhook
  AFTER INSERT ON public.owl_lens_highlights
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_owl_lens_webhook_event();

-- Flush pending outbox rows via pg_net -> dispatch-integration-webhook
CREATE OR REPLACE FUNCTION public.flush_integration_event_outbox()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg record;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.integration_event_outbox
    WHERE processed_at IS NULL AND attempts < 3
  ) THEN
    RETURN;
  END IF;

  SELECT cron_secret, function_url INTO v_cfg
  FROM public.integration_internal_config
  WHERE id = 1;

  IF v_cfg.cron_secret IS NULL THEN
    RETURN;
  END IF;

  PERFORM net.http_post(
    url := v_cfg.function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-TrackOwl-Internal-Key', v_cfg.cron_secret
    ),
    body := jsonb_build_object('action', 'process_outbox')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.flush_integration_event_outbox() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule(
  'integrations_outbox_every_5_minutes',
  '*/5 * * * *',
  'SELECT public.flush_integration_event_outbox();'
);
