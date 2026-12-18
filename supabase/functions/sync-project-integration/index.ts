import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Phase 2 native integrations: pull projects and open tasks from GitHub,
 * Jira Cloud, Linear, Trello, ClickUp, Asana and GitLab into TrackOwl's
 * `projects` and `todos` tables.
 *
 * actions:
 *   connect — validate credentials against the provider, then store them
 *             in org_integrations.secrets (never readable by clients)
 *   sync    — fetch and import; re-running never creates duplicates
 *
 * Items closed at the source are marked Done in TrackOwl on the next sync.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Provider = "github" | "jira" | "linear" | "trello" | "clickup" | "asana" | "gitlab";
type TodoStatus = "Todo" | "In Progress" | "Done";

const PROVIDERS: Provider[] = ["github", "jira", "linear", "trello", "clickup", "asana", "gitlab"];

const DISPLAY_NAMES: Record<Provider, string> = {
  github: "GitHub",
  jira: "Jira Cloud",
  linear: "Linear",
  trello: "Trello",
  clickup: "ClickUp",
  asana: "Asana",
  gitlab: "GitLab",
};

const PROJECT_COLORS: Record<Provider, string> = {
  github: "#24292f",
  jira: "#0052cc",
  linear: "#5e6ad2",
  trello: "#0079bf",
  clickup: "#7b68ee",
  asana: "#f06a6a",
  gitlab: "#fc6d26",
};

const MAX_PROJECTS = 25;
const MAX_TASKS_PER_PROJECT = 100;
const MAX_DESC = 2000;

interface ExtProject {
  externalId: string;
  name: string;
  description: string | null;
}

interface ExtTask {
  externalId: string;
  projectExternalId: string;
  title: string;
  description: string | null;
  status: TodoStatus;
  dueDate: string | null; // YYYY-MM-DD
}

interface FetchResult {
  projects: ExtProject[];
  tasks: ExtTask[];
}

type Secrets = Record<string, string>;
type Config = Record<string, unknown>;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function clip(text: unknown, max = MAX_DESC): string | null {
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function toDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const d = typeof value === "number" || /^\d+$/.test(String(value))
    ? new Date(Number(value))
    : new Date(String(value));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Reject non-HTTPS and private/loopback hosts for user-supplied base URLs. */
function safeBaseUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new HttpError(400, "Invalid URL.");
  }
  if (u.protocol !== "https:") throw new HttpError(400, "URL must use HTTPS.");
  const h = u.hostname.toLowerCase();
  if (
    h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]" ||
    h.endsWith(".local") || h.endsWith(".internal") ||
    /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    throw new HttpError(400, "URL cannot point to a private or loopback address.");
  }
  return `${u.protocol}//${u.host}`;
}

