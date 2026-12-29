import { supabase } from '../lib/supabase';
import type { Project, ProjectStatus } from '../types';

interface RawProjectMember {
    member_id: string | null;
    members?: { id: string; full_name?: string; avatar_url?: string | null } | null;
}

interface RawProjectRow extends Record<string, unknown> {
    clients?: { name?: string } | null;
    project_members?: RawProjectMember[] | null;
    project_teams?: { team_id: string }[] | null;
    todos?: { id: string }[] | null;
}

export const projectService = {
  async fetchProjects(status: ProjectStatus): Promise<Project[]> {
    const { data, error } = await supabase
        .from('projects')
        .select(`
            *,
            clients (name),
            project_members (
                member_id,
                members (id, full_name, avatar_url)
            ),
            project_teams (team_id),
            todos (id)
        `)
        .eq('status', status)
        .order('created_at', { ascending: false });

    if (error) throw error;

    return ((data || []) as RawProjectRow[]).map((p) => {
        const members = (p.project_members || [])
            .map((pm) => ({
                id: pm.member_id || pm.members?.id || '',
                fullName: pm.members?.full_name,
                avatarUrl: pm.members?.avatar_url
            }))
            .filter((m) => Boolean(m.id));

        return {
            ...(p as unknown as Project),
            client_name: p.clients?.name,
            memberCount: Math.max(p.project_members?.length || 0, members.length),
            teamCount: p.project_teams?.length || 0,
            todoCount: p.todos?.length || 0,
            memberIds: members.map((m) => m.id),
            members,
            teamIds: p.project_teams?.map((t) => t.team_id) || []
        };
    });
  },

  async updateProjectStatus(id: string, status: ProjectStatus): Promise<void> {
    const { error } = await supabase.from('projects').update({ status }).eq('id', id);
    if (error) throw error;
  },

  async updateBulkProjectStatus(ids: string[], status: ProjectStatus): Promise<void> {
    const { error } = await supabase.from('projects').update({ status }).in('id', ids);
    if (error) throw error;
  },

  async deleteProject(id: string): Promise<void> {
    const { error } = await supabase.from('projects').delete().eq('id', id);
    if (error) throw error;
  }
};
