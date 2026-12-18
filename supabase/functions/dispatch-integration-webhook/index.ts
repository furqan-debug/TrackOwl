import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface WebhookEventPayload {
  event_type: "test.ping" | "owl_lens.flagged" | "shift.not_started" | "timesheet.summary";
  title: string;
  summary: string;
  severity?: "info" | "warning" | "critical";
  url?: string;
  fields?: Array<{ label: string; value: string }>;
  metadata?: Record<string, unknown>;
}

/** Reject non-HTTPS URLs and private/loopback hostnames (SSRF guard). */
function validateWebhookUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid webhook URL format.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Webhook URL must use HTTPS.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error("Webhook URL cannot point to a private or loopback network address.");
  }

  return parsed.toString();
}

async function signHmacSha256(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function formatProviderBody(provider: string, orgName: string, ev: WebhookEventPayload): Record<string, unknown> {
  const fields = ev.fields || [];
  const portalUrl = ev.url || "https://www.trackowl.io/dashboard/owl-lens";

  if (provider === "slack") {
    return {
      text: `[TrackOwl] ${ev.title} — ${ev.summary}`,
      blocks: [
        {
          type: "header",
          text: { type: "plain_text", text: ev.title, emoji: true },
        },
        {
          type: "section",
          text: { type: "mrkdwn", text: ev.summary },
        },
        ...(fields.length > 0
          ? [
              {
                type: "section",
                fields: fields.slice(0, 8).map((f) => ({
                  type: "mrkdwn",
                  text: `*${f.label}*\n${f.value}`,
                })),
              },
            ]
          : []),
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `TrackOwl · ${orgName} · <${portalUrl}|Open in TrackOwl>`,
            },
          ],
        },
      ],
    };
  }

  if (provider === "ms_teams") {
    return {
      type: "message",
      attachments: [
        {
          contentType: "application/vnd.microsoft.card.adaptive",
          contentUrl: null,
          content: {
            $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
            type: "AdaptiveCard",
            version: "1.4",
            body: [
              {
                type: "TextBlock",
                size: "Medium",
                weight: "Bolder",
                text: ev.title,
              },
              {
                type: "TextBlock",
                wrap: true,
                text: ev.summary,
              },
              ...(fields.length > 0
                ? [
                    {
                      type: "FactSet",
                      facts: fields.map((f) => ({ title: f.label, value: f.value })),
                    },
                  ]
                : []),
            ],
            actions: [
              {
                type: "Action.OpenUrl",
                title: "Open in TrackOwl",
                url: portalUrl,
              },
            ],
          },
        },
      ],
    };
  }

  if (provider === "discord") {
    const color =
      ev.severity === "critical" ? 0xd97706 : ev.severity === "warning" ? 0xf59e0b : 0x001b4d;
    return {
      username: "TrackOwl",
      embeds: [
        {
          title: ev.title,
          description: ev.summary,
          url: portalUrl,
          color,
          fields: fields.map((f) => ({ name: f.label, value: f.value, inline: true })),
          footer: { text: `TrackOwl · ${orgName}` },
          timestamp: new Date().toISOString(),
        },
      ],
    };
  }

  if (provider === "google_chat") {
    return {
      cardsV2: [
        {
          cardId: `trackowl-${Date.now()}`,
          card: {
            header: {
              title: ev.title,
              subtitle: `TrackOwl · ${orgName}`,
            },
            sections: [
              {
                widgets: [
                  { textParagraph: { text: ev.summary } },
                  ...fields.map((f) => ({
                    decoratedText: { topLabel: f.label, text: f.value },
                  })),
                  {
                    buttonList: {
                      buttons: [
                        {
                          text: "Open in TrackOwl",
                          onClick: { openLink: { url: portalUrl } },
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    };
  }

  // Default: Zapier / Make / n8n / Custom structured JSON webhook
  return {
    source: "trackowl",
    event: ev.event_type,
    organization: orgName,
    timestamp: new Date().toISOString(),
    data: {
      title: ev.title,
      summary: ev.summary,
      severity: ev.severity || "info",
      url: portalUrl,
      fields,
      ...(ev.metadata || {}),
    },
  };
}

function buildSamplePayload(
  sampleType: WebhookEventPayload["event_type"],
  orgName: string
): WebhookEventPayload {
  if (sampleType === "owl_lens.flagged") {
    return {
      event_type: "owl_lens.flagged",
      title: "Owl Lens Alert: Unusual Typing Speed",
      summary: `Sample alert for ${orgName}: A tracked session averaged 5.2× the 350 keys/min limit for 42 min with 18 clicks.`,
      severity: "critical",
      url: "https://www.trackowl.io/dashboard/owl-lens",
      fields: [
        { label: "Workspace", value: orgName },
        { label: "Severity", value: "Critical" },
        { label: "Rule", value: "Company typing limit (350 keys/min)" },
      ],
    };
  }
  if (sampleType === "shift.not_started") {
    return {
      event_type: "shift.not_started",
      title: "Workday Not Started",
      summary: `Sample alert for ${orgName}: 2 scheduled team members have not started tracking 30 minutes past shift start.`,
      severity: "warning",
      url: "https://www.trackowl.io/dashboard/owl-lens",
      fields: [
        { label: "Workspace", value: orgName },
        { label: "Category", value: "Shift adherence" },
      ],
    };
  }
  if (sampleType === "timesheet.summary") {
    return {
      event_type: "timesheet.summary",
      title: "Daily Timesheet Summary",
      summary: `Sample rollup for ${orgName}: 14 active members tracked 108h 40m across 9 projects today.`,
      severity: "info",
      url: "https://www.trackowl.io/dashboard/timesheets",
      fields: [
        { label: "Active members", value: "14" },
        { label: "Total tracked", value: "108h 40m" },
      ],
    };
  }
  return {
    event_type: "test.ping",
    title: "TrackOwl Connection Verified",
    summary: `Test notification from ${orgName}. Your integration is live and ready to receive TrackOwl alerts.`,
    severity: "info",
    url: "https://www.trackowl.io/dashboard/settings/integrations",
    fields: [
      { label: "Workspace", value: orgName },
      { label: "Status", value: "Connected" },
    ],
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json().catch(() => ({}));
    const {
      action = "test",
      organizationId,
      integrationId,
      event,
      sampleEventType = "test.ping",
    } = body as {
      action?: "test" | "event" | "process_outbox";
      organizationId?: string;
      integrationId?: string;
      event?: WebhookEventPayload;
      sampleEventType?: WebhookEventPayload["event_type"];
    };

    // Internal scheduled outbox processor (invoked by pg_cron via pg_net)
    if (action === "process_outbox") {
      const providedKey = req.headers.get("X-TrackOwl-Internal-Key") || "";
      const { data: cfgRow } = await supabase
        .from("integration_internal_config")
        .select("cron_secret")
        .eq("id", 1)
        .maybeSingle();

      if (!cfgRow?.cron_secret || providedKey !== cfgRow.cron_secret) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: pending } = await supabase
        .from("integration_event_outbox")
        .select("*")
        .is("processed_at", null)
        .lt("attempts", 3)
        .order("created_at", { ascending: true })
        .limit(25);

      let processed = 0;
      for (const row of pending || []) {
        const { data: org } = await supabase
          .from("organizations")
          .select("id, name, plan_type, subscription_status")
          .eq("id", row.organization_id)
          .maybeSingle();

        const isPremium =
          org &&
          (org.subscription_status === "Trial" ||
            (org.plan_type === "Premium" && org.subscription_status === "Active"));

        if (!isPremium) {
          await supabase
            .from("integration_event_outbox")
            .update({ processed_at: new Date().toISOString(), last_error: "Skipped: non-premium" })
            .eq("id", row.id);
          continue;
        }

        const { data: targets } = await supabase
          .from("org_integrations")
          .select("*")
          .eq("organization_id", row.organization_id)
          .eq("enabled", true)
          .in("provider", ["slack", "ms_teams", "discord", "google_chat", "webhook"]);

        const evPayload = row.payload as WebhookEventPayload;
        let anyError: string | null = null;

        for (const item of targets || []) {
          const cfg = (item.config || {}) as Record<string, unknown>;
          const subscribed = Array.isArray(cfg.events) ? (cfg.events as string[]) : [];
          if (subscribed.length > 0 && !subscribed.includes(evPayload.event_type)) continue;

          const rawUrl = String(cfg.webhook_url || "").trim();
          let statusCode: number | null = null;
          let success = false;
          let excerpt = "";

          try {
            const safeUrl = validateWebhookUrl(rawUrl);
            const bodyStr = JSON.stringify(formatProviderBody(item.provider, org.name, evPayload));
            const headers: Record<string, string> = {
              "Content-Type": "application/json",
              "User-Agent": "TrackOwl-Webhooks/1.0",
              "X-TrackOwl-Event": evPayload.event_type,
              "X-TrackOwl-Timestamp": new Date().toISOString(),
            };
            if (item.provider === "webhook" && typeof cfg.signing_secret === "string" && cfg.signing_secret) {
              headers["X-TrackOwl-Signature"] = `sha256=${await signHmacSha256(cfg.signing_secret, bodyStr)}`;
            }
            const resp = await fetch(safeUrl, { method: "POST", headers, body: bodyStr });
            statusCode = resp.status;
            success = resp.ok;
            excerpt = (await resp.text()).slice(0, 300);
          } catch (err) {
            success = false;
            excerpt = err instanceof Error ? err.message : "Delivery error";
          }

          if (!success) anyError = excerpt || `HTTP ${statusCode}`;

          await supabase.from("integration_delivery_logs").insert({
            organization_id: row.organization_id,
            integration_id: item.id,
            event_type: evPayload.event_type,
            status_code: statusCode,
            success,
            response_excerpt: excerpt,
          });
          await supabase
            .from("org_integrations")
            .update({
              last_synced_at: new Date().toISOString(),
              last_status: success ? "ok" : "error",
              last_error: success ? null : excerpt || `HTTP ${statusCode}`,
            })
            .eq("id", item.id);
        }

        await supabase
          .from("integration_event_outbox")
          .update({
            processed_at: new Date().toISOString(),
            attempts: (row.attempts || 0) + 1,
            last_error: anyError,
          })
          .eq("id", row.id);
        processed++;
      }

      return new Response(JSON.stringify({ ok: true, processed }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!organizationId) {
      return new Response(JSON.stringify({ error: "organizationId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify caller is Owner or Admin in this organization
    const { data: member } = await supabase
      .from("members")
      .select("id, role")
      .eq("organization_id", organizationId)
      .neq("status", "Deleted")
      .or(`auth_user_id.eq.${userData.user.id},email.ilike.${userData.user.email || ""}`)
      .limit(1)
      .maybeSingle();

    if (!member || !["Owner", "Admin"].includes(member.role)) {
      return new Response(JSON.stringify({ error: "Only Owners and Admins can dispatch integrations" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify Premium plan (including 14-day free trial)
    const { data: org } = await supabase
      .from("organizations")
      .select("id, name, plan_type, subscription_status")
      .eq("id", organizationId)
      .single();

    const isPremium =
      org &&
      (org.subscription_status === "Trial" ||
        (org.plan_type === "Premium" && org.subscription_status === "Active"));

    if (!isPremium) {
      return new Response(JSON.stringify({ error: "Integrations require the Premium plan" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Load target integration(s)
    let query = supabase
      .from("org_integrations")
      .select("*")
      .eq("organization_id", organizationId)
      .in("provider", ["slack", "ms_teams", "discord", "google_chat", "webhook"]);

    if (action === "test") {
      if (!integrationId) {
        return new Response(JSON.stringify({ error: "integrationId is required for test action" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      query = query.eq("id", integrationId);
    } else {
      query = query.eq("enabled", true);
    }

    const { data: integrations, error: intErr } = await query;
    if (intErr) throw intErr;

    const payload: WebhookEventPayload =
      action === "test"
        ? buildSamplePayload(sampleEventType, org.name)
        : event || {
            event_type: "owl_lens.flagged",
            title: "TrackOwl Alert",
            summary: "New activity needs attention in Owl Lens.",
          };

    const results: Array<{
      integrationId: string;
      provider: string;
      success: boolean;
      statusCode: number | null;
      error?: string;
    }> = [];

    for (const item of integrations || []) {
      const cfg = (item.config || {}) as Record<string, unknown>;
      const subscribedEvents = Array.isArray(cfg.events) ? (cfg.events as string[]) : [];

      if (
        action === "event" &&
        subscribedEvents.length > 0 &&
        !subscribedEvents.includes(payload.event_type)
      ) {
        continue;
      }

      const rawUrl = String(cfg.webhook_url || "").trim();
      let statusCode: number | null = null;
      let success = false;
      let excerpt = "";

      try {
        const safeUrl = validateWebhookUrl(rawUrl);
        const providerBody = formatProviderBody(item.provider, org.name, payload);
        const bodyStr = JSON.stringify(providerBody);

        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "User-Agent": "TrackOwl-Webhooks/1.0",
          "X-TrackOwl-Event": payload.event_type,
          "X-TrackOwl-Timestamp": new Date().toISOString(),
        };

        if (item.provider === "webhook" && typeof cfg.signing_secret === "string" && cfg.signing_secret) {
          const hex = await signHmacSha256(cfg.signing_secret, bodyStr);
          headers["X-TrackOwl-Signature"] = `sha256=${hex}`;
        }

        const resp = await fetch(safeUrl, {
          method: "POST",
          headers,
          body: bodyStr,
        });

        statusCode = resp.status;
        success = resp.ok;
        const text = await resp.text();
        excerpt = text.slice(0, 300);
      } catch (err) {
        success = false;
        excerpt = err instanceof Error ? err.message : "Failed to deliver webhook";
      }

      await supabase.from("integration_delivery_logs").insert({
        organization_id: organizationId,
        integration_id: item.id,
        event_type: payload.event_type,
        status_code: statusCode,
        success,
        response_excerpt: excerpt,
      });

      await supabase
        .from("org_integrations")
        .update({
          last_synced_at: new Date().toISOString(),
          last_status: success ? "ok" : "error",
          last_error: success ? null : excerpt || `HTTP ${statusCode}`,
        })
        .eq("id", item.id);

      results.push({
        integrationId: item.id,
        provider: item.provider,
        success,
        statusCode,
        ...(success ? {} : { error: excerpt || `HTTP ${statusCode}` }),
      });
    }

    return new Response(JSON.stringify({ ok: true, results }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Internal error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