async function getJson<T>(url: string, init: RequestInit, label: string): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    if (res.status === 401 || res.status === 403) {
      throw new HttpError(400, `${label} rejected the credentials (HTTP ${res.status}). Check the token and its permissions.`);
    }
    throw new HttpError(502, `${label} returned HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

function need(secrets: Secrets, key: string, label: string): string {
  const v = (secrets[key] || "").trim();
  if (!v) throw new HttpError(400, `${label} is required.`);
  return v;
}

// ---------------------------------------------------------------- providers

const adapters: Record<Provider, {
  validate: (s: Secrets, c: Config) => Promise<string>;
  fetch: (s: Secrets, c: Config) => Promise<FetchResult>;
}> = {
  // ---------------------------------------------------------- GitHub
  github: {
    async validate(s) {
      const token = need(s, "token", "Personal access token");
      const me = await getJson<{ login: string }>("https://api.github.com/user", {
        headers: ghHeaders(token),
      }, "GitHub");
      return me.login;
    },
    async fetch(s, c) {
      const token = need(s, "token", "Personal access token");
      const owner = String(c.owner || "").trim();
      const headers = ghHeaders(token);

      type Repo = { id: number; full_name: string; name: string; description: string | null; archived: boolean; has_issues: boolean };
      let repos: Repo[];
      if (owner) {
        try {
          repos = await getJson<Repo[]>(`https://api.github.com/orgs/${encodeURIComponent(owner)}/repos?per_page=100&sort=pushed`, { headers }, "GitHub");
        } catch {
          repos = await getJson<Repo[]>(`https://api.github.com/users/${encodeURIComponent(owner)}/repos?per_page=100&sort=pushed`, { headers }, "GitHub");
        }
      } else {
        repos = await getJson<Repo[]>("https://api.github.com/user/repos?per_page=100&sort=pushed&affiliation=owner,organization_member", { headers }, "GitHub");
      }

      const picked = repos.filter((r) => !r.archived && r.has_issues).slice(0, MAX_PROJECTS);
      const projects: ExtProject[] = picked.map((r) => ({
        externalId: String(r.id),
        name: r.full_name,
        description: clip(r.description),
      }));

      const tasks: ExtTask[] = [];
      for (const r of picked) {
        type Issue = { id: number; number: number; title: string; body: string | null; pull_request?: unknown; assignee: unknown; milestone: { due_on: string | null } | null };
        let issues: Issue[] = [];
        try {
          // Search API excludes PRs server-side so PR-heavy repos still return real issues.
          const q = encodeURIComponent(`repo:${r.full_name} is:issue is:open`);
          const searchRes = await getJson<{ items: Issue[] }>(
            `https://api.github.com/search/issues?q=${q}&per_page=${MAX_TASKS_PER_PROJECT}`,
            { headers },
            "GitHub",
          );
          issues = searchRes.items || [];
        } catch {
          issues = await getJson<Issue[]>(`https://api.github.com/repos/${r.full_name}/issues?state=open&per_page=${MAX_TASKS_PER_PROJECT}`, { headers }, "GitHub");
        }
        for (const i of issues) {
          if (i.pull_request) continue;
          tasks.push({
            externalId: String(i.id),
            projectExternalId: String(r.id),
            title: `#${i.number} ${i.title}`,
            description: clip(i.body),
            status: i.assignee ? "In Progress" : "Todo",
            dueDate: toDate(i.milestone?.due_on),
          });
        }
      }
      return { projects, tasks };
    },
  },

  // ---------------------------------------------------------- Jira Cloud
  jira: {
    async validate(s, c) {
      const { base, headers } = jiraAuth(s, c);
      const me = await getJson<{ displayName: string }>(`${base}/rest/api/3/myself`, { headers }, "Jira");
      return me.displayName;
    },
    async fetch(s, c) {
      const { base, headers } = jiraAuth(s, c);
      type JProject = { id: string; key: string; name: string; description?: string };
      const page = await getJson<{ values: JProject[] }>(`${base}/rest/api/3/project/search?maxResults=${MAX_PROJECTS}&orderBy=lastIssueUpdatedTime`, { headers }, "Jira");
      const jProjects = page.values || [];

      const projects: ExtProject[] = jProjects.map((p) => ({
        externalId: p.id,
        name: `${p.name} (${p.key})`,
        description: clip(p.description),
      }));

      const tasks: ExtTask[] = [];
      for (const p of jProjects) {
        const jql = encodeURIComponent(`project = "${p.key}" AND statusCategory != Done ORDER BY updated DESC`);
        type JIssue = { id: string; key: string; fields: { summary: string; duedate: string | null; status: { statusCategory: { key: string } } } };
        const res = await getJson<{ issues: JIssue[] }>(
          `${base}/rest/api/3/search/jql?jql=${jql}&maxResults=${MAX_TASKS_PER_PROJECT}&fields=summary,duedate,status`,
          { headers },
          "Jira",
        );
        for (const i of res.issues || []) {
          const cat = i.fields.status?.statusCategory?.key;
          tasks.push({
            externalId: i.id,
            projectExternalId: p.id,
            title: `${i.key} ${i.fields.summary}`,
            description: null,
            status: cat === "indeterminate" ? "In Progress" : cat === "done" ? "Done" : "Todo",
            dueDate: toDate(i.fields.duedate),
          });
        }
      }
      return { projects, tasks };
    },
  },

  // ---------------------------------------------------------- Linear (teams → projects)
  linear: {
    async validate(s) {
      const data = await linearQuery<{ viewer: { name: string } }>(s, "query { viewer { name } }");
      return data.viewer.name;
    },
    async fetch(s) {
      type Team = { id: string; name: string; key: string; description: string | null };
      const teamsData = await linearQuery<{ teams: { nodes: Team[] } }>(s, `query { teams(first: ${MAX_PROJECTS}) { nodes { id name key description } } }`);
      const teams = teamsData.teams.nodes;

      const projects: ExtProject[] = teams.map((t) => ({
        externalId: t.id,
        name: `${t.name} (${t.key})`,
        description: clip(t.description),
      }));

      const tasks: ExtTask[] = [];
      for (const t of teams) {
        type LIssue = { id: string; identifier: string; title: string; description: string | null; dueDate: string | null; state: { type: string } };
        const data = await linearQuery<{ issues: { nodes: LIssue[] } }>(
          s,
          `query($teamId: ID!) {
            issues(first: ${MAX_TASKS_PER_PROJECT}, filter: { team: { id: { eq: $teamId } }, state: { type: { nin: ["completed", "canceled"] } } }) {
              nodes { id identifier title description dueDate state { type } }
            }
          }`,
          { teamId: t.id },
        );
        for (const i of data.issues.nodes) {
          tasks.push({
            externalId: i.id,
            projectExternalId: t.id,
            title: `${i.identifier} ${i.title}`,
            description: clip(i.description),
            status: i.state?.type === "started" ? "In Progress" : "Todo",
            dueDate: toDate(i.dueDate),
          });
        }
      }
      return { projects, tasks };
    },
  },

  // ---------------------------------------------------------- Trello (boards → projects)
  trello: {
    async validate(s) {
      const me = await getJson<{ fullName: string; username: string }>(`https://api.trello.com/1/members/me?${trelloAuth(s)}`, {}, "Trello");
      return me.fullName || me.username;
    },
    async fetch(s) {
      const auth = trelloAuth(s);
      type Board = { id: string; name: string; desc: string };
      const boards = (await getJson<Board[]>(`https://api.trello.com/1/members/me/boards?filter=open&fields=name,desc&${auth}`, {}, "Trello")).slice(0, MAX_PROJECTS);

      const projects: ExtProject[] = boards.map((b) => ({
        externalId: b.id,
        name: b.name,
        description: clip(b.desc),
      }));

      const tasks: ExtTask[] = [];
      for (const b of boards) {
        type List = { id: string; name: string };
        type Card = { id: string; name: string; desc: string; due: string | null; idList: string; dueComplete: boolean };
        const [lists, cards] = await Promise.all([
          getJson<List[]>(`https://api.trello.com/1/boards/${b.id}/lists?filter=open&fields=name&${auth}`, {}, "Trello"),
          getJson<Card[]>(`https://api.trello.com/1/boards/${b.id}/cards/open?fields=name,desc,due,idList,dueComplete&${auth}`, {}, "Trello"),
        ]);
        const listName = new Map(lists.map((l) => [l.id, l.name.toLowerCase()]));
        for (const card of cards.slice(0, MAX_TASKS_PER_PROJECT)) {
          const ln = listName.get(card.idList) || "";
          const status: TodoStatus = card.dueComplete || /\b(done|complete|completed|shipped)\b/.test(ln)
            ? "Done"
            : /(doing|progress|review|wip)/.test(ln) ? "In Progress" : "Todo";
          tasks.push({
            externalId: card.id,
            projectExternalId: b.id,
            title: card.name,
            description: clip(card.desc),
            status,
            dueDate: toDate(card.due),
          });
        }
      }
      return { projects, tasks };
    },
  },

  // ---------------------------------------------------------- ClickUp (lists → projects)
  clickup: {
    async validate(s) {
      const token = need(s, "token", "Personal API token");
      const me = await getJson<{ user: { username: string } }>("https://api.clickup.com/api/v2/user", { headers: { Authorization: token } }, "ClickUp");
      return me.user.username;
    },
    async fetch(s, c) {
      const token = need(s, "token", "Personal API token");
      const headers = { Authorization: token };
      let teamId = String(c.workspace_id || "").trim();
      if (!teamId) {
        const teams = await getJson<{ teams: Array<{ id: string }> }>("https://api.clickup.com/api/v2/team", { headers }, "ClickUp");
        teamId = teams.teams[0]?.id || "";
        if (!teamId) throw new HttpError(400, "No ClickUp workspace found for this token.");
      }

      type CTask = { id: string; custom_id: string | null; name: string; description: string | null; due_date: string | null; status: { type: string }; list: { id: string; name: string } };
      const all: CTask[] = [];
      for (let page = 0; page < 3; page++) {
        const res = await getJson<{ tasks: CTask[]; last_page?: boolean }>(
          `https://api.clickup.com/api/v2/team/${encodeURIComponent(teamId)}/task?page=${page}&include_closed=false&subtasks=false&order_by=updated`,
          { headers },
          "ClickUp",
        );
        all.push(...(res.tasks || []));
        if (res.last_page !== false || (res.tasks || []).length < 100) break;
      }

      const projectMap = new Map<string, ExtProject>();
      // Discover active lists (including lists with 0 open tasks) via spaces first.
      try {
        const spacesRes = await getJson<{ spaces: Array<{ id: string }> }>(
          `https://api.clickup.com/api/v2/team/${encodeURIComponent(teamId)}/space?archived=false`,
          { headers },
          "ClickUp",
        );
        for (const sp of (spacesRes.spaces || []).slice(0, 10)) {
          if (projectMap.size >= MAX_PROJECTS) break;
          const [foldersRes, folderlessRes] = await Promise.all([
            getJson<{ folders: Array<{ lists?: Array<{ id: string; name: string }> }> }>(
              `https://api.clickup.com/api/v2/space/${sp.id}/folder?archived=false`,
              { headers },
              "ClickUp",
            ),
            getJson<{ lists: Array<{ id: string; name: string }> }>(
              `https://api.clickup.com/api/v2/space/${sp.id}/list?archived=false`,
              { headers },
              "ClickUp",
            ),
          ]);
          const discovered = [
            ...(folderlessRes.lists || []),
            ...(foldersRes.folders || []).flatMap((f) => f.lists || []),
          ];
          for (const lst of discovered) {
            if (projectMap.size >= MAX_PROJECTS) break;
            if (!projectMap.has(lst.id)) {
              projectMap.set(lst.id, { externalId: lst.id, name: lst.name, description: null });
            }
          }
        }
      } catch {
        // Fallback to discovering lists from tasks below
      }

      const perProject = new Map<string, number>();
      const tasks: ExtTask[] = [];
      for (const t of all) {
        if (!t.list?.id) continue;
        if (!projectMap.has(t.list.id)) {
          if (projectMap.size >= MAX_PROJECTS) continue;
          projectMap.set(t.list.id, { externalId: t.list.id, name: t.list.name, description: null });
        }
        const n = perProject.get(t.list.id) || 0;
        if (n >= MAX_TASKS_PER_PROJECT) continue;
        perProject.set(t.list.id, n + 1);
        const type = t.status?.type;
        tasks.push({
          externalId: t.id,
          projectExternalId: t.list.id,
          title: t.custom_id ? `${t.custom_id} ${t.name}` : t.name,
          description: clip(t.description),
          status: type === "closed" || type === "done" ? "Done" : type === "custom" ? "In Progress" : "Todo",
          dueDate: toDate(t.due_date),
        });
      }
      return { projects: Array.from(projectMap.values()), tasks };
    },
  },

  // ---------------------------------------------------------- Asana
  asana: {
    async validate(s) {
      const token = need(s, "token", "Personal access token");
      const me = await getJson<{ data: { name: string } }>("https://app.asana.com/api/1.0/users/me", { headers: { Authorization: `Bearer ${token}` } }, "Asana");
      return me.data.name;
    },
    async fetch(s, c) {
      const token = need(s, "token", "Personal access token");
      const headers = { Authorization: `Bearer ${token}` };
      let workspace = String(c.workspace_id || "").trim();
      if (!workspace) {
        const me = await getJson<{ data: { workspaces: Array<{ gid: string }> } }>("https://app.asana.com/api/1.0/users/me?opt_fields=workspaces", { headers }, "Asana");
        workspace = me.data.workspaces[0]?.gid || "";
        if (!workspace) throw new HttpError(400, "No Asana workspace found for this token.");
      }

      type AProject = { gid: string; name: string; notes: string | null };
      const res = await getJson<{ data: AProject[] }>(
        `https://app.asana.com/api/1.0/projects?workspace=${encodeURIComponent(workspace)}&archived=false&limit=${MAX_PROJECTS}&opt_fields=name,notes`,
        { headers },
        "Asana",
      );

      const projects: ExtProject[] = res.data.map((p) => ({
        externalId: p.gid,
        name: p.name,
        description: clip(p.notes),
      }));

      const tasks: ExtTask[] = [];
      for (const p of res.data) {
        type ATask = { gid: string; name: string; notes: string | null; due_on: string | null; assignee: unknown };
        const t = await getJson<{ data: ATask[] }>(
          `https://app.asana.com/api/1.0/tasks?project=${p.gid}&completed_since=now&limit=${MAX_TASKS_PER_PROJECT}&opt_fields=name,notes,due_on,assignee`,
          { headers },
          "Asana",
        );
        for (const task of t.data) {
          if (!task.name?.trim()) continue;
          tasks.push({
            externalId: task.gid,
            projectExternalId: p.gid,
            title: task.name,
            description: clip(task.notes),
            status: task.assignee ? "In Progress" : "Todo",
            dueDate: toDate(task.due_on),
          });
        }
      }
      return { projects, tasks };
    },
  },

  // ---------------------------------------------------------- GitLab (gitlab.com or self-managed)
  gitlab: {
    async validate(s, c) {
      const { base, headers } = gitlabAuth(s, c);
      const me = await getJson<{ username: string }>(`${base}/api/v4/user`, { headers }, "GitLab");
      return me.username;
    },
    async fetch(s, c) {
      const { base, headers } = gitlabAuth(s, c);
      const group = String(c.group || "").trim();
      type GProject = { id: number; path_with_namespace: string; description: string | null; issues_enabled?: boolean };
      const url = group
        ? `${base}/api/v4/groups/${encodeURIComponent(group)}/projects?archived=false&include_subgroups=true&per_page=${MAX_PROJECTS}&order_by=last_activity_at`
        : `${base}/api/v4/projects?membership=true&archived=false&per_page=${MAX_PROJECTS}&order_by=last_activity_at`;
      const gProjects = (await getJson<GProject[]>(url, { headers }, "GitLab")).filter((p) => p.issues_enabled !== false);

      const projects: ExtProject[] = gProjects.map((p) => ({
        externalId: String(p.id),
        name: p.path_with_namespace,
        description: clip(p.description),
      }));

      const tasks: ExtTask[] = [];
      for (const p of gProjects) {
        type GIssue = { id: number; iid: number; title: string; description: string | null; due_date: string | null; assignees?: unknown[] };
        const issues = await getJson<GIssue[]>(`${base}/api/v4/projects/${p.id}/issues?state=opened&per_page=${MAX_TASKS_PER_PROJECT}`, { headers }, "GitLab");
        for (const i of issues) {
          tasks.push({
            externalId: String(i.id),
            projectExternalId: String(p.id),
            title: `#${i.iid} ${i.title}`,
            description: clip(i.description),
            status: i.assignees && i.assignees.length > 0 ? "In Progress" : "Todo",
            dueDate: toDate(i.due_date),
          });
        }
      }
      return { projects, tasks };
    },
  },
};

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "TrackOwl-Integrations",
  };
}

