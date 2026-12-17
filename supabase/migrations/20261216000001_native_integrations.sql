-- ============================================================================
-- Native Integrations Hub (Phase 1 + Phase 2-ready schema)
-- Zero-cost native webhooks (Slack, MS Teams, Discord, Google Chat, Custom/
-- Zapier/Make/n8n) + delivery logs + external sync columns for projects/todos.
-- Restricted to Owners & Admins on Premium (including 14-day free trial).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.org_integrations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider        text NOT NULL CHECK (
    provider IN (
      'slack',
      'ms_teams',
      'discord',
      'google_chat',
      'webhook',
      'github',
      'jira',
      'linear',
      'trello',
      'clickup',
      'asana',
      'gitlab'
    )
  ),
  category        text NOT NULL CHECK (
    category IN ('alerts', 'automation', 'project_management')
  ),
  display_name    text NOT NULL,
  enabled         boolean NOT NULL DEFAULT true,
  config          jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at  timestamptz,
  last_status     text CHECK (last_status IS NULL OR last_status IN ('ok', 'error', 'pending')),
  last_error      text,
  created_by      uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- One active row per named provider per org; multiple custom/Zapier webhooks allowed
CREATE UNIQUE INDEX IF NOT EXISTS idx_org_integrations_org_provider_unique
  ON public.org_integrations (organization_id, provider)
  WHERE provider <> 'webhook';

CREATE INDEX IF NOT EXISTS idx_org_integrations_org_id
  ON public.org_integrations (organization_id);

CREATE TABLE IF NOT EXISTS public.integration_delivery_logs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  integration_id   uuid NOT NULL REFERENCES public.org_integrations(id) ON DELETE CASCADE,
  event_type       text NOT NULL,
  status_code      integer,
  success          boolean NOT NULL,
  response_excerpt text,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_integration_delivery_logs_integration_created
  ON public.integration_delivery_logs (integration_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_integration_delivery_logs_org_created
  ON public.integration_delivery_logs (organization_id, created_at DESC);

-- Phase 2-ready deduplication columns on projects & todos
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_org_external_unique
  ON public.projects (organization_id, external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;

ALTER TABLE public.todos
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_id text;

-- todos has no organization_id; it is org-scoped through its project.
CREATE UNIQUE INDEX IF NOT EXISTS idx_todos_project_external_unique
  ON public.todos (project_id, external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;

-- Updated-at trigger for org_integrations
CREATE OR REPLACE FUNCTION public.org_integrations_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_org_integrations_updated_at ON public.org_integrations;
CREATE TRIGGER trg_org_integrations_updated_at
  BEFORE UPDATE ON public.org_integrations
  FOR EACH ROW
  EXECUTE FUNCTION public.org_integrations_touch_updated_at();

-- Row Level Security (Owner/Admin only, Premium orgs only)
ALTER TABLE public.org_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_delivery_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.org_integrations FROM anon;
REVOKE ALL ON public.integration_delivery_logs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_integrations TO authenticated;
GRANT SELECT ON public.integration_delivery_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.can_manage_org_integrations(p_org uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_premium_org(p_org)
    AND EXISTS (
      SELECT 1
      FROM public.owl_lens_me(p_org) me
      WHERE me.role IN ('Owner', 'Admin')
    );
$$;

REVOKE ALL ON FUNCTION public.can_manage_org_integrations(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_org_integrations(uuid) TO authenticated;

DROP POLICY IF EXISTS org_integrations_admin_all ON public.org_integrations;
CREATE POLICY org_integrations_admin_all ON public.org_integrations
  FOR ALL TO authenticated
  USING (public.can_manage_org_integrations(organization_id))
  WITH CHECK (public.can_manage_org_integrations(organization_id));

DROP POLICY IF EXISTS integration_delivery_logs_admin_read ON public.integration_delivery_logs;
CREATE POLICY integration_delivery_logs_admin_read ON public.integration_delivery_logs
  FOR SELECT TO authenticated
  USING (public.can_manage_org_integrations(organization_id));
