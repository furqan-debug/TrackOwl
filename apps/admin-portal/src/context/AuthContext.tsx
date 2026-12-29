import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { clearUrlCache } from '../lib/urlCache';
import type { Session, User } from '@supabase/supabase-js';

interface MemberProfile {
    id: string;
    auth_user_id?: string | null;
    email: string;
    full_name: string;
    avatar_url: string | null;
    phone: string | null;
    role: 'Owner' | 'Admin' | 'Manager' | 'User' | 'Viewer' | 'Client';
    status: 'Active' | 'Inactive' | 'Pending';
    organization_id: string | null;
    organization_name: string | null;
    location: string | null;
    created_at: string;
}

interface OrganizationSettings {
    orgTimezone?: string;
    screenshotInterval?: number;
    idleThreshold?: number;
    target_seats?: number;
    keep_seats_until?: number;
    pending_downgrade?: {
        scheduled_for: string;
        plan_type?: string;
        [key: string]: unknown;
    } | null;
    [key: string]: unknown;
}

interface OrganizationProfile {
    id: string;
    name: string;
    plan_type: 'Basic' | 'Premium' | null;
    subscription_status: 'None' | 'Trial' | 'Active' | 'Locked' | 'Past Due';
    subscription_period: 'Monthly' | 'Yearly';
    seats_purchased: number;
    trial_ends_at: string | null;
    current_period_end?: string | null;
    created_at: string;
    stripe_customer_id?: string | null;
    stripe_subscription_id?: string | null;
    settings?: OrganizationSettings | null;
}

const MEMBER_PROFILE_COLS =
    'id, auth_user_id, email, full_name, avatar_url, phone, role, status, organization_id, organization_name, location, created_at';

const ORG_PROFILE_COLS =
    'id, name, plan_type, subscription_status, subscription_period, seats_purchased, trial_ends_at, current_period_end, created_at, stripe_customer_id, stripe_subscription_id, settings';