function jiraAuth(s: Secrets, c: Config) {
  const site = String(c.site_url || "").trim();
  if (!site) throw new HttpError(400, "Jira site URL is required.");
  const base = safeBaseUrl(site.startsWith("http") ? site : `https://${site}`);
  if (!new URL(base).hostname.endsWith(".atlassian.net")) {
    throw new HttpError(400, "Jira site URL must be your Jira Cloud address, e.g. https://yourteam.atlassian.net");
  }
  const email = String(c.email || "").trim();
  if (!email) throw new HttpError(400, "Atlassian account email is required.");
  const token = need(s, "token", "Atlassian API token");
  return {
    base,
    headers: { Authorization: `Basic ${btoa(`${email}:${token}`)}`, Accept: "application/json" },
  };
}

async function linearQuery<T>(s: Secrets, query: string, variables?: Record<string, unknown>): Promise<T> {
  const key = need(s, "token", "Linear API key");
  const res = await getJson<{ data?: T; errors?: Array<{ message: string }> }>(
    "https://api.linear.app/graphql",
    {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    },
    "Linear",
  );
  if (res.errors?.length) throw new HttpError(400, `Linear: ${res.errors[0].message}`);
  if (!res.data) throw new HttpError(502, "Linear returned no data.");
  return res.data;
}

function trelloAuth(s: Secrets): string {
  const key = need(s, "api_key", "Trello API key");
  const token = need(s, "token", "Trello token");
  return `key=${encodeURIComponent(key)}&token=${encodeURIComponent(token)}`;
}

function gitlabAuth(s: Secrets, c: Config) {
  const raw = String(c.base_url || "").trim() || "https://gitlab.com";
  const base = safeBaseUrl(raw.startsWith("http") ? raw : `https://${raw}`);
  return { base, headers: { "PRIVATE-TOKEN": need(s, "token", "Personal access token") } };
}

// ---------------------------------------------------------------- import

async function importIntoTrackOwl(
  supabase: SupabaseClient,
  organizationId: string,
  provider: Provider,
  data: FetchResult,
) {
  // Projects: match on (organization_id, external_source, external_id).
  const { data: existingProjects, error: epErr } = await supabase
    .from("projects")
    .select("id, external_id")
    .eq("organization_id", organizationId)
    .eq("external_source", provider);
  if (epErr) throw epErr;

  const projectIdByExt = new Map<string, string>(
    (existingProjects || []).map((p: { id: string; external_id: string }) => [p.external_id, p.id]),
  );

  let projectsCreated = 0;
  let projectsUpdated = 0;

  const toInsert = data.projects.filter((p) => !projectIdByExt.has(p.externalId));
  if (toInsert.length > 0) {
    const { data: inserted, error } = await supabase
      .from("projects")
      .insert(toInsert.map((p) => ({
        organization_id: organizationId,
        name: p.name,
        description: p.description,
        status: "Active",
        color: PROJECT_COLORS[provider],
        external_source: provider,
        external_id: p.externalId,
      })))
      .select("id, external_id");
    if (error) throw error;
    for (const row of inserted || []) projectIdByExt.set(row.external_id, row.id);
    projectsCreated = inserted?.length || 0;
  }

  for (const p of data.projects) {
    const id = projectIdByExt.get(p.externalId);
    if (!id || toInsert.some((x) => x.externalId === p.externalId)) continue;
    // Only refresh the name and description; billing, budget and tracking
    // settings belong to the TrackOwl admin and are never overwritten.
    const { error } = await supabase.from("projects").update({ name: p.name, description: p.description }).eq("id", id);
    if (error) throw error;
    projectsUpdated++;
  }

  // Tasks: match on (project_id, external_source, external_id).
  const syncedProjectIds = data.projects
    .map((p) => projectIdByExt.get(p.externalId))
    .filter((id): id is string => Boolean(id));

  let tasksCreated = 0;
  let tasksUpdated = 0;
  let tasksClosed = 0;

  if (syncedProjectIds.length === 0) {
    return { projectsCreated, projectsUpdated, tasksCreated, tasksUpdated, tasksClosed };
  }

  const { data: existingTodos, error: etErr } = await supabase
    .from("todos")
    .select("id, project_id, external_id, status")
    .in("project_id", syncedProjectIds)
    .eq("external_source", provider);
  if (etErr) throw etErr;

  const todoKey = (projectId: string, extId: string) => `${projectId}::${extId}`;
  const existingByKey = new Map<string, { id: string; status: string }>(
    (existingTodos || []).map((t: { id: string; project_id: string; external_id: string; status: string }) => [
      todoKey(t.project_id, t.external_id),
      { id: t.id, status: t.status },
    ]),
  );
  const seen = new Set<string>();

  const newTodos: Record<string, unknown>[] = [];
  for (const t of data.tasks) {
    const projectId = projectIdByExt.get(t.projectExternalId);
    if (!projectId) continue;
    const key = todoKey(projectId, t.externalId);
    if (seen.has(key)) continue;
    seen.add(key);

    const existing = existingByKey.get(key);
    if (existing) {
      const { error } = await supabase
        .from("todos")
        .update({ title: t.title, description: t.description, status: t.status, due_date: t.dueDate })
        .eq("id", existing.id);
      if (error) throw error;
      tasksUpdated++;
    } else {
      newTodos.push({
        project_id: projectId,
        title: t.title,
        description: t.description,
        status: t.status,
        due_date: t.dueDate,
        external_source: provider,
        external_id: t.externalId,
      });
    }
  }

  for (let i = 0; i < newTodos.length; i += 200) {
    const batch = newTodos.slice(i, i + 200);
    const { error } = await supabase.from("todos").insert(batch);
    if (error) throw error;
    tasksCreated += batch.length;
  }

  // Previously imported items that are no longer open at the source.
  const staleIds = (existingTodos || [])
    .filter((t: { project_id: string; external_id: string; status: string }) =>
      !seen.has(todoKey(t.project_id, t.external_id)) && t.status !== "Done"
    )
    .map((t: { id: string }) => t.id);
  if (staleIds.length > 0) {
    const { error } = await supabase.from("todos").update({ status: "Done" }).in("id", staleIds);
    if (error) throw error;
    tasksClosed = staleIds.length;
  }

  return { projectsCreated, projectsUpdated, tasksCreated, tasksUpdated, tasksClosed };
}