interface AuthContextType {
    session: Session | null;
    user: User | null;
    profile: MemberProfile | null;
    organization: OrganizationProfile | null;
    loading: boolean;
    error: string | null;
    /** True when org is on Premium or Trial — use this everywhere instead of manual checks */
    isPremium: boolean;
    /** True when org is on Basic plan (or free/None) — opposite of isPremium (excluding locked) */
    isBasic: boolean;
    /** True when signed-in user has role === 'User' (regular rep/employee) */
    isRep: boolean;
    /** True when the portal should show only the signed-in member's own data (currently same as isRep) */
    isSelfOnly: boolean;
    managedMemberIds: string[] | null;
    managedProjectIds: string[] | null;
    aalLevel: 'aal1' | 'aal2' | null;
    nextAalLevel: 'aal1' | 'aal2' | null;
    refreshAal: () => Promise<{ currentLevel: 'aal1' | 'aal2'; nextLevel: 'aal1' | 'aal2' } | null>;
    refreshProfile: () => Promise<MemberProfile | null>;
    /** Re-fetches only the organization row without reloading the full profile */
    refreshOrganization: () => Promise<OrganizationProfile | null>;
    signOut: () => Promise<void>;
    displayTimezone: string;
    setDisplayTimezone: React.Dispatch<React.SetStateAction<string>>;
    /**
     * False until the organization's timezone has been applied (or auth has
     * settled without one). `displayTimezone` defaults to 'UTC' before that, so
     * consumers deriving day boundaries must wait for this rather than treating
     * the provisional 'UTC' as a real choice — a user may genuinely select UTC.
     */
    timezoneReady: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Derives isPremium from an organization record. Single source of truth. */
function computeIsPremium(org: OrganizationProfile | null): boolean {
    if (!org) return false;
    if (org.subscription_status === 'Trial') return true;
    if (org.plan_type === 'Premium' && org.subscription_status === 'Active') return true;
    return false;
}

/** Fetches project IDs assigned to a member either directly or via their teams. */
async function fetchUserAssignedProjectIds(memberId: string): Promise<string[]> {
    const [{ data: directProjects }, { data: userTeams }] = await Promise.all([
        supabase.from('project_members').select('project_id').eq('member_id', memberId),
        supabase.from('team_members').select('team_id').eq('member_id', memberId),
    ]);

    const directProjectIds = directProjects?.map((dp) => dp.project_id) || [];
    const teamIds = userTeams?.map((t) => t.team_id) || [];

    let teamProjectIds: string[] = [];
    if (teamIds.length > 0) {
        const { data: pTeams } = await supabase
            .from('project_teams')
            .select('project_id')
            .in('team_id', teamIds);
        teamProjectIds = pTeams?.map((pt) => pt.project_id) || [];
    }

    return Array.from(new Set([...directProjectIds, ...teamProjectIds]));
}

/**
 * Resolves the managed member & project scope for any signed-in member in parallel.
 * Single source of truth shared by both initial load (`fetchProfile`) and `refreshProfile`.
 */
async function resolveMemberScope(
    member: MemberProfile,
    email: string
): Promise<{ managedMemberIds: string[] | null; managedProjectIds: string[] | null }> {
    if (!member.organization_id) {
        return { managedMemberIds: null, managedProjectIds: null };
    }

    if (member.role === 'Manager') {
        const [{ data: managedTeams }, { data: leadTeams }, { data: directProjects }] = await Promise.all([
            supabase.from('teams').select('id').eq('manager_id', member.id),
            supabase.from('team_members').select('team_id').eq('member_id', member.id).eq('is_lead', true),
            supabase.from('project_members').select('project_id').eq('member_id', member.id),
        ]);

        const teamIds = Array.from(
            new Set([
                ...(managedTeams?.map((t) => t.id) || []),
                ...(leadTeams?.map((t) => t.team_id) || []),
            ])
        );
        const directProjectIds = directProjects?.map((dp) => dp.project_id) || [];

        let teamProjectIds: string[] = [];
        let teamMemberIds: string[] = [];

        if (teamIds.length > 0) {
            const [{ data: pTeams }, { data: tMembers }] = await Promise.all([
                supabase.from('project_teams').select('project_id').in('team_id', teamIds),
                supabase.from('team_members').select('member_id').in('team_id', teamIds),
            ]);
            teamProjectIds = pTeams?.map((pt) => pt.project_id) || [];
            teamMemberIds = tMembers?.map((tm) => tm.member_id) || [];
        }

        const allProjectIds = Array.from(new Set([...directProjectIds, ...teamProjectIds]));

        let projectMemberIds: string[] = [];
        if (allProjectIds.length > 0) {
            const { data: pMembers } = await supabase
                .from('project_members')
                .select('member_id')
                .in('project_id', allProjectIds);
            projectMemberIds = pMembers?.map((pm) => pm.member_id) || [];
        }

        const allMemberIds = Array.from(new Set([member.id, ...teamMemberIds, ...projectMemberIds]));
        return { managedMemberIds: allMemberIds, managedProjectIds: allProjectIds };
    }

    if (member.role === 'Client') {
        const { data: clientData } = await supabase
            .from('clients')
            .select('id')
            .ilike('email', email)
            .maybeSingle();

        if (!clientData) {
            return { managedMemberIds: [], managedProjectIds: [] };
        }

        const { data: clientProjects } = await supabase
            .from('projects')
            .select('id')
            .eq('client_id', clientData.id);

        const projectIds = clientProjects?.map((p) => p.id) || [];
        if (projectIds.length === 0) {
            return { managedMemberIds: [], managedProjectIds: [] };
        }

        const [{ data: projMembers }, { data: projTeams }] = await Promise.all([
            supabase.from('project_members').select('member_id').in('project_id', projectIds),
            supabase.from('project_teams').select('team_id').in('project_id', projectIds),
        ]);

        const teamIds = projTeams?.map((pt) => pt.team_id) || [];
        let teamMemberIds: string[] = [];
        if (teamIds.length > 0) {
            const { data: tMembers } = await supabase
                .from('team_members')
                .select('member_id')
                .in('team_id', teamIds);
            teamMemberIds = tMembers?.map((tm) => tm.member_id) || [];
        }

        const memberIds = Array.from(
            new Set([...(projMembers?.map((pm) => pm.member_id) || []), ...teamMemberIds])
        );
        return { managedMemberIds: memberIds, managedProjectIds: projectIds };
    }

    if (member.role === 'User') {
        // User (rep) sees only their own data in self-service mode (both member.id and auth_user_id)
        const selfUserIds = Array.from(new Set([member.id, member.auth_user_id].filter(Boolean) as string[]));
        const assignedProjectIds = await fetchUserAssignedProjectIds(member.id);
        return { managedMemberIds: selfUserIds, managedProjectIds: assignedProjectIds };
    }

    // Owner / Admin / Viewer: unrestricted (null = no filter applied)
    return { managedMemberIds: null, managedProjectIds: null };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [session, setSession] = useState<Session | null>(null);
    const [profile, setProfile] = useState<MemberProfile | null>(null);
    const [organization, setOrganization] = useState<OrganizationProfile | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [managedMemberIds, setManagedMemberIds] = useState<string[] | null>(null);
    const [managedProjectIds, setManagedProjectIds] = useState<string[] | null>(null);
    const [aalLevel, setAalLevel] = useState<'aal1' | 'aal2' | null>(null);
    const [nextAalLevel, setNextAalLevel] = useState<'aal1' | 'aal2' | null>(null);
    const [displayTimezone, setDisplayTimezone] = useState<string>('UTC');
    const [timezoneReady, setTimezoneReady] = useState(false);

    useEffect(() => {
        if (organization?.settings?.orgTimezone) {
            setDisplayTimezone(organization.settings.orgTimezone);
            setTimezoneReady(true);
        }
    }, [organization?.settings?.orgTimezone]);

    // Fallback: an org may have no orgTimezone configured, in which case the
    // effect above never fires. Once auth has settled, whatever we hold is
    // final — without this, consumers gated on timezoneReady would wait forever.
    useEffect(() => {
        if (!loading) setTimezoneReady(true);
    }, [loading]);

    const isPremium = computeIsPremium(organization);
    const isBasic =
        !isPremium &&
        organization?.subscription_status !== 'Locked' &&
        organization?.subscription_status !== 'None';

    const isRep = profile?.role === 'User';
    const isSelfOnly = isRep;

    const fetchAal = useCallback(async () => {
        try {
            const { data, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
            if (aalErr) throw aalErr;
            if (data) {
                setAalLevel(data.currentLevel as 'aal1' | 'aal2');
                setNextAalLevel(data.nextLevel as 'aal1' | 'aal2');
                return data as { currentLevel: 'aal1' | 'aal2'; nextLevel: 'aal1' | 'aal2' };
            }
        } catch (err) {
            console.error('Error fetching AAL level:', err);
        }
        return null;
    }, []);

    // Track the current fetch to prevent concurrent overlapping calls
    const fetchInProgress = useRef<string | null>(null);

    const hydrateOrgAndScope = useCallback(async (member: MemberProfile, email: string) => {
        if (!member.organization_id) {
            setOrganization(null);
            setManagedMemberIds(null);
            setManagedProjectIds(null);
            return;
        }

        const [orgRes, scope] = await Promise.all([
            supabase
                .from('organizations')
                .select(ORG_PROFILE_COLS)
                .eq('id', member.organization_id)
                .maybeSingle(),
            resolveMemberScope(member, email),
        ]);

        if (orgRes.error) console.error('[AuthContext] Org fetch error:', orgRes.error);
        setOrganization((orgRes.data as OrganizationProfile | null) ?? null);
        setManagedMemberIds(scope.managedMemberIds);
        setManagedProjectIds(scope.managedProjectIds);
    }, []);

    const fetchProfile = useCallback(
        async (email: string, retries = 3, silent = false) => {
            if (fetchInProgress.current === email && retries === 3) {
                return;
            }

            fetchInProgress.current = email;
            if (!silent) setLoading(true);

            try {
                const { data: member, error: memberError } = await supabase
                    .from('members')
                    .select(MEMBER_PROFILE_COLS)
                    .ilike('email', email)
                    .maybeSingle();

                if (memberError) throw memberError;

                if (!member) {
                    if (retries > 0) {
                        setTimeout(() => void fetchProfile(email, retries - 1), 2000);
                        return;
                    }
                    setProfile(null);
                    setOrganization(null);
                    setLoading(false);
                    fetchInProgress.current = null;
                    return;
                }

                const typedMember = member as MemberProfile;

                if (typedMember.status === 'Inactive') {
                    setError('Your account is inactive. Please contact your administrator.');
                    setProfile(null);
                    setOrganization(null);
                    setLoading(false);
                    fetchInProgress.current = null;
                    await supabase.auth.signOut();
                    return;
                }

                setProfile(typedMember);
                await hydrateOrgAndScope(typedMember, email);

                setError(null);
                setLoading(false);
                fetchInProgress.current = null;
            } catch (err: unknown) {
                console.error('Error fetching profile:', err);
                if (retries > 0) {
                    setTimeout(() => void fetchProfile(email, retries - 1), 2000);
                    return;
                }
                setError(err instanceof Error ? err.message : 'Unknown error fetching profile');
                setProfile(null);
                setOrganization(null);
                setLoading(false);
                fetchInProgress.current = null;
            }
        },
        [hydrateOrgAndScope]
    );

    useEffect(() => {
        let isInitial = true;

        supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
            setSession(currentSession);
            if (currentSession?.user?.email) {
                void fetchAal();
                void fetchProfile(currentSession.user.email, 3, !isInitial);
            } else {
                setLoading(false);
            }
            isInitial = false;
        });

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, nextSession) => {
            setSession(nextSession);
            if (nextSession?.user?.email) {
                void fetchAal();
                if (event === 'TOKEN_REFRESHED') return;
                void fetchProfile(nextSession.user.email, 3, !isInitial);
            } else {
                setProfile(null);
                setOrganization(null);
                setAalLevel(null);
                setNextAalLevel(null);
                setLoading(false);
            }
            isInitial = false;
        });