// ---------------------------------------------------------------- handler

async function resolveCaller(supabase: SupabaseClient, req: Request, organizationId: string) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) throw new HttpError(401, "Missing authorization header");
  const { data: userData, error } = await supabase.auth.getUser(authHeader.replace(/^Bearer\s+/i, ""));
  if (error || !userData?.user) throw new HttpError(401, "Unauthorized");
  const user = userData.user;

  let { data: member } = await supabase
    .from("members")
    .select("id, role")
    .eq("organization_id", organizationId)
    .eq("auth_user_id", user.id)
    .neq("status", "Deleted")
    .maybeSingle();

  if (!member && user.email) {
    const res = await supabase
      .from("members")
      .select("id, role")
      .eq("organization_id", organizationId)
      .ilike("email", user.email)
      .neq("status", "Deleted")
      .limit(1)
      .maybeSingle();
    member = res.data;
  }

  if (!member || !["Owner", "Admin"].includes(member.role)) {
    throw new HttpError(403, "Only Owners and Admins can manage integrations.");
  }

  const { data: org } = await supabase
    .from("organizations")
    .select("plan_type, subscription_status")
    .eq("id", organizationId)
    .single();
  const isPremium = org && (org.subscription_status === "Trial" || (org.plan_type === "Premium" && org.subscription_status === "Active"));
  if (!isPremium) throw new HttpError(403, "Integrations require the Premium plan.");

  return member as { id: string; role: string };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  let integrationId: string | null = null;

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action as "connect" | "sync" | undefined;
    const organizationId = String(body.organizationId || "");
    if (!organizationId) throw new HttpError(400, "organizationId is required");
    if (action !== "connect" && action !== "sync") throw new HttpError(400, "action must be 'connect' or 'sync'");

    const member = await resolveCaller(supabase, req, organizationId);

    // ------------------------------------------------------------ connect
    if (action === "connect") {
      const provider = body.provider as Provider;
      if (!PROVIDERS.includes(provider)) throw new HttpError(400, "Unsupported provider");

      const config: Config = (body.config && typeof body.config === "object") ? body.config : {};
      const incoming: Secrets = (body.secrets && typeof body.secrets === "object") ? body.secrets : {};

      const { data: existing } = await supabase
        .from("org_integrations")
        .select("id, secrets, enabled")
        .eq("organization_id", organizationId)
        .eq("provider", provider)
        .maybeSingle();

      // Blank secret fields on an edit keep the stored value.
      const secrets: Secrets = { ...((existing?.secrets as Secrets) || {}) };
      for (const [k, v] of Object.entries(incoming)) {
        if (typeof v === "string" && v.trim()) secrets[k] = v.trim();
      }

      const accountLabel = await adapters[provider].validate(secrets, config);
      const nextEnabled =
        typeof body.enabled === "boolean" ? body.enabled : (existing?.enabled ?? true);
      const row = {
        organization_id: organizationId,
        provider,
        category: "project_management",
        display_name: DISPLAY_NAMES[provider],
        enabled: nextEnabled,
        config: { ...config, account_label: accountLabel },
        secrets,
        last_status: "pending",
        last_error: null,
      };

      let savedId: string;
      if (existing?.id) {
        const { error } = await supabase.from("org_integrations").update(row).eq("id", existing.id);
        if (error) throw error;
        savedId = existing.id;
      } else {
        const { data: inserted, error } = await supabase
          .from("org_integrations")
          .insert({ ...row, created_by: member.id })
          .select("id")
          .single();
        if (error) throw error;
        savedId = inserted.id;
      }

      return json({ ok: true, integrationId: savedId, accountLabel });
    }

    // ------------------------------------------------------------ sync
    integrationId = String(body.integrationId || "");
    if (!integrationId) throw new HttpError(400, "integrationId is required");

    const { data: integ, error: iErr } = await supabase
      .from("org_integrations")
      .select("id, provider, config, secrets, enabled")
      .eq("id", integrationId)
      .eq("organization_id", organizationId)
      .single();
    if (iErr || !integ) throw new HttpError(404, "Integration not found");
    if (!PROVIDERS.includes(integ.provider as Provider)) throw new HttpError(400, "This integration does not support sync");
    if (!integ.enabled) throw new HttpError(400, "Integration is paused. Enable it to sync.");

    const provider = integ.provider as Provider;
    await supabase.from("org_integrations").update({ last_status: "pending" }).eq("id", integ.id);

    const fetched = await adapters[provider].fetch((integ.secrets as Secrets) || {}, (integ.config as Config) || {});
    const counts = await importIntoTrackOwl(supabase, organizationId, provider, fetched);

    await supabase
      .from("org_integrations")
      .update({ last_status: "ok", last_error: null, last_synced_at: new Date().toISOString() })
      .eq("id", integ.id);

    await supabase.from("integration_delivery_logs").insert({
      organization_id: organizationId,
      integration_id: integ.id,
      event_type: "sync.completed",
      status_code: 200,
      success: true,
      response_excerpt: `${fetched.projects.length} projects, ${fetched.tasks.length} open tasks`,
    });

    return json({ ok: true, ...counts, projectsFetched: fetched.projects.length, tasksFetched: fetched.tasks.length });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : (err as { message?: string })?.message || "Internal error";

    if (integrationId) {
      await supabase
        .from("org_integrations")
        .update({ last_status: "error", last_error: message.slice(0, 500) })
        .eq("id", integrationId);
    }
    return json({ error: message }, status);
  }
});