        return () => subscription.unsubscribe();
    }, [fetchAal, fetchProfile]);

    const signOut = useCallback(async () => {
        try {
            await supabase.auth.signOut();
        } catch (err) {
            console.error('Error during signOut:', err);
        }
        clearUrlCache();
        setProfile(null);
        setOrganization(null);
        setManagedMemberIds(null);
        setManagedProjectIds(null);
        setAalLevel(null);
        setNextAalLevel(null);
    }, []);

    const refreshAal = useCallback(async () => {
        return await fetchAal();
    }, [fetchAal]);

    const refreshProfile = useCallback(async (): Promise<MemberProfile | null> => {
        try {
            const {
                data: { session: activeSession },
            } = await supabase.auth.getSession();
            if (activeSession?.user?.email) {
                const email = activeSession.user.email;
                const { data: member, error: memberError } = await supabase
                    .from('members')
                    .select(MEMBER_PROFILE_COLS)
                    .ilike('email', email)
                    .single();

                if (memberError) throw memberError;

                const typedMember = member as MemberProfile;
                if (typedMember.status === 'Inactive') {
                    setError('Your account is inactive. Please contact your administrator.');
                    setProfile(null);
                    setOrganization(null);
                    setLoading(false);
                    await supabase.auth.signOut();
                    return null;
                }

                setProfile(typedMember);
                await Promise.all([hydrateOrgAndScope(typedMember, email), fetchAal()]);
                setLoading(false);
                return typedMember;
            }
            setProfile(null);
            setOrganization(null);
            setAalLevel(null);
            setNextAalLevel(null);
            setLoading(false);
            return null;
        } catch (err: unknown) {
            console.error('Error in refreshProfile:', err);
            setError(err instanceof Error ? err.message : 'Unknown error refreshing profile');
            return null;
        }
    }, [fetchAal, hydrateOrgAndScope]);

    const orgId = profile?.organization_id ?? null;

    /** Fetches only the organization row and updates state instantly.
     *  Call this after a plan change to reflect new permissions without a full page reload. */
    const refreshOrganization = useCallback(async (): Promise<OrganizationProfile | null> => {
        if (!orgId) return null;
        try {
            const { data: org, error: orgError } = await supabase
                .from('organizations')
                .select(ORG_PROFILE_COLS)
                .eq('id', orgId)
                .single();
            if (orgError) throw orgError;
            const typedOrg = org as OrganizationProfile;
            setOrganization(typedOrg);
            return typedOrg;
        } catch (err) {
            console.error('[AuthContext] refreshOrganization error:', err);
            return null;
        }
    }, [orgId]);

    const value = useMemo<AuthContextType>(
        () => ({
            session,
            user: session?.user ?? null,
            profile,
            organization,
            loading,
            error,
            isPremium,
            isBasic,
            isRep,
            isSelfOnly,
            aalLevel,
            nextAalLevel,
            refreshAal,
            refreshProfile,
            refreshOrganization,
            managedMemberIds,
            managedProjectIds,
            signOut,
            displayTimezone,
            setDisplayTimezone,
            timezoneReady,
        }),
        [
            session,
            profile,
            organization,
            loading,
            error,
            isPremium,
            isBasic,
            isRep,
            isSelfOnly,
            aalLevel,
            nextAalLevel,
            refreshAal,
            refreshProfile,
            refreshOrganization,
            managedMemberIds,
            managedProjectIds,
            signOut,
            displayTimezone,
            timezoneReady,
        ]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
