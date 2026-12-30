import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Lock, Mail, ArrowRight, Square, Play,
  ChevronRight, LogOut, CheckCircle2,
  ShieldAlert, Eye, EyeOff, MapPin, MonitorPlay, MousePointerClick,
  ClipboardList, Calendar, Circle, ChevronDown, ChevronUp, Clock,
  User as UserIcon, RefreshCcw,
   LifeBuoy, MessageSquare, Send, ArrowLeft,
   Bell, ShieldCheck, Smartphone, Trash2
} from 'lucide-react';
import { trackerAPI } from './tauri-ipc';
import { 
  syncServerTime, 
  getTrueServerNow, 
  getOrgBusinessDate, 
  getServerOffsetSecs 
} from './lib/serverTime';

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import './App.css';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://lgmggbnaoyoapxqsfgzv.supabase.co') as string;
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxnbWdnYm5hb3lvYXB4cXNmZ3p2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI1NTMxNDIsImV4cCI6MjA4ODEyOTE0Mn0.GkzsADYd-kpJYTgY9EZGwgy5kvN6nyYmfVoLUHRJQI4') as string;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('⚠️ Supabase URL or Anon Key is missing from environment variables.');
}

const supabaseInstance: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Sync client clock offset with authoritative Supabase server immediately
if (SUPABASE_URL && SUPABASE_ANON_KEY) {
  syncServerTime(SUPABASE_URL, SUPABASE_ANON_KEY);
}

async function getSupabase() {
  return supabaseInstance;
}

type Screen = 'login' | 'projects' | 'consent' | 'tracker' | 'settings' | 'support';

interface NotificationSettings {
  tracking_alerts: boolean;
  screenshot_alerts: boolean;
  tracking_reminders: boolean;
  reminder_interval?: number;
}

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  weekly_limit?: number;
  daily_limit?: number;
  work_days?: number[];
  idle_limit?: number;
  idle_enabled?: boolean;
  keep_idle_mode?: 'prompt' | 'always' | 'never';
  tracking_enabled?: boolean;
  avatar_url?: string;
  phone?: string;
  work_phone?: string;
  personal_phone?: string;
  organization_id?: string;
  timezone?: string;
  keep_idle?: boolean;
  custom_fields?: {
    notification_settings?: NotificationSettings;
    close_behavior?: 'quit' | 'minimize';
  };
  plan_type?: string;
  organization_settings?: {
    autoStopOnIdle?: boolean;
    idleAutoStopMinutes?: number;
    /** IANA zone defining the payroll day boundary, e.g. 'America/Los_Angeles'. */
    orgTimezone?: string;
  };
}

async function syncTimezone(sb: any, memberId: string, memberTz: string | null | undefined) {
  try {
    const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!memberTz && localTz) {
      // Write once on first detection to populate Tier B (Activity Timeline) for fresh users.
      // We do NOT overwrite this on subsequent logins to protect traveling users from historical corruption.
      await sb.from('members').update({ timezone: localTz }).eq('id', memberId);
      console.log(`Initialized timezone to ${localTz}`);
      return localTz;
    }
    return memberTz || localTz;
  } catch (e) {
    console.error('Failed to sync timezone', e);
    return memberTz;
  }
}

export function orgLocalToUtc(dateStr: string, timeOfDay: 'start' | 'end', tz: string): Date {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const getOrgDate = (utcMs: number) =>
    new Date(utcMs).toLocaleDateString('en-CA', { timeZone: tz });

  const lo0 = Date.UTC(y, mo - 1, d - 1, 0, 0, 0);
  const hi0 = Date.UTC(y, mo - 1, d + 2, 0, 0, 0);

  if (timeOfDay === 'start') {
    let lo = lo0, hi = hi0;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (getOrgDate(mid) >= dateStr) hi = mid;
      else lo = mid + 1;
    }
    return new Date(lo);
  } else {
    let lo = lo0, hi = hi0;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (getOrgDate(mid) <= dateStr) lo = mid;
      else hi = mid - 1;
    }
    return new Date(lo);
  }
}

interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  stats?: {
    todaySeconds: number;
    weeklySeconds: number;
    weeklyIdleSeconds?: number;
    activityPercent: number;
    keptIdleSeconds?: number;
    dateStr?: string;
  };
}

interface Todo {
  id: string;
  title: string;
  description?: string;
  status: 'Todo' | 'In Progress' | 'Done';
  due_date?: string;
  project_id?: string;
  assignee_id?: string;
  projectName?: string;
  projectColor?: string;
}

// ── Signed Image Component ──────────────────────────────────────────────────
function SignedImage({ path, bucket, className, alt = "" }: { path: string; bucket: string; className?: string; alt?: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!path) return;
    if (path.startsWith('http') && !path.includes('.supabase.co/storage/v1/object/')) {
      setUrl(path);
      return;
    }

    // Extract path from Supabase storage URL if needed
    let finalPath = path;
    if (path.includes('.supabase.co/storage/v1/object/')) {
      const parts = path.split('/avatars/');
      if (parts.length > 1) finalPath = parts[1];
    }

    let isMounted = true;
    const fetchUrl = async () => {
      try {
        const sb = await getSupabase();
        const { data, error } = await sb.storage.from(bucket).createSignedUrl(finalPath, 3600);
        if (error) throw error;
        if (isMounted) setUrl(data.signedUrl);
      } catch (err) {
        console.error('Error fetching signed URL:', err);
      }
    };

    fetchUrl();
    return () => { isMounted = false; };
  }, [path, bucket]);

  if (!url) return <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f0f0f0' }}>...</div>;
  return <img src={url} alt={alt} className={className} />;
}

const TOKEN_KEY = 'digireps_token';
const USER_KEY = 'digireps_user';
const CONSENT_KEY = 'digireps_consent_v1';

function loadSession(): { token: string } | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) return { token };
  } catch { }
  return null;
}
function saveSession(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}
function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY); // Clean up legacy key
}
function hasConsented(): boolean {
  return localStorage.getItem(CONSENT_KEY) === 'true';
}
function saveConsent() {
  localStorage.setItem(CONSENT_KEY, 'true');
}

function formatTime(seconds: number): string {
  if (Math.abs(seconds) < 60) return `${Math.round(seconds)}s`;
  const h = Math.floor(Math.abs(seconds) / 3600);
  const m = Math.floor((Math.abs(seconds) % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

// ── 10-Minute Block Progress Bar (Hubstaff-style) ───────────────────────────
function BlockProgressBar({ elapsedSeconds }: { elapsedSeconds: number }) {
  const blockSecs = Math.max(0, elapsedSeconds % 600);
  const blockMins = Math.floor(blockSecs / 60);
  const blockRemainderSecs = blockSecs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
        <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#64748B', display: 'flex', alignItems: 'center', gap: '0.35rem', letterSpacing: '0.01em' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#10B981', display: 'inline-block' }} />
          Current 10-min Block
        </span>
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#0F172A', fontVariantNumeric: 'tabular-nums' }}>
          {pad(blockMins)}:{pad(blockRemainderSecs)} <span style={{ color: '#94A3B8', fontWeight: 500 }}>/ 10:00</span>
        </span>
      </div>
      <div style={{ display: 'flex', gap: '3px', height: '6px', width: '100%' }}>
        {Array.from({ length: 10 }).map((_, i) => {
          const segProgress = Math.max(0, Math.min(1, (blockSecs - i * 60) / 60));
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: '100%',
                backgroundColor: '#E2E8F0',
                borderRadius: '2px',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  width: `${segProgress * 100}%`,
                  height: '100%',
                  backgroundColor: '#10B981',
                  transition: 'width 0.3s ease'
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Clock & Local Context ──────────────────────────────────────────────────
function tzToCity(tz: string): string {
  // Extract city from IANA timezone, e.g. "America/Los_Angeles" -> "Los Angeles"
  // or "Asia/Karachi" -> "Karachi"
  const parts = tz.split('/');
  const city = parts[parts.length - 1].replace(/_/g, ' ');
  return city;
}

// ── Working days ───────────────────────────────────────────────────────────
// members.work_days holds ISO weekday numbers, 1 = Monday through 7 = Sunday.
// The day is always decided in the ORGANIZATION's timezone, not the device's,
// so a distributed team shares one answer to "is today a working day" — the
// same rule that already attributes tracked time to org days.

const WEEKDAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_FULL = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** ISO weekday (1-7) for `at` as seen in `tz`. Falls back to UTC on a bad zone. */
function isoWeekdayIn(tz: string | undefined, at: Date = getTrueServerNow()): number {
  let short: string;
  try {
    short = at.toLocaleDateString('en-US', { timeZone: tz || 'UTC', weekday: 'short' });
  } catch {
    short = at.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' });
  }
  const idx = WEEKDAY_SHORT.indexOf(short);
  return idx > 0 ? idx : 1;
}

/**
 * Whether tracking is allowed right now.
 *
 * A missing or empty schedule means "not configured", and an unconfigured
 * member must not be locked out — so it allows tracking. Only an explicit
 * list of days can block anything.
 */
function isWorkDayNow(workDays: number[] | undefined | null, tz: string | undefined, at: Date = getTrueServerNow()): boolean {
  if (!Array.isArray(workDays) || workDays.length === 0) return true;
  return workDays.includes(isoWeekdayIn(tz, at));
}

/** [1,2,3] -> "Mon, Tue, Wed" */
function workDaysLabel(workDays: number[] | undefined | null): string {
  if (!Array.isArray(workDays) || workDays.length === 0) return '';
  return [...workDays].sort((a, b) => a - b).map(d => WEEKDAY_SHORT[d] || '').filter(Boolean).join(', ');
}

function LocalClock({ orgTimezone }: { orgTimezone?: string }) {
  const [now, setNow] = useState(() => getTrueServerNow());

  useEffect(() => {
    const timer = setInterval(() => setNow(getTrueServerNow()), 1000);
    return () => clearInterval(timer);
  }, []);

  const tz = orgTimezone || 'UTC';
  const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: tz });
  const dateStr = now.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: tz });
  const cityStr = orgTimezone ? tzToCity(orgTimezone) : '';

  // Detect device timezone vs org timezone mismatch
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const tzMismatch = orgTimezone && deviceTz && deviceTz !== orgTimezone;

  return (
    <div className="local-context" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', borderLeft: '1px solid rgba(255,255,255,0.18)', paddingLeft: '0.625rem', margin: '0 0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#fff', fontWeight: 700, fontSize: '0.875rem', fontVariantNumeric: 'tabular-nums' }}>
        <span>{timeStr}</span>
        <span style={{ fontSize: '0.6875rem', opacity: 0.65, fontWeight: 400 }}>{dateStr}</span>
        {tzMismatch && (
          <span
            title={`Your device timezone (${deviceTz}) differs from your org timezone (${orgTimezone}). Tracked time is attributed to ${orgTimezone} days.`}
            style={{
              background: 'rgba(245, 158, 11, 0.16)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.35)',
              fontSize: '0.5625rem', fontWeight: 600, borderRadius: '4px', padding: '1px 5px',
              cursor: 'help', letterSpacing: '0.03em', lineHeight: 1.2
            }}
          >
            TZ ⚠
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.625rem', color: 'rgba(255,255,255,0.72)', marginTop: '0.15rem', whiteSpace: 'nowrap' }}>
        <Clock size={10} style={{ opacity: 0.8 }} />
        <span>Company Time{cityStr ? ` — ${cityStr}` : ''}</span>
      </div>
    </div>
  );
}

// ── App Footer (Auto-sync & Location) ──────────────────────────────────────────
function AppFooter({ lastSyncTime, isSyncing, onSync, isOnline }: {
  lastSyncTime: Date | null,
  isSyncing: boolean,
  onSync: () => void,
  isOnline: boolean
}) {
  const [version, setVersion] = useState<string>('...');
  const [loc, setLoc] = useState<string | null>(null);

  useEffect(() => {
    // 1. Get Version (Dynamically get from Tauri runtime, fallback to build-time injected version)
    const fetchVersion = async () => {
      try {
        const { getVersion } = await import('@tauri-apps/api/app');
        const v = await getVersion();
        if (v) {
          setVersion(v);
          return;
        }
      } catch {
        // Fallback if not running in Tauri window
      }
      setVersion((import.meta.env as any).VITE_APP_VERSION || '2.0.75');
    };
    fetchVersion();

    // 2. Get Location
    const fetchLoc = async () => {
      const locStr = await trackerAPI.getLocation();
      if (locStr) setLoc(locStr);
    };

    fetchLoc();
  }, []);

  const syncTimeStr = lastSyncTime
    ? lastSyncTime.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    : '';

  return (
    <footer className="app-footer">
      <div className="footer-left">
        <div className={`footer-sync-wrap ${!isOnline ? 'is-offline' : ''}`}>
          <button
            className={`footer-sync-btn ${isSyncing ? 'syncing' : ''} ${!isOnline ? 'disconnected' : ''}`}
            onClick={onSync}
            disabled={isSyncing}
            title={isOnline ? "Force refresh data from server" : "Offline - Click to try reconnecting"}
          >
            <RefreshCcw size={14} className={isSyncing ? 'animate-spin' : ''} />
          </button>
          <div className="footer-sync-text">
            <span className={`sync-status-indicator ${!isOnline ? 'offline' : ''}`}></span>
            {!isOnline ? 'Offline - Waiting for connection' : (lastSyncTime ? `Synced at ${syncTimeStr}` : 'Syncing...')}
          </div>
        </div>
      </div>

      <div className="footer-right">
        <div className="footer-meta-item">
          <Smartphone size={12} className="meta-icon" />
          <span className="footer-version">v{version}</span>
        </div>
        {loc && (
          <div className="footer-meta-item">
            <MapPin size={12} className="meta-icon" />
            <span className="footer-location">{loc}</span>
          </div>
        )}
      </div>
    </footer>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen: Settings
// ─────────────────────────────────────────────────────────────────────────────
function SettingsScreen({ user, onSave, onBack, onLogout, onDeleteAccount }: {
  user: User;
  onSave: (updated: Partial<User>) => Promise<boolean>;
  onBack: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<void>;
}) {
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  // A picked picture is held here, unsent, until Save Changes. Nothing reaches
  // storage or the database before that — picking and then leaving the screen
  // must leave no trace.
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);
  const [notifyTracking, setNotifyTracking] = useState(user.custom_fields?.notification_settings?.tracking_alerts ?? true);
  const [notifyScreenshots, setNotifyScreenshots] = useState(user.custom_fields?.notification_settings?.screenshot_alerts ?? true);
  const [notifyReminders, setNotifyReminders] = useState(user.custom_fields?.notification_settings?.tracking_reminders ?? true);
  const [closeBehavior] = useState<'quit' | 'minimize'>('quit');
  const [isSaving, setIsSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [orgName, setOrgName] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleDeleteAccount() {
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
    } catch (err: any) {
      setDeleteError(err.message || 'Failed to delete account. Please try again.');
      setDeleteLoading(false);
    }
  }

  useEffect(() => {
    // Sync to Rust on mount
    trackerAPI.setCloseBehavior(closeBehavior);
  }, []);

  // Fetch organization name on mount
  useEffect(() => {
    if (!user.organization_id) return;
    getSupabase().then(async (sb: any) => {
      const { data } = await sb
        .from('organizations')
        .select('name')
        .eq('id', user.organization_id)
        .maybeSingle();
      if (data?.name) setOrgName(data.name);
    });
  }, [user.organization_id]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Allow the same file to be picked again after a cancel.
    e.target.value = '';
    if (!file) return;

    setPendingAvatarPreview(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setPendingAvatarFile(file);
  }

  // The preview is a blob URL owned by this component; release it when the
  // screen goes away so the picked image is not held in memory.
  useEffect(() => {
    return () => {
      if (pendingAvatarPreview) URL.revokeObjectURL(pendingAvatarPreview);
    };
  }, [pendingAvatarPreview]);

  async function save() {
    setIsSaving(true);
    const updatedCustomFields = {
      ...(user.custom_fields || {}),
      notification_settings: {
        ...(user.custom_fields?.notification_settings || {}),
        tracking_alerts: notifyTracking,
        screenshot_alerts: notifyScreenshots,
        tracking_reminders: notifyReminders
      }
    };
    const patch: Partial<User> = {
      full_name: fullName,
      phone,
      work_phone: phone,
      personal_phone: phone,
      custom_fields: {
        ...updatedCustomFields,
        close_behavior: 'quit'
      }
    };

    // avatar_url is sent ONLY when a new picture was picked. Sending it every
    // time is what used to overwrite a portal-uploaded avatar with whatever
    // this screen happened to load at login — and blank it entirely for anyone
    // who had none.
    const previousAvatar = user.avatar_url || null;
    let uploadedPath: string | null = null;

    if (pendingAvatarFile) {
      setUploading(true);
      try {
        const sb = await getSupabase();
        const fileExt = pendingAvatarFile.name.split('.').pop();
        const filePath = `${user.organization_id}/${user.id}/${Date.now()}.${fileExt}`;
        const { error: uploadError } = await sb.storage
          .from('avatars')
          .upload(filePath, pendingAvatarFile);
        if (uploadError) throw uploadError;
        uploadedPath = filePath;
        patch.avatar_url = filePath;
      } catch (err: any) {
        console.error('Avatar upload failed:', err?.message);
        alert('Could not upload your picture. Your other changes were not saved either.');
        setUploading(false);
        setIsSaving(false);
        return;
      } finally {
        setUploading(false);
      }
    }

    const saved = await onSave(patch);

    if (saved && uploadedPath) {
      setPendingAvatarFile(null);
      // Replace means replace: drop the file this one supersedes, but only
      // after the new path is safely recorded. Cleanup failure is logged and
      // otherwise ignored — a leftover file is not worth failing a save over.
      if (previousAvatar && previousAvatar !== uploadedPath) {
        // remove() RESOLVES with an error rather than throwing, so a try/catch
        // around it sees nothing and a blocked delete passes silently. Read the
        // returned error instead.
        try {
          const sb = await getSupabase();
          const { error: removeErr } = await sb.storage
            .from('avatars')
            .remove([previousAvatar]);
          if (removeErr) {
            // Not surfaced: the new picture is saved and correct, and a
            // leftover file is not worth failing the save over.
            console.warn('Could not remove the previous avatar:', removeErr.message, previousAvatar);
          }
        } catch (err: any) {
          console.warn('Could not reach storage to remove the previous avatar:', err?.message);
        }
      }
    } else if (!saved && uploadedPath) {
      // The row was not updated, so nothing points at this file. Take it back
      // out rather than leaving it orphaned.
      try {
        const sb = await getSupabase();
        const { error: rollbackErr } = await sb.storage
          .from('avatars')
          .remove([uploadedPath]);
        if (rollbackErr) {
          console.warn('Could not remove the unsaved upload:', rollbackErr.message, uploadedPath);
        }
      } catch (err: any) {
        console.warn('Could not reach storage to remove the unsaved upload:', err?.message);
      }
    }

    trackerAPI.setCloseBehavior(closeBehavior);
    setIsSaving(false);
  }

  return (
    <div className="settings-screen">
      <header className="settings-header">
        <button onClick={onBack} className="settings-back-btn">
          <ArrowLeft size={20} />
        </button>
        <div className="settings-header-titles">
          <h2 className="heading-2">Settings</h2>
          <p className="text-muted">Personalize your experience</p>
        </div>
      </header>

      <div className="settings-content">
        {/* Profile Card */}
        <div className="settings-card profile-card">
          <div className="avatar-section">
            <div className="avatar-preview-container">
              {pendingAvatarPreview ? (
                <img src={pendingAvatarPreview} className="avatar-preview-large" alt="Selected profile picture" />
              ) : user.avatar_url ? (
                <SignedImage path={user.avatar_url} bucket="avatars" className="avatar-preview-large" />
              ) : (
                <div className="avatar-placeholder-large">
                  <UserIcon size={32} />
                </div>
              )}
              <button className="btn-avatar-edit" onClick={() => fileInputRef.current?.click()} title="Change Avatar">
                {uploading ? '...' : (
                  <img
                    src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/%3E%3Cpolyline points='17 8 12 3 7 8'/%3E%3Cline x1='12' y1='3' x2='12' y2='15'/%3E%3C/svg%3E"
                    alt="Upload"
                    style={{ width: '16px', height: '16px', display: 'block', margin: 'auto' }}
                  />
                )}
              </button>
              <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" style={{ display: 'none' }} />
            </div>
            <div className="profile-identity">
              <h3 className="profile-name">{fullName || 'Your Name'}</h3>
              <p className="profile-email">{user.email}</p>
              {orgName && (
                <p className="profile-org">{orgName}</p>
              )}
            </div>
          </div>
        </div>

        {/* Form Sections */}
        <div className="settings-form-container">
          <div className="settings-section">
            <div className="section-header">
              <UserIcon size={16} className="section-icon" />
              <h3 className="section-title">Personal Information</h3>
            </div>

            <div className="settings-group">
              <div className="field-group">
                <label className="field-label">Full Name</label>
                <div className="field-input-wrap">
                  <UserIcon size={14} className="field-icon" />
                  <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} className="field-input" placeholder="John Doe" />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Phone Number</label>
                <div className="field-input-wrap">
                  <Smartphone size={14} className="field-icon" />
                  <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} className="field-input" placeholder="+1 (555) 000-0000" />
                </div>
              </div>

              <div className="field-group">
                <label className="field-label">Email Address</label>
                <div className="field-input-wrap disabled">
                  <Mail size={14} className="field-icon" />
                  <input type="email" value={user.email} disabled className="field-input" />
                  <div className="verified-badge">
                    <ShieldCheck size={10} />
                    <span>VERIFIED</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="settings-section">
            <div className="section-header">
              <Bell size={16} className="section-icon" />
              <h3 className="section-title">Notifications</h3>
            </div>

            <div className="settings-group">
              <div className="toggle-row">
                <div className="toggle-info">
                  <span className="toggle-label">Tracking Alerts</span>
                  <span className="toggle-desc">Notify when tracking starts/stops</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={notifyTracking} onChange={e => setNotifyTracking(e.target.checked)} />
                  <span className="slider round"></span>
                </label>
              </div>

              {(user.plan_type === 'Premium' || user.plan_type === 'Trial') && (
                <div className="toggle-row">
                  <div className="toggle-info">
                    <span className="toggle-label">Screenshot Alerts</span>
                    <span className="toggle-desc">Notify on every screen capture</span>
                  </div>
                  <label className="switch">
                    <input type="checkbox" checked={notifyScreenshots} onChange={e => setNotifyScreenshots(e.target.checked)} />
                    <span className="slider round"></span>
                  </label>
                </div>
              )}

              <div className="toggle-row">
                <div className="toggle-info">
                  <span className="toggle-label">Tracking Reminders</span>
                  <span className="toggle-desc">Nudge if I'm not tracking time</span>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={notifyReminders} onChange={e => setNotifyReminders(e.target.checked)} />
                  <span className="slider round"></span>
                </label>
              </div>
            </div>
          </div>

          <div className="settings-footer">
            {/* Save and Log Out share a row: both are everyday actions and
                neither needs the full width of the panel. */}
            <div className="settings-footer-row">
              <button onClick={save} disabled={isSaving || uploading} className="btn btn-primary btn-save">
                <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
              </button>
              <button onClick={() => { onBack(); onLogout(); }} className="btn-logout-settings">
                <span>Log Out</span>
              </button>
            </div>

            {/* Deleting an account is irreversible, so it sits on its own line
                rather than a click away from Save. Owners are blocked from
                self-deleting in the app to prevent accidental org lockout. */}
            {user.role?.toLowerCase() !== 'owner' && (
              <button
                onClick={() => { setShowDeleteConfirm(true); setDeleteError(null); }}
                className="btn-delete-account"
              >
                <Trash2 size={15} />
                <span>Delete My Account</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Delete Account Confirmation Modal */}
      {showDeleteConfirm && user.role?.toLowerCase() !== 'owner' && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ background: '#ffffff', borderRadius: 18, padding: '2rem 1.75rem 1.75rem', maxWidth: 360, width: '100%', boxShadow: '0 24px 64px rgba(15,23,42,0.28)', border: '1px solid #e2e8f0' }}>
            <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
              {/* Two rings around the icon so the warning reads before the
                  words do, without the flat pink circle it had before. */}
              <div style={{ width: 68, height: 68, margin: '0 auto 1.125rem', borderRadius: '50%', background: 'rgba(239,68,68,0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'rgba(239,68,68,0.13)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Trash2 size={24} strokeWidth={2} style={{ color: '#dc2626' }} />
                </div>
              </div>
              <h3 style={{ fontWeight: 700, fontSize: '1.125rem', letterSpacing: '-0.01em', color: '#0f172a', margin: '0 0 0.5rem' }}>Delete Account?</h3>
              <p style={{ fontSize: '0.8125rem', color: '#64748b', lineHeight: 1.6, margin: 0 }}>
                This will permanently delete your account and all associated tracked time, screenshots, and activity data.
                <br />
                <strong style={{ color: '#dc2626' }}>This cannot be undone.</strong>
              </p>
            </div>
            {deleteError && (
              <p style={{ color: '#b91c1c', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: 8, padding: '0.5rem 0.625rem', fontSize: '0.75rem', lineHeight: 1.45, textAlign: 'center', marginBottom: '0.875rem' }}>{deleteError}</p>
            )}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleteLoading}
                style={{ flex: 1, padding: '0.6875rem', borderRadius: 10, border: '1px solid #86efac', background: '#dcfce7', color: '#15803d', fontWeight: 700, fontSize: '0.875rem', cursor: deleteLoading ? 'not-allowed' : 'pointer', opacity: deleteLoading ? 0.6 : 1, transition: 'all 0.15s ease' }}
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deleteLoading}
                style={{ flex: 1, padding: '0.6875rem', borderRadius: 10, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, fontSize: '0.875rem', cursor: deleteLoading ? 'not-allowed' : 'pointer', opacity: deleteLoading ? 0.7 : 1, transition: 'all 0.15s ease' }}
              >
                {deleteLoading ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SupportScreen({ user, onBack }: { user: User; onBack: () => void }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const sb = await getSupabase();
      const { error: submitError } = await sb.from('support_tickets').insert({
        user_id: user.id,
        organization_id: user.organization_id,
        subject,
        message,
      });
      if (submitError) throw submitError;
      setSent(true);
    } catch (err: any) {
      setError('Unable to send message. Please try again later or contact support directly.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="support-screen">
      <header className="settings-header">
        <button onClick={onBack} className="settings-back-btn">
          <ArrowLeft size={20} />
        </button>
        <div>
          <h2 className="heading-2">Support & Help</h2>
          <p className="text-muted" style={{ fontSize: '0.6875rem', marginTop: '0.125rem' }}>How can we help you today?</p>
        </div>
      </header>

      <div className="settings-content" style={{ padding: '1.5rem' }}>
        <AnimatePresence mode="wait">
          {sent ? (
            <motion.div
              key="success"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="support-success"
              style={{ textAlign: 'center', padding: '2rem 1rem' }}
            >
              <div className="success-icon-wrap" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'center' }}>
                <div style={{ background: 'var(--success-bg)', color: 'var(--success)', padding: '1rem', borderRadius: '50%' }}>
                  <CheckCircle2 size={48} />
                </div>
              </div>
              <h3 className="heading-3">Message Sent!</h3>
              <p className="text-muted" style={{ marginTop: '0.5rem', marginBottom: '1.5rem' }}>
                Thank you for reaching out. Our support team will get back to you at <strong>{user.email}</strong> as soon as possible.
              </p>
              <button onClick={onBack} className="btn btn-primary" style={{ width: '100%' }}>
                Back to Dashboard
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="form"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="support-options" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '2rem' }}>
                <div className="support-option-card" style={{
                  background: 'var(--card-bg)',
                  border: '1px solid var(--border-light)',
                  padding: '1rem',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}>
                  <LifeBuoy size={20} style={{ color: 'var(--accent)', marginBottom: '0.5rem' }} />
                  <h4 style={{ fontSize: '0.875rem', fontWeight: 600, margin: 0 }}>Guides</h4>
                  <p style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>Help documentation</p>
                </div>
                <div className="support-option-card" style={{
                  background: 'var(--card-bg)',
                  border: '1px solid var(--border-light)',
                  padding: '1rem',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}>
                  <MessageSquare size={20} style={{ color: 'var(--success)', marginBottom: '0.5rem' }} />
                  <h4 style={{ fontSize: '0.875rem', fontWeight: 600, margin: 0 }}>Chat</h4>
                  <p style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)', marginTop: '0.25rem' }}>Talk to an agent</p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="support-form">
                <div className="field-group">
                  <label className="field-label">Subject</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={e => setSubject(e.target.value)}
                    className="field-input"
                    placeholder="Briefly describe your issue"
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Message</label>
                  <textarea
                    required
                    value={message}
                    onChange={e => setMessage(e.target.value)}
                    className="field-input"
                    style={{ minHeight: '120px', paddingTop: '0.75rem', resize: 'none' }}
                    placeholder="Tell us more about what's happening..."
                  />
                </div>

                {error && (
                  <div className="alert alert-warning" style={{ marginBottom: '1rem' }}>
                    <ShieldAlert size={14} /><span>{error}</span>
                  </div>
                )}

                <button type="submit" disabled={sending} className="btn btn-primary" style={{ width: '100%', marginTop: '0.5rem' }}>
                  {sending ? 'Sending...' : 'Send Message'}
                  {!sending && <Send size={16} style={{ marginLeft: '0.5rem' }} />}
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export default function App() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const [screen, setScreen] = useState<Screen>('login');
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const activeProjectRef = useRef<Project | null>(null);
  const projectsRef = useRef<Project[]>([]);
  useEffect(() => {
    activeProjectRef.current = activeProject;
  }, [activeProject]);
  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);
  const [isTracking, setIsTracking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);
  const [liveElapsed, setLiveElapsed] = useState<number>(0);
  const sessionElapsedRef = useRef<number>(0);
  /**
   * When the tracker last proved it was still recording.
   *
   * The live counter is a plain wall-clock timer: left to itself it has no idea
   * whether anything is reaching the cache or the server. When sampling stalls —
   * a machine that has gone to sleep, a sampler thread that has died, a session
   * closed underneath the UI — it used to carry on inventing time that nothing
   * would ever account for. A member accrued nearly five hours overnight that
   * way and was then stopped by his daily limit on half a day of real work.
   * Samples arrive once a minute, so anything past a few of those is a stall.
   */
  const lastSampleAtRef = useRef<number>(0);
  /** Samples arrive once a minute; five minutes of silence is a stall. */
  const SAMPLE_STALL_MS = 5 * 60_000;
  const stallLoggedRef = useRef<boolean>(false);
  const sessionStartTodaySecsRef = useRef<number | null>(null);

  const [sessionId, _setSessionId] = useState<string | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const lastIdleSessionIdRef = useRef<string | null>(null);
  const setSessionId = (id: string | null) => {
    sessionIdRef.current = id;
    _setSessionId(id);
  };
  const [rememberMe, setRememberMe] = useState(true);
  const [trackingError, setTrackingError] = useState<string | null>(null);

  useEffect(() => {
    if (isOnline && (trackingError?.includes('offline') || trackingError?.includes('Network error'))) {
      setTrackingError(null);
    }
  }, [isOnline, trackingError]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const idleMinutesRef = useRef(0);
  const isHandlingIdleRef = useRef(false); // guard against double-fire on listener re-subscription

  // ─── Block-aligned idle tracking ────────────────────────────────────────────
  // Idle is evaluated per 10-minute block, not as a rolling countdown from the
  // last active minute. A block that closes with at least one active minute is
  // kept whole; a block that closes completely blank is what triggers idle.
  //
  // Every session gets its own blocks, counted from the moment it started — a
  // session beginning at 09:04 has blocks 09:04–09:14, 09:14–09:24, and so on.
  // So a session always gets a full ten minutes to prove activity, and can never
  // be judged (or closed) on a boundary from a block that began before it did.
  // One active minute at 09:11 keeps the whole 09:04–09:14 block.
  const BLOCK_MS = 10 * 60 * 1000;
  const sessionAnchorMsRef = useRef<number | null>(null);  // epoch ms this session's blocks count from
  const currentBlockIdRef = useRef<number | null>(null);   // block index within the session
  const blockHadActivityRef = useRef(false);               // ...and whether it has seen input
  const blankBlockCountRef = useRef(0);                    // consecutive fully-blank blocks
  const lastActiveBlockEndRef = useRef<number | null>(null); // epoch ms; discard/resume point
  // Idle closes the session outright rather than pausing it, so resuming has to
  // open a fresh one. A session then never contains a hole — the time it spans
  // always equals the time it is credited.
  const idleClosedSessionRef = useRef(false);
  const pendingIdleDiscardRef = useRef<Promise<void> | null>(null); // tracks in-flight idle discard
  // Tracks continuous zero-activity minutes for the org-level absolute auto-terminate cutoff.
  // This counter is independent of keep_idle_mode — it increments on EVERY 0% sample regardless
  // of whether the user is set to "Always Keep" idle. Resets to 0 on any active sample.
  const absoluteIdleRef = useRef(0);
  const isAutoTerminatingRef = useRef(false); // guard against duplicate auto-terminate calls
  const isFetchingStatsRef = useRef(false); // persistent concurrency guard for stats fetching
  // After a limit-triggered stop, holds the minimum todaySeconds to display so the DB lag
  // cannot push the display below the snapped limit value. Expires after 30s.
  const limitFloorRef = useRef<{ projectId: string; minTodaySecs: number; expiresAt: number; dateStr?: string } | null>(null);
  const [limitReachedModal, setLimitReachedModal] = useState<{
    type: 'daily' | 'weekly' | 'non_work_day';
    limitHours?: number;
    projectName?: string;
    /** non_work_day only: the day it actually is, in org time. */
    dayName?: string;
    /** non_work_day only: the days the member is scheduled for. */
    scheduleLabel?: string;
  } | null>(null);

  // Auto-focus window, set always-on-top, and handle keyboard shortcuts when limit modal triggers
  useEffect(() => {
    if (!limitReachedModal) return;

    trackerAPI.focusWindow?.(true);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        trackerAPI.setAlwaysOnTop?.(false);
        setLimitReachedModal(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      trackerAPI.setAlwaysOnTop?.(false);
    };
  }, [limitReachedModal]);

  const [idlePaused, setIdlePaused] = useState(false);
  const [liveIdleSeconds, setLiveIdleSeconds] = useState(0); // live idle tracking for current session
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const realtimeRef = useRef<any>(null);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [isForcedUpdate, setIsForcedUpdate] = useState(false);
  const [updateErrorMsg, setUpdateErrorMsg] = useState<string | null>(null);
  const memberSubscriptionRef = useRef<any>(null);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(() => {
    const stored = localStorage.getItem('lastSyncTime');
    return stored ? new Date(stored) : null;
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [orgTimezone, setOrgTimezone] = useState<string>('UTC');
  // Linux: set when rdev fails to open /dev/input/* (user not in `input` group)
  const [linuxInputError, setLinuxInputError] = useState(false);
  const [linuxWaylandWarning, setLinuxWaylandWarning] = useState(false);
  // Last successfully resolved org timezone. Held in a ref (not state) so
  // fetchDashboardStats can read it without a stale-closure problem, and kept
  // null until genuinely known so "unresolved" is distinguishable from "UTC".
  const orgTimezoneRef = useRef<string | null>(null);
  // Org-local date string ('YYYY-MM-DD') that the on-screen totals belong to,
  // used to detect the payroll day rolling over while the app stays open.
  const orgDayRef = useRef<string | null>(null);
  // Seconds the live counter actually ticked on the org day in tickDayRef.
  // Used by the rollover handler so a session left running through sleep is
  // not credited with wall-clock time since midnight that was never tracked.
  const tickDayRef = useRef<string | null>(null);
  const tickSecsOnDayRef = useRef<number>(0);

  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      await trackerAPI.syncNow();
      if (user) await fetchDashboardStats(user.id, projects);
      setIsOnline(true);
      const now = new Date();
      setLastSyncTime(now);
      localStorage.setItem('lastSyncTime', now.toISOString());
    } catch (e: any) {
      console.error('[App] Sync failed:', e);
      const errMsg = e.toString();
      if (errMsg.includes('transport error') || errMsg.includes('Dns Failed')) {
        setIsOnline(false);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  // Keep a ref of notification settings for listeners/intervals to avoid stale closures
  const settingsRef = useRef(user?.custom_fields?.notification_settings);
  useEffect(() => {
    settingsRef.current = user?.custom_fields?.notification_settings;
  }, [user?.custom_fields?.notification_settings]);

  useEffect(() => {
    trackerAPI.setCloseBehavior('quit');
  }, []);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isTracking) {
        // Use the non-async version or fire and forget if necessary, 
        // but for Tauri/Browser we want to attempt closure.
        trackerAPI.stopTracking();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isTracking]);

  async function fetchDashboardStats(userId: string, currentProjects: Project[]) {
    if (isFetchingStatsRef.current) return;
    isFetchingStatsRef.current = true;
    try {
      const sb = await getSupabase();

      // Resolve the org timezone — it defines the payroll day boundary.
      // This must NEVER silently fall back to a guess: bucketing the day in the
      // wrong timezone attributes yesterday evening's tracked time to today, and
      // because the resolved value is baked into todaySeconds (a stored number,
      // not a render-time lookup) a single bad read stays wrong for the whole
      // session. One query now returns both the org id and its settings, using
      // the same embedded join the login/restore paths already rely on.
      // Uses the userId parameter, not the stale closure `user`.
      const { data: memberData, error: memberErr } = await sb
        .from('members')
        .select('organization_id, organizations(settings)')
        .eq('id', userId)
        .maybeSingle();

      if (memberErr) console.error('[stats] member/org lookup failed:', memberErr);

      const orgObj = Array.isArray(memberData?.organizations) ? memberData?.organizations[0] : memberData?.organizations;
      const orgTimezone =
        (orgObj as any)?.settings?.orgTimezone
        || orgTimezoneRef.current
        || user?.organization_settings?.orgTimezone;

      // With no known boundary we cannot compute "today" at all. Leave the totals
      // already on screen untouched and retry on the next refresh — a stale number
      // is recoverable, a confidently wrong payroll number is not.
      if (!orgTimezone) {
        console.error('[stats] org timezone unresolved — skipping stats computation');
        return;
      }

      orgTimezoneRef.current = orgTimezone;
      setOrgTimezone(orgTimezone);

      const now = getTrueServerNow();
      const todayInOrg = getOrgBusinessDate(orgTimezone);

      // Start of current week in orgTimezone (Monday)
      const [y, mo, d] = todayInOrg.split('-').map(Number);
      const baseMidnight = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
      const dayOfWeek = parseInt(baseMidnight.toLocaleDateString('en-US', { timeZone: orgTimezone, weekday: 'short' }) === 'Sun' ? '7' :
          ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(baseMidnight.toLocaleDateString('en-US', { timeZone: orgTimezone, weekday: 'short' })).toString());
      const daysToLastMon = dayOfWeek - 1; // days since Monday
      
      // Calculate Monday's date string in orgTimezone
      const monD = new Date(Date.UTC(y, mo - 1, d - daysToLastMon, 12, 0, 0));
      const monDateStr = monD.toLocaleDateString('en-CA', { timeZone: orgTimezone });
      
      // Exact integer binary search for Monday's midnight in orgTimezone
      const weekStartUtc = orgLocalToUtc(monDateStr, 'start', orgTimezone);
      const weekStartIso = weekStartUtc.toISOString();

      const todayStr = todayInOrg;

      // 1. Fetch user's sessions for this week (needed by both block_records and fallback paths)
      const { data: sessionData, error: sessionErr } = await sb
        .from('sessions')
        .select('id, project_id, started_at, ended_at, manual')
        .eq('user_id', userId)
        .gte('started_at', weekStartIso);

      if (sessionErr) throw sessionErr;

      const sessionMap = new Map<string, string>();
      const sessionIds: string[] = [];
      for (const s of (sessionData || [])) {
        sessionMap.set(s.id, s.project_id);
        sessionIds.push(s.id);
      }

      // ── Fetch block_records for this week (single source of truth) ──────────
      // block_records are written by the Rust tracker every 10 minutes.
      // Each credited=true block = 10 minutes of productive time.
      // business_date is already in org timezone (stamped at ingest time).
      // No JS-side idle re-derivation, no minute deduplication needed.

      const { data: blockData, error: blockErr } = await sb
        .from('block_records')
        .select('block_start, block_end, business_date, active_seconds, activity_percent, credited, session_id')
        .in('session_id', sessionIds.length > 0 ? sessionIds : ['00000000-0000-0000-0000-000000000000'])
        .gte('block_start', weekStartIso);

      const useBlocks = !blockErr && blockData && blockData.length > 0;

      const statsMap: Record<string, any> = {};
      currentProjects.forEach(p => {
        statsMap[p.id] = { todaySeconds: 0, weeklySeconds: 0, weeklyIdleSeconds: 0, totalActivity: 0, sampleCount: 0, keptIdleSeconds: 0 };
      });

      if (useBlocks) {
        // ── Block-records path (new data model) ────────────────────────────────
        (blockData || []).forEach((b: any) => {
          const pid = sessionMap.get(b.session_id);
          if (!pid || !statsMap[pid]) return;

          // Compute exact block duration (in seconds, capped at 600s)
          const startMs = new Date(b.block_start).getTime();
          const endMs = b.block_end ? new Date(b.block_end).getTime() : startMs + 600000;
          const blockDurationSecs = Math.max(0, Math.min(600, Math.round((endMs - startMs) / 1000)));

          const blockStartStr = b.block_start
            ? new Date(b.block_start).toLocaleDateString('en-CA', { timeZone: orgTimezone })
            : null;
          // Block belongs to today only if its block_start is today in org timezone
          const isToday = blockStartStr ? (blockStartStr === todayStr) : (b.business_date === todayStr);

          if (b.credited) {
            statsMap[pid].weeklySeconds += blockDurationSecs;
            statsMap[pid].totalActivity += (b.activity_percent ?? 0);
            statsMap[pid].sampleCount++;

            if (isToday) {
              statsMap[pid].todaySeconds += blockDurationSecs;
            }
          } else {
            statsMap[pid].weeklyIdleSeconds += blockDurationSecs;
            if (isToday) {
              statsMap[pid].keptIdleSeconds += blockDurationSecs;
            }
          }
        });

      } else {
        // ── Fallback: activity_samples (historical data before migration) ──────
        let allSamples: any[] = [];
        const PAGE_SIZE = 1000;
        let hasMore = true;
        let page = 0;

        if (sessionIds.length > 0) {
          while (hasMore && page < 50) {
            const { data: _samples, error: _sampleError } = await sb
              .from('activity_samples')
              .select(`recorded_at, idle, activity_percent, session_id`)
              .in('session_id', sessionIds)
              .gte('recorded_at', weekStartIso)
              .order('recorded_at', { ascending: true })
              .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);

            if (_sampleError) throw _sampleError;
            if (_samples && _samples.length > 0) {
              allSamples.push(..._samples.map((s: any) => ({
                ...s,
                sessions: { project_id: sessionMap.get(s.session_id) }
              })));
            }
            if (!_samples || _samples.length < PAGE_SIZE) hasMore = false;
            page++;
          }
        }

        // Minute dedup + per-project aggregation (legacy path, unchanged)
        const minuteMap = new Map<string, any>();
        (allSamples || []).forEach(s => {
          const minute = s.recorded_at ? s.recorded_at.substring(0, 16) : '';
          if (!minute) return;
          const key = `${s.session_id}_${minute}`;
          const existing = minuteMap.get(key);
          if (!existing) {
            minuteMap.set(key, s);
          } else {
            const isIdle = existing.idle === true || s.idle === true;
            const activity = isIdle ? 0 : Math.max(existing.activity_percent ?? 0, s.activity_percent ?? 0);
            minuteMap.set(key, { ...existing, ...s, idle: isIdle, activity_percent: activity });
          }
        });
        const dedupedSamples = Array.from(minuteMap.values());
        const idleLimit = user?.idle_limit ?? 10;
        const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: orgTimezone, year: 'numeric', month: '2-digit', day: '2-digit' });

        const samplesByProject = new Map<string, any[]>();
        dedupedSamples.forEach(s => {
          const pid = s.sessions?.project_id;
          if (!pid || !statsMap[pid]) return;
          if (!samplesByProject.has(pid)) samplesByProject.set(pid, []);
          samplesByProject.get(pid)!.push(s);
        });

        samplesByProject.forEach((projectSamples, pid) => {
          const sorted = projectSamples.sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
          let currentBlock: any[] = [];
          const countedAsIdle = new Set<string>();
          for (let i = 0; i < sorted.length; i++) {
            const s = sorted[i]; const prev = i > 0 ? sorted[i - 1] : null;
            const gapMs = prev ? (new Date(s.recorded_at).getTime() - new Date(prev.recorded_at).getTime()) : 0;
            const isContiguous = prev && gapMs <= 125000;
            if (s.idle && isContiguous) { currentBlock.push(s); }
            else if (s.idle && !prev) { currentBlock = [s]; }
            else if (s.idle && !isContiguous) {
              if (currentBlock.length >= idleLimit) currentBlock.forEach(b => countedAsIdle.add(b.recorded_at));
              currentBlock = [s];
            } else {
              if (currentBlock.length >= idleLimit) currentBlock.forEach(b => countedAsIdle.add(b.recorded_at));
              currentBlock = [];
            }
          }
          if (currentBlock.length >= idleLimit) currentBlock.forEach(b => countedAsIdle.add(b.recorded_at));
          sorted.forEach(samp => {
            const dateStr = fmt.format(new Date(samp.recorded_at));
            const isIdle = countedAsIdle.has(samp.recorded_at);
            statsMap[pid].weeklySeconds += 60;
            if (isIdle) statsMap[pid].weeklyIdleSeconds += 60;
            if (dateStr === todayStr) {
              statsMap[pid].todaySeconds += 60;
              if (isIdle) statsMap[pid].keptIdleSeconds += 60;
            }
            statsMap[pid].totalActivity += (samp.activity_percent ?? 0);
            statsMap[pid].sampleCount++;
          });
        });
      }

      // ── Manual sessions: add elapsed duration directly ───────────────────────
      // Manual time entries (created from admin portal) have no block_records.
      // We compute their duration from started_at / ended_at and add to statsMap.
      const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: orgTimezone, year: 'numeric', month: '2-digit', day: '2-digit' });
      for (const s of (sessionData || [])) {
        if (s.manual !== true) continue;
        const pid = s.project_id;
        if (!pid || !statsMap[pid]) continue;
        const startMs = new Date(s.started_at).getTime();
        const endMs = s.ended_at ? new Date(s.ended_at).getTime() : Date.now();
        const durationSecs = Math.max(0, Math.round((endMs - startMs) / 1000));
        statsMap[pid].weeklySeconds += durationSecs;
        // Credit to today if the session's start date (in org timezone) is today
        const sessionDate = dateFormatter.format(new Date(s.started_at));
        if (sessionDate === todayStr) {
          statsMap[pid].todaySeconds += durationSecs;
        }
      }

      // Apply limit floor: after a limit-triggered stop, DB rounding or lag must never drop below the reached limit.
      // Check in-memory floor as well as persisted floor for today. Floor strictly expires at midnight in org timezone.
      const floor = limitFloorRef.current;
      const floorActive = floor !== null && floor.dateStr === todayStr && Date.now() < floor.expiresAt;
      if (floor !== null && !floorActive) limitFloorRef.current = null; // expire

      const updatedProjects = currentProjects.map(p => {
        const stat = statsMap[p.id];
        if (!stat) return { ...p, stats: { todaySeconds: 0, weeklySeconds: 0, weeklyIdleSeconds: 0, activityPercent: 0, keptIdleSeconds: 0, dateStr: todayStr } };

        let storedToday = 0;
        try {
          const v = localStorage.getItem(`trackowl_today_${todayStr}_${p.id}`);
          if (v) storedToday = Number(v) || 0;
        } catch (_) {}

        let storedFloor = 0;
        try {
          const val = localStorage.getItem(`trackowl_limit_floor_${todayStr}_${p.id}`);
          if (val) storedFloor = Number(val) || 0;
        } catch (_) {}

        const activeFloorSecs = (floorActive && floor!.projectId === p.id)
          ? Math.max(floor!.minTodaySecs, storedFloor)
          : storedFloor;

        // Check if there are any sessions in DB today for this project, or if we are actively tracking it now
        const hasSessionToday = (sessionData || []).some((s: any) => {
          if (s.project_id !== p.id) return false;
          const sDate = dateFormatter.format(new Date(s.started_at));
          return sDate === todayStr;
        });
        const isActivelyTrackingThis = isTracking && (activeProjectRef.current?.id === p.id || activeProject?.id === p.id);

        // If DB has 0 sessions today AND user is not currently tracking this project,
        // any storedToday or activeFloorSecs in localStorage is stale contamination from a previous day.
        if (!hasSessionToday && !isActivelyTrackingThis && stat.todaySeconds === 0) {
          if (storedToday > 0 || storedFloor > 0) {
            console.warn(`[stats] Clearing stale leftover localStorage for project ${p.name} on ${todayStr} (storedToday=${storedToday}s, storedFloor=${storedFloor}s)`);
            try {
              localStorage.removeItem(`trackowl_today_${todayStr}_${p.id}`);
              localStorage.removeItem(`trackowl_limit_floor_${todayStr}_${p.id}`);
            } catch (_) {}
            storedToday = 0;
          }
        }

        // Only consider in-memory p.stats?.todaySeconds if it belongs to today's org date
        const memoryToday = (p.stats?.dateStr === todayStr) ? (p.stats.todaySeconds || 0) : 0;

        const effectiveFloor = (!hasSessionToday && !isActivelyTrackingThis && stat.todaySeconds === 0)
          ? 0
          : activeFloorSecs;

        // Today's tracked time must be monotonic within today's date in org timezone
        const todaySeconds = Math.max(
          stat.todaySeconds,
          memoryToday,
          storedToday,
          effectiveFloor
        );

        // Keep localStorage in sync with the latest authoritative maximum
        try {
          localStorage.setItem(`trackowl_today_${todayStr}_${p.id}`, String(todaySeconds));
        } catch (_) {}

        // For weekly: add the un-synced today difference to stat.weeklySeconds
        const liveTodayDiff = Math.max(0, todaySeconds - stat.todaySeconds);
        const weeklySeconds = stat.weeklySeconds + liveTodayDiff;

        return {
          ...p,
          stats: {
            todaySeconds,
            weeklySeconds,
            weeklyIdleSeconds: stat.weeklyIdleSeconds,
            keptIdleSeconds: stat.keptIdleSeconds,
            activityPercent: stat.sampleCount > 0
              ? Math.round(stat.totalActivity / stat.sampleCount)
              : 0,
            dateStr: todayStr
          }
        };
      });
      setProjects(updatedProjects);
      projectsRef.current = updatedProjects;
      setIsOnline(true);

      const activeProjId = activeProjectRef.current?.id || activeProject?.id;
      if (activeProjId) {
        const freshActive = updatedProjects.find(p => p.id === activeProjId);
        if (freshActive) {
          setActiveProject(freshActive);
          activeProjectRef.current = freshActive;

          // Reconcile client timer with authoritative DB credited time if tracking and lagging behind
          if (isTracking && !isPausedRef.current && freshActive?.stats?.todaySeconds) {
            if (sessionElapsedRef.current < freshActive.stats.todaySeconds) {
              console.warn(`[stats] Reconciling sessionElapsedRef (${sessionElapsedRef.current}s) with authoritative DB todaySeconds (${freshActive.stats.todaySeconds}s)`);
              const diff = freshActive.stats.todaySeconds - sessionElapsedRef.current;
              sessionElapsedRef.current = freshActive.stats.todaySeconds;
              if (sessionStartTodaySecsRef.current !== null) {
                sessionStartTodaySecsRef.current += diff;
              }
              setLiveElapsed(freshActive.stats.todaySeconds);
            }
          }
        }
      }


      setLastSyncTime(now);
      localStorage.setItem('lastSyncTime', now.toISOString());
    } catch (err: any) {
      console.error('fetchStats error:', err);
      const errMsg = err.toString();
      if (errMsg.includes('transport error') || errMsg.includes('Dns Failed')) {
        setIsOnline(false);
      }
    } finally {
      isFetchingStatsRef.current = false;
    }
  }

  useEffect(() => {
    const saved = loadSession();
    if (!saved) return;

    getSupabase().then(async (sb: any) => {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { clearSession(); return; }

      let { data: member } = await sb.from('members')
        .select('*, organizations(plan_type, settings)')
        .eq('auth_user_id', session.user.id)
        .single();

      if (!member && session.user.email) {
        const { data: byEmail } = await sb.from('members')
          .select('*, organizations(plan_type, settings)')
          .eq('email', session.user.email)
          .single();
        if (byEmail && !byEmail.auth_user_id) {
          await sb.from('members').update({ auth_user_id: session.user.id }).eq('id', byEmail.id);
          member = { ...byEmail, auth_user_id: session.user.id };
        }
      }

      if (member) {
        const tz = await syncTimezone(sb, member.id, member.timezone);
        const orgObj = Array.isArray(member.organizations) ? member.organizations[0] : member.organizations;
        const orgSettings = orgObj?.settings || {};
        const orgPlanType = orgObj?.plan_type || 'Basic';
        const userObj: User = {
          id: member.id,
          email: member.email,
          full_name: member.full_name,
          role: member.role,
          weekly_limit: member.weekly_limit,
          daily_limit: member.daily_limit,
          work_days: member.work_days,
          idle_limit: member.idle_limit,
          idle_enabled: member.idle_enabled,
          keep_idle_mode: member.keep_idle_mode,
          tracking_enabled: member.tracking_enabled,
          avatar_url: member.avatar_url,
          organization_id: member.organization_id,
          timezone: tz || undefined,
          keep_idle: member.keep_idle,
          phone: member.phone,
          custom_fields: member.custom_fields || {},
          plan_type: orgPlanType,
          organization_settings: orgSettings
        };
        console.log('USER LOADED (Session)');
        // Seed the payroll day boundary from settings already fetched with the
        // member row, so the first stats computation never has to guess it.
        const restoredTz = orgSettings?.orgTimezone;
        if (restoredTz) {
          orgTimezoneRef.current = restoredTz;
          setOrgTimezone(restoredTz);
        }
        setUser(userObj);
        const { data: projs } = await sb.from('projects')
          .select('*, project_members!inner(member_id)')
          .eq('project_members.member_id', userObj.id);
        const projectsList = projs || [];
        const orgTzStr: string = (restoredTz as string) || orgTimezoneRef.current || 'UTC';
        const todayKey = getOrgBusinessDate(orgTzStr);

        // Clean up any stale localStorage tracker keys older than 7 days
        try {
          const cutoffStr = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && (k.startsWith('trackowl_today_') || k.startsWith('trackowl_limit_floor_'))) {
              const parts = k.split('_');
              const datePart = parts[2];
              if (datePart && datePart < cutoffStr) {
                localStorage.removeItem(k);
              }
            }
          }
        } catch (_) {}

        // Pre-seed projects with today's tracked time so refresh never flickers to 0 or loses time
        const seededList = projectsList.map((p: any) => {
          let storedToday = 0;
          try {
            const v = localStorage.getItem(`trackowl_today_${todayKey}_${p.id}`);
            if (v) storedToday = Number(v) || 0;
          } catch (_) {}
          return {
            ...p,
            stats: {
              todaySeconds: storedToday,
              weeklySeconds: storedToday,
              weeklyIdleSeconds: 0,
              activityPercent: 0,
              keptIdleSeconds: 0,
              dateStr: todayKey
            }
          };
        });

        setProjects(seededList);
        setScreen('projects');
        fetchAndSubscribeTodos(userObj.id);
        reconcileOrphanedSessions(userObj.id);
        fetchDashboardStats(userObj.id, seededList);
      } else {
        clearSession();
      }
    });
  }, []); // Run once on mount

  // ── Auto-Seal Ghost Sessions from Crashes/Power Cuts/Sleep ───────────────────
  async function reconcileOrphanedSessions(userId: string) {
    try {
      const sb = await getSupabase();
      try {
        await sb.rpc('rpc_auto_terminate_inactive_sessions');
      } catch (_) {}

      const { data: openSessions } = await sb
        .from('sessions')
        .select('id, started_at')
        .eq('user_id', userId)
        .is('ended_at', null);

      if (!openSessions || openSessions.length === 0) return;

      console.log(`[App] Found ${openSessions.length} unended ghost sessions for user. Auto-sealing...`);

      for (const session of openSessions) {
        const { data: latestBlock } = await sb
          .from('block_records')
          .select('block_end')
          .eq('session_id', session.id)
          .order('block_end', { ascending: false })
          .limit(1)
          .maybeSingle();

        let endedAt = latestBlock?.block_end;

        if (!endedAt) {
          const { data: latestSample } = await sb
            .from('activity_samples')
            .select('recorded_at')
            .eq('session_id', session.id)
            .order('recorded_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          endedAt = latestSample?.recorded_at;
        }

        if (!endedAt) {
          const startDate = new Date(session.started_at);
          endedAt = new Date(startDate.getTime() + 60000).toISOString();
        }

        await sb
          .from('sessions')
          .update({ ended_at: endedAt })
          .eq('id', session.id);

        console.log(`[App] Sealed ghost session ${session.id} at ${endedAt}`);
      }
    } catch (err) {
      console.warn('[App] Reconcile ghost sessions skipped:', err);
    }
  }

  // ── Listen for System Sleep/Hibernation Interruption from Rust ───────────────
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    if (trackerAPI.onTrackingInterruptedSleep) {
      trackerAPI.onTrackingInterruptedSleep(async () => {
        console.log('[App] ⚠️ Tracking interrupted due to system sleep/hibernate. Auto-stopping session...');
        trackerAPI.showNotification(
          'Tracking Interrupted',
          'Your tracking session was automatically saved and stopped because your computer entered sleep or hibernation.'
        );
        await handleStop();
        setTrackingError('Tracking was automatically stopped because your computer entered sleep or hibernation mode.');
      })?.then((u: any) => { unlisten = u; });
    }
    return () => { if (unlisten) unlisten(); };
  }, []);

  // ── Linux: Listen for rdev input permission error ────────────────────────────
  // rdev fails silently when the user is not in the `input` group.
  // We surface this as a dismissible warning banner while tracking is active.
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    if (trackerAPI.onInputPermissionError) {
      trackerAPI.onInputPermissionError((err: string) => {
        console.error('[App] Linux input permission error:', err);
        setLinuxInputError(true);
      })?.then((u: any) => { unlisten = u; });
    }
    return () => { if (unlisten) unlisten(); };
  }, []);

  // ── Linux: Listen for Wayland session detection ──────────────────────────────
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    if (trackerAPI.onWaylandDetected) {
      trackerAPI.onWaylandDetected(() => {
        console.warn('[App] Linux Wayland session detected. Clicks and keys require X11/Xorg.');
        setLinuxWaylandWarning(true);
      })?.then((u: any) => { unlisten = u; });
    }
    return () => { if (unlisten) unlisten(); };
  }, []);

  // ── Realtime: Listen for org plan changes ────────────────────────────────────
  // When the admin portal upgrades or downgrades the plan, update React state
  // and push the new plan to the Rust backend via the update_plan IPC command.
  useEffect(() => {
    if (!user?.organization_id) return;

    let channel: any = null;

    getSupabase().then((sb: any) => {
      channel = sb.channel(`org-plan-${user.organization_id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'organizations',
            filter: `id=eq.${user.organization_id}`
          },
          async (payload: any) => {
            const newPlanType: string = payload.new?.plan_type || 'Basic';
            const prevPlanType = user?.plan_type || 'Basic';

            const newSettings = payload.new?.settings;
            if (newSettings) {
              const newTz = newSettings.orgTimezone;
              if (newTz && newTz !== orgTimezoneRef.current) {
                console.log(`[App] 🔄 Org timezone changed: ${orgTimezoneRef.current} → ${newTz}`);
                orgTimezoneRef.current = newTz;
                setOrgTimezone(newTz);
              }
              setUser(prev => prev ? { ...prev, organization_settings: newSettings } : prev);
            }

            if (newPlanType !== prevPlanType) {
              console.log(`[App] 🔄 Org plan changed: ${prevPlanType} → ${newPlanType}`);

              // 1. Update React state so UI reflects new plan immediately
              setUser(prev => prev ? { ...prev, plan_type: newPlanType } : prev);

              // 2. Push to Rust backend so next tracking session respects new plan
              const tauri = (window as any).__TAURI__;
              if (tauri?.core?.invoke) {
                try {
                  await tauri.core.invoke('update_plan', { plan: newPlanType });
                  console.log('[App] ✅ Rust backend plan updated to', newPlanType);
                } catch (e) {
                  console.error('[App] Failed to update Rust plan:', e);
                }
              }
            }
          }
        )
        .subscribe();
    });

    return () => {
      if (channel) {
        getSupabase().then((sb: any) => sb.removeChannel(channel));
      }
    };
  }, [user?.organization_id]); // Re-subscribe when org changes (e.g. after login)

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let pushTokenFn: (() => Promise<void>) | undefined;
    const visibilityHandler = () => {
      if (document.visibilityState === 'visible') {
        pushTokenFn?.();
      }
    };

    getSupabase().then(async (sb: any) => {
      const pushLatestToken = async () => {
        try {
          const { data: { session } } = await sb.auth.getSession();
          // Use server-adjusted clock so local clock skew behind UTC never hides an expired JWT.
          const nowSecs = Math.floor(getTrueServerNow().getTime() / 1000);
          const expiresAt = session?.expires_at ?? 0;
          if (session?.access_token && (expiresAt - nowSecs > 300)) {
            trackerAPI.setAuthToken(session.access_token, SUPABASE_URL, SUPABASE_ANON_KEY);
            return;
          }
          const refreshed = await sb.auth.refreshSession();
          const refreshedToken = refreshed?.data?.session?.access_token;
          if (refreshedToken) {
            trackerAPI.setAuthToken(refreshedToken, SUPABASE_URL, SUPABASE_ANON_KEY);
          } else if (session?.access_token && expiresAt > nowSecs) {
            trackerAPI.setAuthToken(session.access_token, SUPABASE_URL, SUPABASE_ANON_KEY);
          }
        } catch (err) {
          console.warn('[App] pushLatestToken error:', err);
        }
      };

      pushTokenFn = pushLatestToken;
      await pushLatestToken();

      const { data: { subscription } } = sb.auth.onAuthStateChange((_event: string, nextSession: any) => {
        const token = nextSession?.access_token;
        if (token) {
          trackerAPI.setAuthToken(token, SUPABASE_URL, SUPABASE_ANON_KEY);
        }
      });

      // Listen for Rust notification if background requests fail with 401/400
      let unlistenAuthRefresh: (() => void) | undefined;
      trackerAPI.onAuthRefreshNeeded(async () => {
        console.warn('[App] ⚠️ Received auth-refresh-needed from Rust background worker. Refreshing session...');
        try {
          const refreshed = await sb.auth.refreshSession();
          const refreshedToken = refreshed?.data?.session?.access_token;
          if (refreshedToken) {
            await trackerAPI.setAuthToken(refreshedToken, SUPABASE_URL, SUPABASE_ANON_KEY);
            console.log('[App] ✅ Fresh token pushed to Rust successfully after 401 recovery');
          } else {
            await pushLatestToken();
          }
        } catch (err) {
          console.warn('[App] Failed to refresh session on auth-refresh-needed:', err);
        }
      })?.then((unsub: any) => {
        unlistenAuthRefresh = unsub;
      });

      // Keep Rust token fresh even if minimized or closed to system tray.
      timer = setInterval(() => {
        pushLatestToken();
      }, 5 * 60_000);
      document.addEventListener('visibilitychange', visibilityHandler);

      cleanup = () => {
        subscription?.unsubscribe();
        if (typeof unlistenAuthRefresh === 'function') {
          unlistenAuthRefresh();
        }
      };
    });

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', visibilityHandler);
      cleanup?.();
    };
  }, []);

  const discardIdleTime = (
    minutes: number,
    shouldResume: boolean = true,
    sid?: string,
    cutoffIso?: string,
  ): Promise<void> => {
    const promise = (async () => {
      const activeSessionId = sid || sessionIdRef.current || sessionId || lastIdleSessionIdRef.current;
      console.log('[App] discardIdleTime called:', { minutes, shouldResume, activeSessionId, cutoffIso, userId: user?.id });
      if (!user || !activeSessionId) {
        console.warn('[App] discardIdleTime ABORTED: Missing user or activeSessionId', { user: !!user, activeSessionId });
        return;
      }
      let sb: any = null;
      try {
        sb = await getSupabase();
      } catch (err) {
        // Offline, or the client could not be built. The local correction below
        // still has to happen, so carry on without a server connection.
        console.error('[App] discardIdleTime: no Supabase client; correcting the local counter only:', err);
      }

      // 1. Work out the cutoff. Deleting the rows happens at step 3, once the
      //    counter in front of the member has already been put right.
      //    Block-aligned callers pass an explicit cutoff — the end of the last block
      //    that had activity — so a partially-worked block is never clipped. Callers
      //    without one fall back to a rolling window, with a 15s buffer for clock skew.
      //    CRITICAL: startTime must NEVER be earlier than this session's start time!
      const sessionStartIso = sessionAnchorMsRef.current ? new Date(sessionAnchorMsRef.current).toISOString() : null;
      let startTime = cutoffIso
        ?? new Date(Date.now() - ((minutes * 60 + 15) * 1000)).toISOString();
      if (sessionStartIso && startTime < sessionStartIso) {
        startTime = sessionStartIso;
      }
      console.log('[App] Executing idle sample discard from cutoff:', startTime, 'for session:', activeSessionId);

      // 2. Adjust local timer — subtract the discarded idle time from display.
      //    CRITICAL SAFETY BOUND: A session can ONLY discard time that was tracked
      //    during THIS session. Discarding must NEVER eat into time earned in earlier
      //    sessions from earlier in the day!
      const sessionRunningSecs = sessionAnchorMsRef.current
        ? Math.max(0, Math.floor((Date.now() - sessionAnchorMsRef.current) / 1000))
        : 0;
      const sessionAccruedSecs = sessionStartTodaySecsRef.current !== null
        ? Math.max(0, sessionElapsedRef.current - sessionStartTodaySecsRef.current)
        : sessionRunningSecs;
      const maxDiscardableSecs = (sessionRunningSecs > 0 && sessionAccruedSecs > 0)
        ? Math.min(sessionRunningSecs, sessionAccruedSecs)
        : Math.max(sessionRunningSecs, sessionAccruedSecs);

      let requestedDiscardSecs = minutes * 60;
      if (cutoffIso) {
        const cutoffMs = Date.parse(cutoffIso);
        if (!isNaN(cutoffMs)) {
          const boundedCutoffMs = sessionAnchorMsRef.current
            ? Math.max(cutoffMs, sessionAnchorMsRef.current)
            : cutoffMs;
          requestedDiscardSecs = Math.max(0, Math.round((Date.now() - boundedCutoffMs) / 1000));
        }
      }

      const safeDiscardSecs = Math.max(0, Math.min(requestedDiscardSecs, maxDiscardableSecs));
      console.log(`[App] discardIdleTime: requested=${requestedDiscardSecs}s, maxDiscardable=${maxDiscardableSecs}s, safeDiscardSecs=${safeDiscardSecs}s (sessionElapsed was ${sessionElapsedRef.current}s)`);

      sessionElapsedRef.current = Math.max(0, sessionElapsedRef.current - safeDiscardSecs);
      setLiveElapsed((prev: number) => Math.max(0, prev - safeDiscardSecs));
      // Reset live idle display to 0 — idle time is fully discarded, not carried forward
      setLiveIdleSeconds(0);

      // 3. Clear the same time on the server.
      //
      // This runs AFTER the local correction, and its failure is logged rather
      // than thrown. It used to run first and throw: a member whose machine lost
      // the network overnight therefore kept every idle second on his on-screen
      // clock, and the callers waiting on this promise — the idle pause and the
      // org's inactivity auto-stop — never got to run at all. Deleting rows needs
      // the network; correcting the counter in front of the member does not, and
      // must not be held hostage to it.
      if (!sb) return;
      try {
        await Promise.all([
          Promise.resolve(sb.rpc('rpc_discard_idle_samples', {
            p_session_id: activeSessionId,
            p_start_time: startTime,
          })).then((res: any) => console.log('[App] rpc_discard_idle_samples response:', res))
            .catch((err: any) => console.error('[App] rpc_discard_idle_samples error:', err)),
          sb.from('activity_samples')
            .delete()
            .eq('session_id', activeSessionId)
            .gte('recorded_at', startTime),
          sb.from('block_records')
            .update({ credited: false })
            .eq('session_id', activeSessionId)
            .gte('block_start', startTime),
          trackerAPI.discardIdleCache(activeSessionId, startTime),
        ]);
      } catch (err) {
        console.error('[App] Server-side idle discard failed; the local counter has been corrected regardless:', err);
      }

      if (shouldResume) {
        resumeFromIdle();
      }
    })();

    // Store so handleStop can await completion before syncing
    pendingIdleDiscardRef.current = promise;
    return promise;
  };

  // Mark samples from the cutoff onward as idle=true in DB (when idle is confirmed).
  // Block-aligned callers pass the end of the last active block as cutoffIso.
  const markSamplesAsIdle = async (minutes: number, sid?: string, cutoffIso?: string) => {
    const activeSessionId = sid || sessionIdRef.current || sessionId;
    if (!activeSessionId) return;
    const sb = await getSupabase();
    const startTime = cutoffIso
      ?? new Date(Date.now() - ((minutes * 60 + 15) * 1000)).toISOString();
    await sb.from('activity_samples')
      .update({ idle: true, activity_percent: 0 })
      .eq('session_id', activeSessionId)
      .gte('recorded_at', startTime);
  };

  const reassignIdleTime = async (minutes: number, newProjectId: string, sid?: string) => {
    const activeSessionId = sid || sessionIdRef.current || sessionId;
    if (!user || !activeSessionId) return;
    const sb = await getSupabase();

    const startTime = new Date(Date.now() - ((minutes * 60 + 15) * 1000)).toISOString();

    // Find or create a session for the target project using the atomic RPC
    const { data: rpcData, error: rpcError } = await sb.rpc('rpc_start_session', {
      p_user_id: user.id,
      p_project_id: newProjectId,
      p_organization_id: user.organization_id,
      p_ip_address: null // We don't necessarily have the IP here, or we could fetch it
    });

    if (rpcError) {
      console.error('Failed to reassign session via RPC:', rpcError);
      return;
    }

    const targetSessionId = rpcData.id;

    if (targetSessionId) {
      await sb.from('activity_samples')
        .update({ session_id: targetSessionId })
        .eq('session_id', activeSessionId)
        .gte('recorded_at', startTime);
    }

    // 2. Adjust local state
    trackerAPI.setAlwaysOnTop?.(false);
    setIdlePaused(false);
    await handleResume();
    if (user) fetchDashboardStats(user.id, projects);
  };

  // Attach to window for the child components to call easily
  // Manual "Discard idle" from the away popup. Rolls back to the end of the last
  // block that had activity, so a block the user partly worked is never clipped.
  const discardIdleFromLastBlock = async (shouldResume: boolean = true): Promise<void> => {
    const anchorMs = sessionAnchorMsRef.current || (Date.now() - (user?.idle_limit || 10) * 60000);
    const cutoffMs = lastActiveBlockEndRef.current ?? anchorMs;
    const cutoffIso = new Date(cutoffMs).toISOString();
    const idleMs = Math.max(0, Date.now() - cutoffMs);
    const idleSecs = Math.round(idleMs / 1000);
    const mins = Math.max(1, Math.round(idleSecs / 60));

    // 1. Discard idle samples and un-credit idle blocks
    await discardIdleTime(mins, false, undefined, cutoffIso);

    // 2. Truncate previous session to the active block boundary
    await closeSessionForIdle(cutoffIso);

    // 3. Clear away popup and resume fresh if requested
    trackerAPI.setAlwaysOnTop?.(false);
    setIdlePaused(false);
    (trackerAPI as any).stopIdleMonitoring();

    if (user) {
      await fetchDashboardStats(user.id, projectsRef.current || projects);
    }

    const currentProj = activeProjectRef.current || activeProject;
    if (shouldResume && currentProj) {
      startTracking(currentProj);
    }
  };

  (window as any).discardIdleTime = discardIdleFromLastBlock;
  (window as any).reassignIdleTime = reassignIdleTime;

  // ─── Proof of life for the live counter ──────────────────────────────────────
  // Attached for the whole of every session, with no regard to idle settings or
  // org options, because the counter it protects runs for every member. See
  // lastSampleAtRef for what goes wrong without it.
  useEffect(() => {
    if (!isTracking) {
      lastSampleAtRef.current = 0;
      stallLoggedRef.current = false;
      return;
    }

    // Count from now: the first sample of a session is a minute away.
    lastSampleAtRef.current = Date.now();
    stallLoggedRef.current = false;

    let unlistenHeartbeat: (() => void) | null = null;
    trackerAPI.onTrackingSample(() => {
      lastSampleAtRef.current = Date.now();
      if (stallLoggedRef.current) {
        console.log('[tracker] Sampling resumed — the live counter is running again.');
        stallLoggedRef.current = false;
      }
    }).then((un: any) => { unlistenHeartbeat = un; });

    return () => { unlistenHeartbeat?.(); };
  }, [isTracking]);

  useEffect(() => {
    if (!isTracking || (user && user.idle_enabled === false)) return;

    let unlisten: (() => void) | null = null;

    const setupListener = async () => {
      unlisten = await trackerAPI.onTrackingSample((sample: any) => {
        // Skip if we're already handling idle (guard against double-fire during listener re-subscription)
        if (isHandlingIdleRef.current) return;
        // Skip samples that arrive while already paused — don't double count
        if (isPaused) return;

        // Count as idle if Rust idle flag is true, activity_percent is 0, or clicks+keys are 0
        // Idle means the minute saw NO input at all. Mouse movement and scrolling
        // count as activity, so we must not fall back to clicks/keypresses here —
        // doing so would re-introduce the exact force-zero the tracker just dropped.
        // `idle` and `activity_percent === 0` are equivalent (both derive from
        // active_seconds); both are checked purely as belt-and-braces.
        const isIdleSample = sample.idle === true || (sample.activity_percent ?? 100) === 0;

        // Which 10-minute block of THIS SESSION does this minute belong to?
        // Blocks are counted from the moment the session began, so block 0 is
        // always the first ten minutes the user actually worked. If the anchor
        // is somehow missing, fall back to anchoring on this first sample.
        const sampleMs = Date.parse(sample.recorded_at) || Date.now();
        if (sessionAnchorMsRef.current === null) sessionAnchorMsRef.current = sampleMs;
        const anchorMs = sessionAnchorMsRef.current;
        const blockId = Math.floor((sampleMs - anchorMs) / BLOCK_MS);

        if (currentBlockIdRef.current === null) {
          currentBlockIdRef.current = blockId;
          blockHadActivityRef.current = false;
        }

        let closedBlankBlock = false;

        if (blockId !== currentBlockIdRef.current) {
          // The previous block has closed — judge it now, as a whole.
          if (blockHadActivityRef.current) {
            // Kept in full. This is the point we roll back to if idle follows.
            blankBlockCountRef.current = 0;
            lastActiveBlockEndRef.current = anchorMs + (currentBlockIdRef.current + 1) * BLOCK_MS;
          } else {
            blankBlockCountRef.current += 1;
            closedBlankBlock = true;
          }
          // Blocks with no samples at all (laptop asleep, app closed) are skipped
          // entirely rather than counted as blank — they were never worked, so
          // there is nothing to discard and nobody should be prompted about them.
          currentBlockIdRef.current = blockId;
          blockHadActivityRef.current = false;
        }

        if (!isIdleSample) blockHadActivityRef.current = true;

        // Continuously persist live elapsed seconds to localStorage so a page refresh or unexpected reload preserves every minute
        if (activeProject && sessionElapsedRef.current > 0) {
          try {
            const tz = orgTimezoneRef.current || orgTimezone || 'UTC';
            const todayKey = getOrgBusinessDate(tz);
            localStorage.setItem(`trackowl_today_${todayKey}_${activeProject.id}`, String(sessionElapsedRef.current));
          } catch (_) {}
        }

        // Idle fires only when a whole block has closed with nothing in it.
        const limit = user?.idle_limit || 10;
        const blocksRequired = Math.max(1, Math.round(limit / 10));
        if (!closedBlankBlock || blankBlockCountRef.current < blocksRequired) return;

        const mode = user?.keep_idle_mode || 'prompt';

        // 'always' = keep idle time silently — no popup, no deduction, no DB marking
        if (mode === 'always') {
          blankBlockCountRef.current = 0;
          return;
        }

        // Everything from the end of the last active block onwards is idle.
        // Falling back to the block start keeps the cutoff block-aligned even
        // when a session has not yet had a single active block.
        const cutoffMs = lastActiveBlockEndRef.current
          ?? anchorMs + (currentBlockIdRef.current - blankBlockCountRef.current) * BLOCK_MS;
        const cutoffIso = new Date(cutoffMs).toISOString();
        const idleSecs = Math.max(0, Math.round((Date.now() - cutoffMs) / 1000));
        const idleMins = Math.round(idleSecs / 60);

        setLiveIdleSeconds(idleSecs);

        // Set guard BEFORE async operations
        isHandlingIdleRef.current = true;

        // Retroactively mark those samples idle=true in DB so dashboard is accurate
        markSamplesAsIdle(idleMins, sample.session_id, cutoffIso);

        // Pop window to front immediately so user is aware of inactivity
        trackerAPI.focusWindow?.(true);
        trackerAPI.showNotification(
          `You have been inactive for ${idleMins} minutes. Tracking is paused.`
        );

        blankBlockCountRef.current = 0;

        if (mode === 'never') {
          setIdlePaused(true);
          // Discard the idle block, then close the session at the boundary.
          //
          // Closing is what actually pauses the clock — setIsPaused lives inside
          // closeSessionForIdle. Hanging that off .then() meant a failed discard
          // skipped it entirely: the session stayed open, tracking was never
          // paused, and the counter carried on through the night. The close now
          // runs whether the discard worked or not.
          (async () => {
            try {
              await discardIdleTime(idleMins, false, sample.session_id, cutoffIso);
            } catch (err) {
              console.error('[idle] Could not discard the idle time; closing the session anyway:', err);
            }
            try {
              await closeSessionForIdle(cutoffIso, sample.session_id);
            } catch (err) {
              // Last resort: whatever else failed, the clock must stop.
              console.error('[idle] Closing the session failed; pausing the counter regardless:', err);
              setIsPaused(true);
            }
          })().finally(() => { isHandlingIdleRef.current = false; });
          (trackerAPI as any).startIdleMonitoring(limit);
          return;
        }

        // Default: 'prompt'
        setIdlePaused(true);
        setIsPaused(true);
        trackerAPI.pauseTracking().finally(() => { isHandlingIdleRef.current = false; });
        (trackerAPI as any).startIdleMonitoring(limit);
      });
    };

    setupListener();

    console.log('Tracking listener active:', { isPaused, idlePaused });

    return () => {
      if (unlisten) unlisten();
    };
  }, [isTracking, isPaused, user?.idle_limit, user?.keep_idle_mode]); // Re-subscribe when tracking state or limits/modes change

  useEffect(() => {
    let unlisten1: (() => void) | null = null;
    let unlisten2: (() => void) | null = null;
    const setup = async () => {
      const handleReturn = async () => {
        if (user?.keep_idle_mode === 'never' && isTracking && isPaused) {
          (trackerAPI as any).stopIdleMonitoring();
          await handleResume();
        }
      };
      unlisten1 = await trackerAPI.onUserReturnedFromIdle(handleReturn);
      unlisten2 = await trackerAPI.onIdleDialogDismissed(handleReturn);
    };
    setup();
    return () => {
      unlisten1?.();
      unlisten2?.();
    };
  }, [user?.keep_idle_mode, isTracking, isPaused]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    // Auto-refresh — but only when visible and every 5m instead of 1m.
    // Also runs on the tracker screen: previously this was gated to 'projects'
    // only, so while a user was tracking nothing ever recomputed their totals
    // and a stale or mis-bucketed figure persisted for the whole session.
    if (user && (screen === 'projects' || screen === 'tracker')) {
      interval = setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchDashboardStats(user.id, projects);
        }
      }, 5 * 60_000);
    }
    return () => { if (interval) clearInterval(interval); };
  }, [user?.id, screen, projects]);

  // ─── Payroll day rollover ────────────────────────────────────────────────────
  // The live counter (sessionElapsedRef) is seeded once at session start and only
  // reset on stop, and todaySeconds is only recomputed when stats are refetched.
  // Neither was tied to the org day, so a session running across org midnight
  // carried yesterday's total forward into today. Watch the org-local date and
  // reconcile both when it flips.
  useEffect(() => {
    if (!user) return;

    const checkRollover = () => {
      const tz = orgTimezoneRef.current || orgTimezone;
      if (!tz) return;

      const today = getOrgBusinessDate(tz);

      if (orgDayRef.current === null) {
        orgDayRef.current = today;
        return;
      }
      if (orgDayRef.current === today) return;

      console.log(`[Rollover] Org day rollover detected: ${orgDayRef.current} -> ${today} (${tz})`);
      orgDayRef.current = today;

      // A stale day floor would re-inflate the freshly reset total.
      limitFloorRef.current = null;

      if (isTracking) {
        // Clamp the live counter to the time elapsed since the new org midnight.
        // Math.min keeps this safe for a session that started after midnight (its
        // elapsed value is already correct and must not be inflated).
        const midnightMs = orgLocalToUtc(today, 'start', tz).getTime();
        const secsSinceMidnight = Math.max(0, Math.floor((getTrueServerNow().getTime() - midnightMs) / 1000));
        // Only credit seconds the counter actually ticked on the new day. Wall-clock
        // time since midnight is wrong when the PC slept through midnight with the
        // session still open (the counter does not tick while asleep/stalled) —
        // that previously seeded the new day with hours that were never tracked
        // and fired the daily limit early.
        const tickedToday = tickDayRef.current === today ? tickSecsOnDayRef.current : 0;
        const carried = Math.min(sessionElapsedRef.current, secsSinceMidnight, tickedToday);
        sessionElapsedRef.current = carried;
        setLiveElapsed(carried);
        sessionStartTodaySecsRef.current = 0;
        sessionAnchorMsRef.current = Math.max(sessionAnchorMsRef.current || midnightMs, midnightMs);
      } else {
        sessionElapsedRef.current = 0;
        sessionStartTodaySecsRef.current = 0;
        setLiveElapsed(0);
      }

      // Clear any daily limit errors or non-work-day modals from yesterday
      setTrackingError(null);
      setLimitReachedModal(prev => (prev?.type === 'daily' || prev?.type === 'non_work_day') ? null : prev);

      // Reset todaySeconds to 0 in projects state so stale yesterday time isn't passed into fetchDashboardStats
      const resetProjects = (projectsRef.current || projects).map(p => ({
        ...p,
        stats: p.stats ? {
          ...p.stats,
          todaySeconds: 0,
          dateStr: today
        } : undefined
      }));
      setProjects(resetProjects);
      projectsRef.current = resetProjects;

      fetchDashboardStats(user.id, resetProjects);
    };

    checkRollover();
    const interval = setInterval(checkRollover, 10_000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, projects, isTracking, orgTimezone]);

  // ─── Background Server Time Sync ─────────────────────────────────────────────
  // Periodically refresh the server clock offset to keep client and server synchronized.
  useEffect(() => {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;
    syncServerTime(SUPABASE_URL, SUPABASE_ANON_KEY);
    const timer = setInterval(() => {
      syncServerTime(SUPABASE_URL, SUPABASE_ANON_KEY);
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, []);

  // ─── Org-Level Absolute Auto-Terminate Session (bypasses keep_idle_mode) ──────
  // This effect listens to every tracking sample and maintains an independent
  // continuous-zero-activity counter (absoluteIdleRef). Unlike the personal idle popup
  // logic, this fires even for members set to "Always Keep Idle" mode.
  // It resets on every active sample and triggers a forced session stop when the org
  // limit is reached. Works offline — no server call needed to detect inactivity.
  useEffect(() => {
    if (!isTracking || !user) return;

    const autoStopEnabled = user.organization_settings?.autoStopOnIdle ?? false;
    const autoStopLimitMins = user.organization_settings?.idleAutoStopMinutes ?? 60;

    if (!autoStopEnabled) {
      // If org disabled it, ensure counter is clean
      absoluteIdleRef.current = 0;
      isAutoTerminatingRef.current = false;
      return;
    }

    // Reset the counter each time tracking starts (effect re-runs when isTracking changes)
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;

    let unlisten: (() => void) | null = null;
    let lastAwakeMs = Date.now();
    let lastAwakeElapsed = sessionElapsedRef.current;
    let lastAwakeDay = getOrgBusinessDate(orgTimezoneRef.current || orgTimezone || 'UTC');

    const triggerAutoStop = async (
      minsElapsed: number,
      targetSessionId?: string | null,
      sleepWakeSnapshot?: { cutoffIso: string; preSleepElapsed: number; preSleepDay: string },
      reasonLabel: string = 'continuous inactivity'
    ) => {
      if (isAutoTerminatingRef.current) return;
      isAutoTerminatingRef.current = true;
      absoluteIdleRef.current = 0;

      console.log(`[abs-autostop] Org limit reached (${minsElapsed} min of ${reasonLabel}). Force-stopping session...`);

      // Stopping is the part that matters and the guard above has already
      // been set, so nothing in here may be allowed to throw past it. It
      // used to: the discard went first, threw when the network was gone,
      // and left the guard set — which meant this safety net switched
      // itself off for the rest of the session and never fired again. A
      // member slept through a night on a clock that kept running.
      //
      // So: discard what we can, stop regardless, and if even the stop
      // fails, release the guard and let the next idle minute try again.
      if (sleepWakeSnapshot) {
        // OS sleep/suspend path:
        // The 1s JS timer did NOT tick while the machine was asleep, so we must NOT
        // call discardIdleTime(minsElapsed) -- subtracting wall-clock sleep duration
        // would eat into real active work earned before sleep (especially when waking
        // up offline where fetchDashboardStats cannot query Supabase).
        // Instead, restore the exact pre-sleep elapsed counter (or 0 if the org day
        // rolled over while asleep) and purge only post-sleep samples (>= cutoffIso).
        const tz = orgTimezoneRef.current || orgTimezone || 'UTC';
        const currentOrgDay = getOrgBusinessDate(tz);
        const wokeOnNewDay = currentOrgDay !== sleepWakeSnapshot.preSleepDay;
        const safeElapsed = wokeOnNewDay
          ? (tickDayRef.current === currentOrgDay ? tickSecsOnDayRef.current : 0)
          : Math.min(sessionElapsedRef.current, sleepWakeSnapshot.preSleepElapsed);
        sessionElapsedRef.current = safeElapsed;
        setLiveElapsed(safeElapsed);
        setLiveIdleSeconds(0);

        const activeSid = targetSessionId || sessionIdRef.current || sessionId;
        if (activeSid) {
          try {
            await trackerAPI.discardIdleCache(activeSid, sleepWakeSnapshot.cutoffIso);
          } catch (err) {
            console.warn('[abs-autostop] Local cache post-sleep purge warning:', err);
          }
          // Best-effort server cleanup (non-fatal & non-throwing when offline)
          try {
            const sb = await getSupabase();
            if (sb) {
              await Promise.allSettled([
                Promise.resolve(sb.rpc('rpc_discard_idle_samples', {
                  p_session_id: activeSid,
                  p_start_time: sleepWakeSnapshot.cutoffIso,
                })),
                sb.from('activity_samples')
                  .delete()
                  .eq('session_id', activeSid)
                  .gte('recorded_at', sleepWakeSnapshot.cutoffIso),
                sb.from('block_records')
                  .update({ credited: false })
                  .eq('session_id', activeSid)
                  .gte('block_start', sleepWakeSnapshot.cutoffIso),
              ]);
            }
          } catch (err) {
            console.warn('[abs-autostop] Offline during post-sleep server cleanup; local counter & SQLite cache are clean:', err);
          }
        }
      } else {
        try {
          await discardIdleTime(minsElapsed, false, targetSessionId || undefined);
        } catch (err) {
          console.error('[abs-autostop] Could not discard the idle time; stopping anyway:', err);
        }
      }

      try {
        await handleStop();
      } catch (err) {
        console.error('[abs-autostop] Force-stop failed — re-arming so the next idle sample retries:', err);
        isAutoTerminatingRef.current = false;
        absoluteIdleRef.current = minsElapsed;
        return;
      }

      trackerAPI.showNotification(
        'Session Auto-Stopped',
        `Your tracking session was ended automatically after ${minsElapsed} minutes of ${reasonLabel}.`
      );
    };

    // Detect OS sleep/suspend gaps: while a laptop is asleep, timers freeze and
    // zero tracking samples fire, so sample-counting alone never reaches
    // autoStopLimitMins. Uses local Date.now() only (zero network calls), so an
    // internet drop / offline tracking while awake NEVER triggers this.
    const sleepCheckInterval = setInterval(() => {
      const nowMs = Date.now();
      const tz = orgTimezoneRef.current || orgTimezone || 'UTC';
      if (isAutoTerminatingRef.current || isPausedRef.current) {
        lastAwakeMs = nowMs;
        lastAwakeElapsed = sessionElapsedRef.current;
        lastAwakeDay = getOrgBusinessDate(tz);
        return;
      }
      const gapMins = Math.floor((nowMs - lastAwakeMs) / 60_000);
      if (gapMins >= autoStopLimitMins) {
        const snapshot = {
          cutoffIso: new Date(lastAwakeMs).toISOString(),
          preSleepElapsed: lastAwakeElapsed,
          preSleepDay: lastAwakeDay,
        };
        lastAwakeMs = nowMs;
        lastAwakeElapsed = sessionElapsedRef.current;
        lastAwakeDay = getOrgBusinessDate(tz);
        const currentSid = sessionIdRef.current || sessionId;
        void triggerAutoStop(gapMins, currentSid, snapshot, 'sleep/inactivity');
        return;
      }
      lastAwakeMs = nowMs;
      lastAwakeElapsed = sessionElapsedRef.current;
      lastAwakeDay = getOrgBusinessDate(tz);
    }, 15_000);

    const setupAbsoluteIdleListener = async () => {
      unlisten = await trackerAPI.onTrackingSample(async (sample: any) => {
        // Guard: don't trigger twice or if paused / not actively tracking
        if (isAutoTerminatingRef.current) return;
        const tz = orgTimezoneRef.current || orgTimezone || 'UTC';
        if (isPausedRef.current) {
          lastAwakeMs = Date.now();
          lastAwakeElapsed = sessionElapsedRef.current;
          lastAwakeDay = getOrgBusinessDate(tz);
          return;
        }

        // Ensure sample belongs to the current active session
        const currentSid = sessionIdRef.current || sessionId;
        if (currentSid && sample.session_id && sample.session_id !== currentSid) return;

        // Also catch OS sleep wake if a sample arrives before the 15s heartbeat ticks
        const nowMs = Date.now();
        const sleepGapMins = Math.floor((nowMs - lastAwakeMs) / 60_000);
        if (sleepGapMins >= autoStopLimitMins) {
          const snapshot = {
            cutoffIso: new Date(lastAwakeMs).toISOString(),
            preSleepElapsed: lastAwakeElapsed,
            preSleepDay: lastAwakeDay,
          };
          lastAwakeMs = nowMs;
          lastAwakeElapsed = sessionElapsedRef.current;
          lastAwakeDay = getOrgBusinessDate(tz);
          await triggerAutoStop(sleepGapMins, sample.session_id || currentSid, snapshot, 'sleep/inactivity');
          return;
        }
        lastAwakeMs = nowMs;
        lastAwakeElapsed = sessionElapsedRef.current;
        lastAwakeDay = getOrgBusinessDate(tz);

        // Same rule as the idle popup: any input counts, including mouse
        // movement and scrolling. Checking clicks/keypresses here would
        // auto-terminate someone who is actively reading.
        const hasActivity = sample.idle === false;

        if (hasActivity) {
          // User was active — reset the absolute idle counter
          if (absoluteIdleRef.current > 0) {
            console.log(`[abs-autostop] Activity detected — resetting absolute idle counter (was ${absoluteIdleRef.current} min)`);
          }
          absoluteIdleRef.current = 0;
        } else {
          // Zero activity this minute — increment absolute idle counter
          absoluteIdleRef.current += 1;
          console.log(`[abs-autostop] Continuous inactivity: ${absoluteIdleRef.current}/${autoStopLimitMins} min`);

          if (absoluteIdleRef.current >= autoStopLimitMins) {
            // Org limit reached — force-stop the session regardless of keep_idle_mode
            await triggerAutoStop(absoluteIdleRef.current, sample.session_id, undefined, 'continuous inactivity');
          }
        }
      });
    };

    setupAbsoluteIdleListener();

    return () => {
      clearInterval(sleepCheckInterval);
      if (unlisten) unlisten();
      absoluteIdleRef.current = 0;
      isAutoTerminatingRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTracking, user?.id, user?.organization_settings?.autoStopOnIdle, user?.organization_settings?.idleAutoStopMinutes]);

  // Standalone effect to sync location once per session
  useEffect(() => {
    if (!user?.id) return;
    const syncLocation = async () => {
      try {
        const sb = await getSupabase();
        let locString = '';

        try {
          const r = await fetch('https://ipwho.is/');
          if (r.ok) {
            const d = await r.json();
            if (d.success && d.city && d.country) {
              locString = `${d.city}, ${d.country}`;
            }
          }
        } catch (_) {
          // Fallback provider if ipwho.is is unreachable
          try {
            const r2 = await fetch('https://ipapi.co/json/');
            if (r2.ok) {
              const d2 = await r2.json();
              if (d2.city && d2.country_name) {
                locString = `${d2.city}, ${d2.country_name}`;
              }
            }
          } catch (_) {}
        }

        if (locString) {
          await sb.from('members').update({ location: locString }).eq('id', user.id);
          console.log('[App] Location synced:', locString);
        }
      } catch (e) {
        console.warn('[App] Location sync skipped:', e);
      }
    };
    syncLocation();
  }, [user?.id]);

  /**
   * Every task assigned to this person, by either route.
   *
   * A task reaches someone two ways. todos.assignee_id holds one id — the
   * portal puts the FIRST person there — while todo_assignees holds all of
   * them. Reading only assignee_id meant the second and third people on a
   * shared task never saw it, with or without a refresh.
   */
  async function loadMyTodos(sb: any, userId: string): Promise<Todo[]> {
    const { data: links } = await sb
      .from('todo_assignees')
      .select('todo_id')
      .eq('member_id', userId);

    const ids = (links || []).map((l: any) => l.todo_id).filter(Boolean);

    let q = sb
      .from('todos')
      .select('id, title, description, status, due_date, project_id, assignee_id, projects(name, color)')
      .neq('status', 'Done')
      .order('created_at', { ascending: false });

    // or() with an empty in-list is a syntax error, so the plain case stays plain.
    q = ids.length > 0
      ? q.or(`assignee_id.eq.${userId},id.in.(${ids.join(',')})`)
      : q.eq('assignee_id', userId);

    const { data } = await q;
    return (data || []).map((t: any) => ({
      ...t,
      projectName: t.projects?.name,
      projectColor: t.projects?.color,
    }));
  }

  async function fetchAndSubscribeTodos(userId: string) {
    const sb = await getSupabase();
    setTodos(await loadMyTodos(sb, userId));
    if (realtimeRef.current) sb.removeChannel(realtimeRef.current);
    realtimeRef.current = sb
      .channel('my-todos-' + userId)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'todos', filter: `assignee_id=eq.${userId}` },
        async (payload: any) => {
          const t = payload.new;
          const { data: proj } = await sb.from('projects').select('name, color').eq('id', t.project_id).single();
          const enriched: Todo = { ...t, projectName: proj?.name, projectColor: proj?.color };
          setTodos(prev => [enriched, ...prev]);
          // The note goes in the body. It is the part that says what to
          // actually do, and it was being dropped here as well as in the list.
          const heading = t.title + (proj?.name ? ` — ${proj.name}` : '');
          const note = (t.description || '').trim();
          trackerAPI.showNotification(
            '📋 New Task Assigned',
            note ? `${heading}\n${note}` : heading
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'todos', filter: `assignee_id=eq.${userId}` },
        async (payload: any) => {
          const t = payload.new;

          // Finished, or handed to someone else: drop it.
          if (t.status === 'Done' || t.assignee_id !== userId) {
            setTodos(prev => prev.filter(x => x.id !== t.id));
            return;
          }

          const { data: proj } = await sb.from('projects').select('name, color').eq('id', t.project_id).single();
          const enriched: Todo = { ...t, projectName: proj?.name, projectColor: proj?.color };

          // An edit to a task already held is a replacement in place. One
          // arriving for the first time is an assignment — the portal assigns
          // an existing task by updating it, not by inserting a new row, so
          // without this branch handing someone a task only reached them on
          // the next refetch.
          let isNew = false;
          setTodos(prev => {
            const at = prev.findIndex(x => x.id === t.id);
            if (at === -1) {
              isNew = true;
              return [enriched, ...prev];
            }
            const next = [...prev];
            next[at] = enriched;
            return next;
          });

          if (isNew) {
            const heading = t.title + (proj?.name ? ` — ${proj.name}` : '');
            const note = (t.description || '').trim();
            trackerAPI.showNotification(
              '📋 New Task Assigned',
              note ? `${heading}
${note}` : heading
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'todo_assignees', filter: `member_id=eq.${userId}` },
        async (payload: any) => {
          const { data: t } = await sb
            .from('todos')
            .select('id, title, description, status, due_date, project_id, assignee_id, projects(name, color)')
            .eq('id', payload.new.todo_id)
            .single();

          if (!t || t.status === 'Done') return;

          // A joined relation comes back as an array from .single(), unlike
          // the shape the list query yields.
          const proj: any = Array.isArray(t.projects) ? t.projects[0] : t.projects;
          const enriched: Todo = { ...t, projectName: proj?.name, projectColor: proj?.color };

          // Someone who is also the row's assignee_id gets an event on both
          // tables; whichever lands second must not announce it twice.
          let isNew = false;
          setTodos(prev => {
            if (prev.some(x => x.id === t.id)) return prev;
            isNew = true;
            return [enriched, ...prev];
          });

          if (isNew) {
            const heading = t.title + (proj?.name ? ` — ${proj.name}` : '');
            const note = (t.description || '').trim();
            trackerAPI.showNotification(
              '📋 New Task Assigned',
              note ? `${heading}
${note}` : heading
            );
          }
        }
      )
      .subscribe();
  }

  // Real-time Member Profile Subscription (Enforce tracking_enabled)
  useEffect(() => {
    if (!user?.id) return;

    let sub: any = null;
    getSupabase().then((sb: any) => {
      sub = sb
        .channel(`member-${user.id}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'members', filter: `id=eq.${user.id}` },
          (payload: any) => {
            const updated = payload.new;
            console.log('Member profile updated (real-time)');

            // Update local state
            setUser(prev => prev ? { ...prev, ...updated } : null);

            // Enforce tracking_enabled
            if (updated.tracking_enabled === false && isTracking) {
              handleStop();
              trackerAPI.showNotification('Tracking Disabled', 'Your tracking permission has been removed by an administrator.');
              setTrackingError('Your tracking permission has been removed by an administrator.');
            } else if (updated.tracking_enabled === true) {
              setTrackingError(null);
            }
          }
        )
        .subscribe();
      memberSubscriptionRef.current = sub;
    });

    return () => {
      if (sub) {
        getSupabase().then((sb: any) => sb.removeChannel(sub));
      }
    };
  }, [user?.id, isTracking]); // Re-subscribe if user ID changes; check isTracking for enforcement

  useEffect(() => {
    if (isTracking && !isPaused) {
      timerRef.current = setInterval(() => {
        // Only count a second if the tracker has recently proved it is still
        // recording. Samples land once a minute, so five minutes of silence is
        // a stall, not a gap — and time counted through a stall is time no one
        // can ever account for. Holding the counter still is the honest answer:
        // it stops the member's clock drifting away from the recorded day, and
        // it stops a limit firing on hours that were never worked.
        const lastSampleAt = lastSampleAtRef.current;
        if (lastSampleAt > 0 && Date.now() - lastSampleAt > SAMPLE_STALL_MS) {
          if (!stallLoggedRef.current) {
            stallLoggedRef.current = true;
            console.warn(`[tracker] No sample for over ${Math.round(SAMPLE_STALL_MS / 60000)} minutes — holding the live counter until recording resumes.`);
          }
          return;
        }

        sessionElapsedRef.current += 1;
        setLiveElapsed(sessionElapsedRef.current);

        // Track seconds genuinely counted on the current org day (see rollover).
        {
          const tickTz = orgTimezoneRef.current || orgTimezone;
          const tickDay = tickTz ? getOrgBusinessDate(tickTz) : null;
          if (tickDay !== tickDayRef.current) {
            tickDayRef.current = tickDay;
            tickSecsOnDayRef.current = 0;
          }
          tickSecsOnDayRef.current += 1;
        }

        
        // Limit check inside interval to avoid React re-renders
        if (user && activeProject) {
          // Midnight rollover: a session started on a working day must not run
          // on into one the member is not scheduled for. Checked on the same
          // tick as the hour limits so there is one stop path, not two.
          if (!isWorkDayNow(user.work_days, orgTimezoneRef.current || orgTimezone)) {
            const todayName = WEEKDAY_FULL[isoWeekdayIn(orgTimezoneRef.current || orgTimezone)];
            const msg = `${todayName} is not a scheduled working day. Session stopped.`;
            if (timerRef.current) clearInterval(timerRef.current);
            trackerAPI.focusWindow?.(true);
            trackerAPI.showNotification('Outside Working Days', msg);
            setLimitReachedModal({
              type: 'non_work_day',
              dayName: todayName,
              scheduleLabel: workDaysLabel(user.work_days),
              projectName: activeProject?.name
            });
            handleStop();
            setTrackingError(msg);
            return;
          }

          const dailyLimitHours = user.daily_limit;
          const weeklyLimitHours = user.weekly_limit;

          const dailyLimitSecs = (typeof dailyLimitHours === 'number' && dailyLimitHours > 0) ? dailyLimitHours * 3600 : null;
          const weeklyLimitSecs = (typeof weeklyLimitHours === 'number' && weeklyLimitHours > 0) ? weeklyLimitHours * 3600 : null;

          const tz = orgTimezoneRef.current || orgTimezone || 'UTC';
          const todayKey = getOrgBusinessDate(tz);

          // sessionElapsedRef is pre-seeded with activeProject.todaySeconds at session start,
          // so we only need to add OTHER projects' totals to avoid double-counting.
          const otherProjectsToday = projects
            .filter(p => p.id !== activeProject.id)
            .reduce((s, p) => {
              if (p.stats?.dateStr && p.stats.dateStr !== todayKey) return s;
              return s + (p.stats?.todaySeconds || 0);
            }, 0);
          const currentToday = otherProjectsToday + sessionElapsedRef.current;

          const otherProjectsWeek = projects
            .filter(p => p.id !== activeProject.id)
            .reduce((s, p) => s + (p.stats?.weeklySeconds || 0), 0);
          // For weekly: sessionElapsedRef is seeded with todaySeconds (not weeklySeconds),
          // so we need to add the active project's weekly total minus today to get full week.
          const activeProjectWeeklyPrior = Math.max(0, (activeProject.stats?.weeklySeconds || 0) - (activeProject.stats?.todaySeconds || 0));
          const currentWeek = otherProjectsWeek + activeProjectWeeklyPrior + sessionElapsedRef.current;

          const isDailyReached = dailyLimitSecs !== null && currentToday >= dailyLimitSecs;
          const isWeeklyReached = weeklyLimitSecs !== null && currentWeek >= weeklyLimitSecs;

          if (isDailyReached || isWeeklyReached) {
            const isDaily = isDailyReached;
            const limitHours = isDaily ? (dailyLimitHours || 0) : (weeklyLimitHours || 0);
            // Snap the display to the exact limit value before stopping
            const snappedElapsed = isDaily
              ? Math.max(0, (dailyLimitSecs!) - otherProjectsToday)
              : Math.max(0, (weeklyLimitSecs!) - otherProjectsWeek - activeProjectWeeklyPrior);
            sessionElapsedRef.current = snappedElapsed;
            setLiveElapsed(snappedElapsed);
            if (timerRef.current) clearInterval(timerRef.current); // stop ticking immediately

            // Floor the DB refresh for this project so it can't show less than the reached limit.
            // Strictly expires at midnight in org timezone so it never bleeds into the next day.
            if (activeProject) {
              const orgMidnightMs = orgLocalToUtc(todayKey, 'end', tz).getTime();
              limitFloorRef.current = {
                projectId: activeProject.id,
                minTodaySecs: snappedElapsed,
                expiresAt: orgMidnightMs,
                dateStr: todayKey
              };
              try {
                localStorage.setItem(`trackowl_limit_floor_${todayKey}_${activeProject.id}`, String(snappedElapsed));
              } catch (_) {}
            }

            const limitMsg = isDaily
              ? `Daily limit (${dailyLimitHours}h) reached. Session stopped.`
              : `Weekly limit (${weeklyLimitHours}h) reached. Session stopped.`;

            trackerAPI.focusWindow?.(true);
            trackerAPI.showNotification('Tracking Limit Reached', limitMsg);
            setLimitReachedModal({
              type: isDaily ? 'daily' : 'weekly',
              limitHours,
              projectName: activeProject?.name
            });
            handleStop();
            setTrackingError(limitMsg);
          }
        }
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isTracking, isPaused, user, projects, activeProject]);





  async function handleLogin(email: string, password: string): Promise<string | null> {
    try {
      const sb = await getSupabase();
      const { data: authData, error: authError } = await sb.auth.signInWithPassword({ email, password });
      if (authError || !authData.user) {
        console.error('[Login] Auth failed:', authError?.message);
        return authError?.message || 'Login failed';
      }

      console.log('[Login] Session established');

      // Ensure the client's internal headers are fully updated
      await sb.auth.setSession({ 
        access_token: authData.session.access_token, 
        refresh_token: authData.session.refresh_token 
      });

      console.log('[Login] Fetching member profile for user:', authData.user.id);
      let { data: member, error: memberError } = await sb
        .from('members').select('*, organizations(plan_type, settings)').eq('auth_user_id', authData.user.id).single();

      // Retry once to handle supabase-js session propagation race conditions
      if (memberError || !member) {
        console.log('[Login] First attempt failed, retrying in 500ms...');
        await new Promise(r => setTimeout(r, 500));
        const retryResult = await sb.from('members').select('*, organizations(plan_type, settings)').eq('auth_user_id', authData.user.id).single();
        member = retryResult.data;
        memberError = retryResult.error;
      }

      // Fallback: lookup by email if auth_user_id is not yet linked
      if ((memberError || !member) && authData.user.email) {
        console.log('[Login] Profile not found by ID, attempting fallback');
        const { data: byEmail } = await sb.from('members').select('*, organizations(plan_type, settings)').eq('email', authData.user.email).single();
        if (byEmail && !byEmail.auth_user_id) {
          console.log('[Login] Found unlinked profile by email, linking now...');
          const { error: updateError } = await sb.from('members').update({ auth_user_id: authData.user.id }).eq('id', byEmail.id);
          if (!updateError) {
            member = { ...byEmail, auth_user_id: authData.user.id };
            memberError = null;
          }
        }
      }

      if (memberError || !member) {
        console.error('[Login] Profile verification failed:', memberError?.message || 'No member record');
        return 'Member profile not found. Please contact your administrator to ensure your account is properly linked.';
      }

      if (member.role === 'Client') {
        console.error('[Login] Client role is not allowed to use the tracker app');
        await sb.auth.signOut();
        return 'Clients are restricted to the Admin Portal and cannot use the tracker application.';
      }

      const tz = await syncTimezone(sb, member.id, member.timezone);
      const orgObj = Array.isArray(member.organizations) ? member.organizations[0] : member.organizations;
      const orgSettings = orgObj?.settings || {};
      const orgPlanType = orgObj?.plan_type || 'Basic';
      const userObj: User = {
        id: member.id,
        email: member.email,
        full_name: member.full_name,
        role: member.role,
        weekly_limit: member.weekly_limit,
        daily_limit: member.daily_limit,
        work_days: member.work_days,
        idle_limit: member.idle_limit,
        idle_enabled: member.idle_enabled,
        keep_idle_mode: member.keep_idle_mode,
        tracking_enabled: member.tracking_enabled,
        avatar_url: member.avatar_url,
        organization_id: member.organization_id,
        timezone: tz || undefined,
        keep_idle: member.keep_idle,
        phone: member.phone,
        custom_fields: member.custom_fields || {},
        plan_type: orgPlanType,
        organization_settings: orgSettings
      };
      // Seed the payroll day boundary from settings already fetched with the
      // member row, so the first stats computation never has to guess it.
      const loginTz = orgSettings?.orgTimezone;
      if (loginTz) {
        orgTimezoneRef.current = loginTz;
        setOrgTimezone(loginTz);
      }

      const { data: projectsData } = await sb.from('projects')
        .select('*, project_members!inner(member_id)')
        .eq('project_members.member_id', userObj.id);
      const token = authData.session.access_token;
      trackerAPI.setAuthToken(token, SUPABASE_URL, SUPABASE_ANON_KEY);

      if (rememberMe) saveSession(token);
      setUser(userObj);

      const orgTzStr: string = (loginTz as string) || orgTimezoneRef.current || 'UTC';
      const todayKey = getOrgBusinessDate(orgTzStr);
      const seededList = (projectsData || []).map((p: any) => {
        let storedToday = 0;
        try {
          const v = localStorage.getItem(`trackowl_today_${todayKey}_${p.id}`);
          if (v) storedToday = Number(v) || 0;
        } catch (_) {}
        return {
          ...p,
          stats: {
            todaySeconds: storedToday,
            weeklySeconds: storedToday,
            weeklyIdleSeconds: 0,
            activityPercent: 0,
            keptIdleSeconds: 0,
            dateStr: todayKey
          }
        };
      });

      setProjects(seededList);
      setScreen('projects');
      fetchAndSubscribeTodos(userObj.id);
      reconcileOrphanedSessions(userObj.id);
      fetchDashboardStats(userObj.id, seededList);
      return null;
    } catch (err: any) {
      return err.message || 'Login encountered an unexpected error.';
    }
  }

  function handleSelectProject(project: Project) {
    setActiveProject(project);
    if (hasConsented()) {
      startTracking(project);
    } else {
      setScreen('consent');
    }
  }

  function handleConsentAccepted() {
    saveConsent();
    if (activeProject) startTracking(activeProject);
  }

  function handleConsentDeclined() {
    setActiveProject(null);
    setScreen('projects');
  }

  async function startTracking(project: Project) {
    if (!isOnline) {
      setTrackingError('You are currently offline. Please check your internet connection to start tracking.');
      return;
    }

    if (user?.id) {
      reconcileOrphanedSessions(user.id);
    }

    if (user?.tracking_enabled === false) {
      console.log('TRACKING BLOCKED: tracking_enabled is false');
      setTrackingError('Tracking has been disabled for your account by an administrator.');
      return;
    }

    // Enforcement: the member's scheduled working days, in ORG time.
    // Checked before the hour limits because it is the more fundamental
    // question — an unscheduled day has no allowance to spend in the first
    // place.
    const orgTz = orgTimezoneRef.current || orgTimezone || 'UTC';
    const todayStr = getOrgBusinessDate(orgTz);
    if (!isWorkDayNow(user?.work_days, orgTz)) {
      const todayName = WEEKDAY_FULL[isoWeekdayIn(orgTz)];
      setTrackingError(`${todayName} is not one of your scheduled working days.`);
      trackerAPI.focusWindow?.(true);
      setLimitReachedModal({
        type: 'non_work_day',
        dayName: todayName,
        scheduleLabel: workDaysLabel(user?.work_days),
        projectName: project.name
      });
      return;
    }

    // Enforcement: Daily & Weekly Limits (based on user's personal limits)
    const dailyLimitHours = user?.daily_limit;
    const weeklyLimitHours = user?.weekly_limit;

    const dailyLimitSecs = (typeof dailyLimitHours === 'number' && dailyLimitHours > 0) ? dailyLimitHours * 3600 : null;
    const weeklyLimitSecs = (typeof weeklyLimitHours === 'number' && weeklyLimitHours > 0) ? weeklyLimitHours * 3600 : null;

    // Use projectsRef.current (always the freshest state, updated by rollover/stats) to avoid
    // stale-closure bugs where `projects` still reflects yesterday's todaySeconds after a midnight rollover.
    const freshProjects = projectsRef.current.length > 0 ? projectsRef.current : projects;

    // Only count stats that belong to today's date in org timezone
    const totalToday = freshProjects.reduce((s, p) => {
      if (p.stats?.dateStr && p.stats.dateStr !== todayStr) return s;
      return s + (p.stats?.todaySeconds || 0);
    }, 0);
    const totalWeek = freshProjects.reduce((s, p) => s + (p.stats?.weeklySeconds || 0), 0);

    if (dailyLimitSecs !== null && totalToday >= dailyLimitSecs) {
      setTrackingError(`Daily limit (${dailyLimitHours}h) reached. Please contact your manager.`);
      trackerAPI.focusWindow?.(true);
      setLimitReachedModal({
        type: 'daily',
        limitHours: dailyLimitHours || 0,
        projectName: project.name
      });
      return;
    }
    if (weeklyLimitSecs !== null && totalWeek >= weeklyLimitSecs) {
      setTrackingError(`Weekly limit (${weeklyLimitHours}h) reached. Please contact your manager.`);
      trackerAPI.focusWindow?.(true);
      setLimitReachedModal({
        type: 'weekly',
        limitHours: weeklyLimitHours || 0,
        projectName: project.name
      });
      return;
    }

    // Seed the timer with the authoritative todaySeconds calculated by fetchDashboardStats
    const currentProj = (projectsRef.current || projects).find(p => p.id === project.id) || project;
    const dbTodaySecs = (currentProj.stats?.dateStr === todayStr ? currentProj.stats?.todaySeconds : 0)
      ?? (project.stats?.dateStr === todayStr ? project.stats?.todaySeconds : 0)
      ?? 0;
    const todaySecs = Math.max(sessionElapsedRef.current, dbTodaySecs);

    sessionElapsedRef.current = todaySecs;
    sessionStartTodaySecsRef.current = todaySecs;
    setLiveElapsed(todaySecs);

    setLiveIdleSeconds(0); // reset live idle counter for new session
    idleMinutesRef.current = 0; // reset inactivity counter for new session
    absoluteIdleRef.current = 0; // reset absolute idle counter for new session
    isAutoTerminatingRef.current = false;
    sessionAnchorMsRef.current = Date.now(); // blocks are counted from here
    currentBlockIdRef.current = null;      // start block tracking fresh
    blockHadActivityRef.current = false;
    blankBlockCountRef.current = 0;
    lastActiveBlockEndRef.current = null;
    idleClosedSessionRef.current = false;
    isHandlingIdleRef.current = false; // reset idle handler guard for new session
    setIsPaused(false);
    setTrackingError(null);
    setIsTracking(true);

    setScreen('tracker');

    try {
      const sb = await getSupabase();

      console.log('TRACKING ALLOWED: tracking_enabled is', user?.tracking_enabled);

      const { data: { session } } = await sb.auth.getSession();
      const token = session?.access_token;

      const res: any = await trackerAPI.startTracking(project.id, user?.id ?? '', token, getServerOffsetSecs());
      if (res?.status === 'error') {
        let rawErr = res.error || '';
        
        // Sanitize raw backend JSON errors if they somehow bubble up
        if (typeof rawErr === 'string' && rawErr.includes('{')) {
          try {
            const jsonPart = rawErr.substring(rawErr.indexOf('{'));
            const parsed = JSON.parse(jsonPart);
            if (parsed.message) rawErr = parsed.message;
          } catch (e) {
            // keep rawErr as is
          }
        }

        if (rawErr.includes('transport error') || rawErr.includes('Dns Failed')) {
          setTrackingError('Network error: Unable to reach the server. Please check your internet connection.');
          setIsOnline(false);
        } else {
          setTrackingError(rawErr && rawErr.length < 100 && !rawErr.includes('violates') ? rawErr : 'Unable to start tracking. Please try again or contact support.');
        }
        setIsTracking(false);
        setActiveProject(null);
        setScreen('projects');
        return;
      }
      setIsTracking(true);
      setSessionId(res?.session_id ?? null);
      // setScreen('tracker'); // already set at start for responsiveness

      // Notification Alert
      if (settingsRef.current?.tracking_alerts !== false) {
        trackerAPI.showNotification('Tracking Started', `Now tracking for ${project.name}`);
      }
    } catch (err: any) {
      let errMsg = err.toString();

      if (typeof errMsg === 'string' && errMsg.includes('{')) {
        try {
          const jsonPart = errMsg.substring(errMsg.indexOf('{'));
          const parsed = JSON.parse(jsonPart);
          if (parsed.message) errMsg = parsed.message;
        } catch (e) {
          // keep errMsg as is
        }
      }

      if (errMsg.includes('transport error') || errMsg.includes('Dns Failed')) {
        setTrackingError('Network error: Unable to reach the server. Please check your internet connection.');
        setIsOnline(false);
      } else {
        setTrackingError(errMsg && errMsg.length < 100 && !errMsg.includes('violates') ? errMsg : 'Unable to start tracking due to a system error. Please try again or contact support.');
      }
      setIsTracking(false);
      setActiveProject(null);
      setScreen('projects');
    }
  }

  async function handleStop() {
    const activeSessionId = sessionIdRef.current || sessionId;
    console.log('[App] handleStop called. SessionId:', activeSessionId, 'idleMinutes:', idleMinutesRef.current);

    // If an idle discard is in-flight (user clicked Stop while discard was pending),
    // wait for it to finish before syncing — otherwise stop_tracking re-uploads the samples.
    if (pendingIdleDiscardRef.current) {
      console.log('[App] Awaiting pending idle discard before stop...');
      try { await pendingIdleDiscardRef.current; } catch (_) {}
      pendingIdleDiscardRef.current = null;
    }

    try {
      const res: any = await trackerAPI.stopTracking();
      console.log('[App] stopTracking response:', res);
    } catch (err) {
      console.error('[App] stopTracking FAILED:', err);
    }

    // Persist final today's elapsed seconds immediately so there is zero delay or time loss.
    // Guard against stopping right after waking on a new org day before checkRollover's
    // 10s interval has fired — never save yesterday's elapsed counter under today's date key.
    const tzForStop = orgTimezoneRef.current || orgTimezone || 'UTC';
    const todayKey = getOrgBusinessDate(tzForStop);
    const finalElapsed = (orgDayRef.current !== null && orgDayRef.current !== todayKey)
      ? (tickDayRef.current === todayKey ? tickSecsOnDayRef.current : 0)
      : sessionElapsedRef.current;
    const stoppingProj = activeProjectRef.current || activeProject;
    if (stoppingProj && finalElapsed > 0) {
      try {
        localStorage.setItem(`trackowl_today_${todayKey}_${stoppingProj.id}`, String(finalElapsed));
      } catch (_) {}
      setProjects(prev => prev.map(p => p.id === stoppingProj.id ? {
        ...p,
        stats: {
          todaySeconds: Math.max((p.stats?.dateStr === todayKey ? p.stats?.todaySeconds : 0) || 0, finalElapsed),
          weeklySeconds: Math.max(p.stats?.weeklySeconds || 0, finalElapsed),
          weeklyIdleSeconds: p.stats?.weeklyIdleSeconds || 0,
          keptIdleSeconds: p.stats?.keptIdleSeconds || 0,
          activityPercent: p.stats?.activityPercent || 0,
          dateStr: todayKey
        }
      } : p));
    }

    // Reset idle overlay state first — this unblocks the UI immediately
    trackerAPI.setAlwaysOnTop?.(false);
    setIdlePaused(false);
    setLiveIdleSeconds(0);
    setIsTracking(false);
    setIsPaused(false);
    setSessionId(null);
    setActiveProject(null);
    sessionElapsedRef.current = 0;
    sessionStartTodaySecsRef.current = 0;
    setLiveElapsed(0);
    idleMinutesRef.current = 0;
    isHandlingIdleRef.current = false;
    pendingIdleDiscardRef.current = null;
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;
    sessionAnchorMsRef.current = null;
    currentBlockIdRef.current = null;
    blockHadActivityRef.current = false;
    blankBlockCountRef.current = 0;
    lastActiveBlockEndRef.current = null;
    idleClosedSessionRef.current = false;
    setScreen('projects');

    // Notification Alert
    if (settingsRef.current?.tracking_alerts !== false) {
      trackerAPI.showNotification('Tracking Stopped', 'Your session has ended.');
    }

    // Refresh from DB after a short delay to give the backend time to flush
    // the last activity samples and block records before we re-read.
    if (user) setTimeout(() => fetchDashboardStats(user.id, projectsRef.current || projects), 1500);
  }

  async function handlePause() {
    setIsPaused(true);
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;
    await trackerAPI.pauseTracking();
  }

  // Idle ends the session instead of pausing it. The session is closed at the end
  // of the last block that was actually worked, so its span matches what it earns.
  const closeSessionForIdle = async (cutoffIso: string, sid?: string) => {
    const activeSessionId = sid || sessionIdRef.current || sessionId;
    if (activeSessionId) {
      lastIdleSessionIdRef.current = activeSessionId;
    }
    try {
      await trackerAPI.stopTracking();
    } catch (err) {
      console.error('[App] stopTracking failed while closing for idle:', err);
    }
    if (activeSessionId) {
      try {
        const sb = await getSupabase();
        await sb.from('sessions').update({ ended_at: cutoffIso }).eq('id', activeSessionId);
        console.log('[App] Session closed for idle at block boundary:', cutoffIso, activeSessionId);
      } catch (err) {
        console.error('[App] Failed to set ended_at to block boundary:', err);
      }
    }
    idleClosedSessionRef.current = true;
    setIsPaused(true);
    setSessionId(null);
    sessionIdRef.current = null;
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;
  };

  // Leaving the away popup by choosing to KEEP the away time (e.g. offline work, call, meeting)
  const resumeFromIdle = async () => {
    trackerAPI.setAlwaysOnTop?.(false);
    setIdlePaused(false);
    (trackerAPI as any).stopIdleMonitoring();

    // Mark any blocks in the session as credited=true (since user kept the time)
    const activeSessionId = sessionIdRef.current || sessionId || lastIdleSessionIdRef.current;
    if (activeSessionId) {
      try {
        const sb = await getSupabase();
        await sb.from('block_records')
          .update({ credited: true })
          .eq('session_id', activeSessionId);
      } catch (e) {
        console.error('[App] Failed to credit block_records on resume:', e);
      }
    }

    setLiveIdleSeconds(0);
    idleMinutesRef.current = 0;
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;
    await handleResume();
  };

  async function handleResume() {
    // Start block tracking fresh. Without this the block that was open when we
    // paused stays "current" and empty, so the first sample after resuming would
    // close it as blank and immediately re-trigger the away popup.
    currentBlockIdRef.current = null;
    blockHadActivityRef.current = false;
    blankBlockCountRef.current = 0;
    lastActiveBlockEndRef.current = null;
    absoluteIdleRef.current = 0;
    isAutoTerminatingRef.current = false;


    const wasIdleClosed = idleClosedSessionRef.current || !sessionIdRef.current;
    idleClosedSessionRef.current = false;
    setIsPaused(false);

    const project = activeProjectRef.current || activeProject;

    if (wasIdleClosed && project) {
      console.log('[App] Resuming from idle-closed session — starting a fresh session');
      await startTracking(project);
      return;
    }

    const res: any = await trackerAPI.resumeTracking();
    if (res?.status === 'error' && (res?.error?.includes('No active session') || res?.error?.includes('error')) && project) {
      console.log('[App] resumeTracking failed with no active session in Rust — starting fresh session:', res?.error);
      await startTracking(project);
    }
  }

  async function handleLogout() {
    await handleStop();
    clearSession();
    setUser(null);
    setProjects([]);
    setTodos([]);
    if (realtimeRef.current) {
      const ch = realtimeRef.current;
      realtimeRef.current = null;
      getSupabase().then((sb: any) => sb.removeChannel(ch));
    }
    setScreen('login');
  }

  async function handleDeleteAccount() {
    if (user?.role?.toLowerCase() === 'owner') {
      throw new Error('Organization owners cannot delete their account from the app.');
    }
    const sb = await getSupabase();
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('No active session. Please log in again.');

    // Was a POST to an Express server on localhost:3001. That server is gone -
    // the app talks to Supabase directly now - so this failed with
    // ERR_CONNECTION_REFUSED for every user who pressed the button. The work
    // happens in the delete-account Edge Function, which needs the service role
    // to remove the auth user and so cannot run in the client.
    const { data, error: fnError } = await sb.functions.invoke('delete-account', {
      headers: { Authorization: `Bearer ${session.access_token}` }
    });

    if (fnError) {
      // A non-2xx reply carries the reason in the body; surface that rather
      // than the generic "Edge Function returned a non-2xx status code".
      let message = fnError.message || 'Failed to delete account';
      try {
        const body = await (fnError as any)?.context?.json?.();
        if (body?.error) message = body.error;
      } catch { /* keep the generic message */ }
      throw new Error(message);
    }
    if (data?.error) throw new Error(data.error);

    // Clear all local state and log out
    if (isTracking) {
      await handleStop();
    }
    clearSession();
    setUser(null);
    setProjects([]);
    setTodos([]);
    if (realtimeRef.current) {
      const ch = realtimeRef.current;
      realtimeRef.current = null;
      sb.removeChannel(ch);
    }
    setScreen('login');
    // User is already deleted on the server, so global signOut returns 403;
    // use local scope to clear the cached session cleanly.
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  }

  const handleTodoDone = useCallback(async (todoId: string) => {
    setTodos(prev => prev.filter(t => t.id !== todoId));
    const sb = await getSupabase();
    await sb.from('todos').update({ status: 'Done' }).eq('id', todoId);
  }, []);

  async function handleUpdateProfile(updated: Partial<User>): Promise<boolean> {
    if (!user) return false;
    try {
      const sb = await getSupabase();
      // count: an UPDATE blocked by RLS matches zero rows and returns NO error,
      // so without this a rejected write looks exactly like a successful one.
      const { error, count } = await sb
        .from('members')
        .update(updated, { count: 'exact' })
        .eq('id', user.id);
      if (error) throw error;
      if (count === 0) throw new Error('Profile update was not permitted.');

      const newUser = { ...user, ...updated };
      setUser(newUser);
      localStorage.setItem(USER_KEY, JSON.stringify(newUser));
      setScreen('projects');
      return true;
    } catch (err: any) {
      alert('Unable to update profile. Please try again or contact support.');
      return false;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Effects: Notifications
  // ─────────────────────────────────────────────────────────────────────────────

  // 1. Screenshot captured listener
  useEffect(() => {
    let unlisten: any = null;
    let isMounted = true;

    const setup = async () => {
      const u = await (trackerAPI as any).onScreenshotCaptured(() => {
        if (settingsRef.current?.screenshot_alerts !== false) {
          trackerAPI.showNotification('📸 Screenshot Captured', 'Your screen activity has been recorded.');
        }
      });
      if (!isMounted && u) {
        u(); // Clean up if unmounted before setup finished
      } else {
        unlisten = u;
      }
    };
    setup();
    // Listen for update progress
    const unlistenProgress = trackerAPI.onUpdateProgress((p: number) => setUpdateProgress(p));
    
    // Listen for update available
    const unlistenAvailable = trackerAPI.onUpdateAvailable((info: any) => {
      if (info.available && info.version) {
        setUpdateVersion(info.version);
        setIsForcedUpdate(true);
        setUpdateInstalling(true);
        setUpdateErrorMsg(null);
        trackerAPI.installUpdate().catch((e) => {
          console.error('Auto update failed:', e);
          setUpdateErrorMsg(typeof e === 'string' ? e : (e?.message || 'Update failed. Please retry or download manually.'));
          setUpdateInstalling(false);
        });
      }
    });

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
      if (unlistenProgress) unlistenProgress.then((fn: any) => fn && fn());
      if (unlistenAvailable) unlistenAvailable.then((fn: any) => fn && fn());
    };
  }, []); // Only run once on mount

  // 2. Tracking Reminder
  useEffect(() => {
    // Check ref immediately for interval creation
    if (!user || isTracking || settingsRef.current?.tracking_reminders === false) return;

    const intervalMin = settingsRef.current?.reminder_interval || 30;
    const intervalMs = intervalMin * 60_000;

    const interval = setInterval(() => {
      // Re-verify ref inside interval
      if (!isTracking && settingsRef.current?.tracking_reminders !== false) {
        trackerAPI.showNotification('⏰ Time to Track?', "You haven't started tracking time yet. Don't forget to clock in!");
      }
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isTracking, user?.id, user?.custom_fields?.notification_settings?.tracking_reminders, user?.custom_fields?.notification_settings?.reminder_interval]);

  const pageVariants = {
    initial: { opacity: 0, y: 8 },
    in: { opacity: 1, y: 0 },
    out: { opacity: 0, y: -8 }
  };
  const pageTransition: any = { type: 'tween', ease: 'easeInOut', duration: 0.2 };

  return (
    <div className="app-container">
      {/* ── Auto-update: Forced Fullscreen on Windows, Dismissible Banner on macOS ── */}
      {isForcedUpdate && updateVersion && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 99999,
          background: '#001338', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', padding: '24px',
          textAlign: 'center', userSelect: 'none'
        }}>
          <div style={{ maxWidth: '400px', width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '32px' }}>
            <img 
              src="/header-white.svg" 
              style={{ height: '64px', objectFit: 'contain', filter: 'drop-shadow(0 0 20px rgba(250, 204, 21, 0.6))' }}
              className="animate-pulse"
              alt="TrackOwl" 
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <h2 style={{ fontSize: '24px', fontWeight: '800', color: '#fff', letterSpacing: '-0.025em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', margin: 0 }}>
                <RefreshCcw className="animate-spin" style={{ width: '28px', height: '28px', color: '#facc15' }} />
                Updating TrackOwl
              </h2>
              <p style={{ fontSize: '14px', fontWeight: '500', color: '#cbd5e1', margin: 0 }}>
                Installing Version {updateVersion} — Please do not close the application.
              </p>
            </div>

            {!updateInstalling ? (
              <div style={{ width: '100%', padding: '16px', background: 'rgba(127,29,29,0.4)', border: '1px solid rgba(239,68,68,0.2)', color: '#fca5a5', fontSize: '14px', borderRadius: '12px', fontWeight: '500' }}>
                <p style={{ fontWeight: '700', margin: '0 0 4px 0' }}>Update Failed</p>
                {updateErrorMsg && (
                  <p style={{ fontSize: '12px', color: '#fecaca', margin: '6px 0 0 0', wordBreak: 'break-word' }}>
                    {updateErrorMsg}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px', flexWrap: 'wrap' }}>
                  <button
                    onClick={async () => {
                      setUpdateInstalling(true);
                      setUpdateErrorMsg(null);
                      try {
                        await trackerAPI.installUpdate();
                      } catch (e: any) {
                        console.error('Update retry failed:', e);
                        setUpdateErrorMsg(typeof e === 'string' ? e : (e?.message || 'Update failed. Please retry or download manually.'));
                        setUpdateInstalling(false);
                      }
                    }}
                    style={{ padding: '10px 20px', background: '#dc2626', color: '#fff', border: 'none', fontSize: '12px', fontWeight: '700', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    Retry Update
                  </button>
                  <button
                    onClick={async () => {
                      const url = `https://github.com/furqan-debug/TrackOwl/releases/tag/v${updateVersion}`;
                      try {
                        const opener = (window as any).__TAURI__?.opener;
                        if (opener?.openUrl) {
                          await opener.openUrl(url);
                        } else {
                          window.open(url, '_blank');
                        }
                      } catch {
                        window.open(url, '_blank');
                      }
                    }}
                    style={{ padding: '10px 20px', background: 'rgba(255,255,255,0.12)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)', fontSize: '12px', fontWeight: '700', borderRadius: '8px', cursor: 'pointer' }}
                  >
                    Download Manually
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', fontWeight: '700', color: '#94a3b8', padding: '0 4px' }}>
                  <span>{updateProgress === 100 ? 'Installing...' : 'Downloading assets...'}</span>
                  <span style={{ color: '#facc15', fontFamily: 'monospace' }}>{updateProgress}%</span>
                </div>
                
                <div style={{ width: '100%', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.05)', height: '12px', borderRadius: '9999px', overflow: 'hidden', padding: '2px' }}>
                  <div 
                    style={{ 
                      height: '100%', borderRadius: '9999px', transition: 'all 300ms ease',
                      width: `${updateProgress}%`,
                      background: 'linear-gradient(90deg, #facc15 0%, #eab308 100%)',
                      boxShadow: '0 0 10px rgba(250, 204, 21, 0.4)'
                    }}
                  />
                </div>

                {updateProgress === 100 && (
                  <p className="animate-bounce" style={{ fontSize: '12px', color: '#94a3b8', fontWeight: '600', marginTop: '16px', margin: 0 }}>
                    Finalizing installation and restarting...
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Non-forced Update Prompt (macOS) — Optional & Dismissible */}
      {!isForcedUpdate && updateVersion && !updateDismissed && (
        <div style={{
          position: 'fixed', top: '16px', right: '16px', zIndex: 99999,
          maxWidth: '360px', width: 'calc(100% - 32px)',
          background: '#001338', border: '1px solid rgba(250, 204, 21, 0.35)',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.5)',
          borderRadius: '16px', padding: '16px', color: '#fff'
        }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img src="/header-white.svg" style={{ height: '24px', objectFit: 'contain' }} alt="TrackOwl" />
              <span style={{ fontWeight: '700', fontSize: '14px', color: '#fff' }}>Update Available</span>
            </div>
            {!updateInstalling && (
              <button
                onClick={() => setUpdateDismissed(true)}
                style={{
                  background: 'transparent', border: 'none', color: '#94a3b8',
                  fontSize: '18px', cursor: 'pointer', padding: '0 4px', lineHeight: 1
                }}
                title="Dismiss"
              >
                ×
              </button>
            )}
          </div>
          <p style={{ fontSize: '12px', color: '#cbd5e1', margin: '8px 0 14px 0', lineHeight: 1.4 }}>
            Version {updateVersion} is ready to install with performance and feature improvements.
          </p>
          {updateInstalling ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8', fontWeight: '600' }}>
                <span>{updateProgress === 100 ? 'Installing...' : 'Downloading assets...'}</span>
                <span style={{ color: '#facc15' }}>{updateProgress}%</span>
              </div>
              <div style={{ width: '100%', background: 'rgba(255,255,255,0.1)', height: '6px', borderRadius: '9999px', overflow: 'hidden' }}>
                <div style={{ width: `${updateProgress}%`, height: '100%', background: '#facc15', transition: 'width 0.2s ease' }} />
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setUpdateDismissed(true)}
                style={{
                  padding: '7px 14px', borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.15)', background: 'transparent',
                  color: '#cbd5e1', fontSize: '12px', fontWeight: '600', cursor: 'pointer'
                }}
              >
                Later
              </button>
              <button
                onClick={async () => {
                  setUpdateInstalling(true);
                  try {
                    await trackerAPI.installUpdate();
                  } catch (e) {
                    console.error('Update failed:', e);
                    setUpdateInstalling(false);
                  }
                }}
                style={{
                  padding: '7px 16px', borderRadius: '8px', border: 'none',
                  background: 'linear-gradient(135deg, #facc15 0%, #eab308 100%)',
                  color: '#001338', fontSize: '12px', fontWeight: '700', cursor: 'pointer'
                }}
              >
                Update Now
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Limit Reached Alert Popup Modal ────────────────────────────────────── */}
      <AnimatePresence>
        {limitReachedModal && (
          <motion.div
            className="idle-fullscreen-overlay"
            style={{ zIndex: 999999 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              className="idle-popup-card"
              initial={{ scale: 0.94, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 8, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            >
              {/* Icon Beacon */}
              <div className="idle-icon-wrap" style={{ marginBottom: '1.25rem' }}>
                <div className="idle-icon-ring" style={{ borderColor: 'rgba(239, 68, 68, 0.45)' }} />
                <div className="idle-icon-ring idle-icon-ring-2" style={{ borderColor: 'rgba(239, 68, 68, 0.25)' }} />
                <div
                  className="idle-icon-core"
                  style={{
                    background: 'linear-gradient(145deg, rgba(239, 68, 68, 0.2) 0%, rgba(239, 68, 68, 0.08) 100%)',
                    borderColor: 'rgba(239, 68, 68, 0.35)',
                    color: '#ef4444'
                  }}
                >
                  <Clock size={22} />
                </div>
              </div>

              {/* Title & Subtitle */}
              <h2 className="idle-title" style={{ color: '#fff', fontSize: '1.2rem', marginBottom: '0.5rem' }}>
                {limitReachedModal.type === 'non_work_day'
                  ? 'Not a Working Day'
                  : limitReachedModal.type === 'daily'
                    ? 'Daily Limit Reached'
                    : 'Weekly Limit Reached'}
              </h2>
              <p className="idle-subtitle" style={{ color: '#94a3b8', fontSize: '0.8125rem', lineHeight: '1.5', marginBottom: '1.25rem' }}>
                {limitReachedModal.type === 'non_work_day' ? (
                  <>
                    <strong style={{ color: '#f1f5f9' }}>{limitReachedModal.dayName}</strong>{' '}
                    is not one of your scheduled working days, so tracking is unavailable.
                    Any time already tracked has been securely saved. Contact your manager
                    if your schedule needs changing.
                  </>
                ) : (
                  <>
                    You have reached your allocated{' '}
                    <strong style={{ color: '#f1f5f9' }}>{limitReachedModal.limitHours}h</strong>{' '}
                    {limitReachedModal.type === 'daily' ? 'daily' : 'weekly'} working limit. Tracking has been stopped and your tracked time has been securely saved.
                  </>
                )}
              </p>

              {/* Stat row */}
              <div className="idle-stat-row" style={{ marginBottom: '1.25rem' }}>
                <div className="idle-stat">
                  <span className="idle-stat-label">
                    {limitReachedModal.type === 'non_work_day' ? 'Your Working Days' : 'Allocated Limit'}
                  </span>
                  <span className="idle-stat-val" style={{ color: '#f1f5f9' }}>
                    {limitReachedModal.type === 'non_work_day'
                      ? (limitReachedModal.scheduleLabel || 'Not set')
                      : `${limitReachedModal.limitHours}h 00m`}
                  </span>
                </div>
                <div className="idle-stat-sep" />
                <div className="idle-stat">
                  <span className="idle-stat-label">
                    {limitReachedModal.type === 'non_work_day' ? 'Today' : 'Session Status'}
                  </span>
                  <span className="idle-stat-val" style={{ color: '#ef4444' }}>
                    {limitReachedModal.type === 'non_work_day'
                      ? (limitReachedModal.dayName || '')
                      : 'Completed'}
                  </span>
                </div>
              </div>

              {/* Action Button */}
              <button
                className="idle-action-resume"
                style={{
                  width: '100%',
                  background: 'var(--accent)',
                  color: '#000',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  padding: '0.75rem 1.25rem',
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  cursor: 'pointer',
                  border: 'none'
                }}
                onClick={() => {
                  trackerAPI.setAlwaysOnTop?.(false);
                  setLimitReachedModal(null);
                }}
              >
                Got it
                <span className="idle-kbd" style={{ background: 'rgba(0, 0, 0, 0.15)', color: '#000' }}>↵</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Linux input permission warning banner */}
      {linuxInputError && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9999,
          background: '#7c3aed', color: '#fff',
          padding: '10px 16px', fontSize: '0.78rem', lineHeight: '1.5',
          display: 'flex', alignItems: 'flex-start', gap: '10px',
        }}>
          <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>Activity tracking limited on Linux.</strong>{' '}
            TrackOwl cannot read keyboard/mouse events because your user is not in the{' '}
            <code style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 3, padding: '0 4px' }}>input</code> group.
            Screenshots are still captured.{' '}
            To fix, run in a terminal:{' '}
            <code style={{ background: 'rgba(255,255,255,0.15)', borderRadius: 3, padding: '0 4px' }}>sudo usermod -aG input $USER</code>
            {' '}then log out and back in.
          </span>
          <button
            onClick={() => setLinuxInputError(false)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#fff', cursor: 'pointer', flexShrink: 0, fontSize: '1rem', lineHeight: 1 }}
            aria-label="Dismiss"
          >✕</button>
        </div>
      )}

      {/* Linux Wayland session warning banner */}
      {linuxWaylandWarning && !linuxInputError && (
        <div style={{
          position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 9999,
          background: '#b45309', color: '#fff',
          padding: '10px 16px', fontSize: '0.78rem', lineHeight: '1.5',
          display: 'flex', alignItems: 'flex-start', gap: '10px',
        }}>
          <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            <strong>Wayland session detected.</strong>{' '}
            Wayland blocks apps from monitoring global keystrokes and clicks across other windows.
            To track activity, please switch to an <strong>X11 / Xorg</strong> session.
          </span>
          <button
            onClick={() => setLinuxWaylandWarning(false)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#fff', cursor: 'pointer', flexShrink: 0, fontSize: '1rem', lineHeight: 1 }}
            aria-label="Dismiss"
          >✕</button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {screen === 'login' && (
          <motion.div key="login" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
            <LoginScreen onLogin={handleLogin} rememberMe={rememberMe} setRememberMe={setRememberMe} />
          </motion.div>
        )}
        {screen === 'projects' && user && (
          <motion.div key="projects" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }}>
            <ProjectsScreen
              user={user}
              projects={projects}
              onSelect={handleSelectProject}
              onLogout={handleLogout}
              onSettings={() => setScreen('settings')}
              trackingError={trackingError}
              setTrackingError={setTrackingError}
              todos={todos}
              onTodoDone={handleTodoDone}
              activeProjectId={activeProject?.id}
              isTracking={isTracking}
              localElapsed={liveElapsed}
              orgTimezone={orgTimezone}
              onNonWorkDay={(dayName, scheduleLabel, projectName) => {
                setLimitReachedModal({ type: 'non_work_day', dayName, scheduleLabel, projectName });
              }}
              onLimitReached={(type, limitHours, projectName) => {
                trackerAPI.focusWindow?.(true);
                setLimitReachedModal({ type, limitHours, projectName });
              }}
            />
          </motion.div>
        )}
        {screen === 'consent' && user && activeProject && (
          <motion.div key="consent" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, flexDirection: 'column' }}>
            <ConsentScreen user={user} project={activeProject} onAccept={handleConsentAccepted} onDecline={handleConsentDeclined} />
          </motion.div>
        )}
        {screen === 'tracker' && user && activeProject && (
          <motion.div key="tracker" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }}>
            <TrackerScreen
              user={user}
              project={activeProject}
              sessionId={sessionId}
              idlePaused={idlePaused}
              onResumeFromIdle={resumeFromIdle}
              liveIdleSeconds={liveIdleSeconds}
              onStop={handleStop}
              onSettings={() => setScreen('settings')}
              todos={todos}
              onTodoDone={handleTodoDone}
              localElapsed={liveElapsed}
              orgTimezone={orgTimezone}
              isPaused={isPaused}
              onPauseResume={isPaused ? handleResume : handlePause}
            />
          </motion.div>
        )}
        {screen === 'settings' && user && (
          <motion.div key="settings" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }}>
            <SettingsScreen user={user} onSave={handleUpdateProfile} onBack={() => setScreen('projects')} onLogout={handleLogout} onDeleteAccount={handleDeleteAccount} />
          </motion.div>
        )}
        {screen === 'support' && user && (
          <motion.div key="support" initial="initial" animate="in" exit="out" variants={pageVariants} transition={pageTransition} style={{ display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0 }}>
            <SupportScreen user={user} onBack={() => setScreen('projects')} />
          </motion.div>
        )}
      </AnimatePresence>
      <AppFooter
        lastSyncTime={lastSyncTime}
        isSyncing={isSyncing}
        onSync={handleManualSync}
        isOnline={isOnline}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen: Login
// ─────────────────────────────────────────────────────────────────────────────
function LoginScreen({ onLogin, rememberMe, setRememberMe }: {
  onLogin: (email: string, password: string) => Promise<string | null>;
  rememberMe: boolean;
  setRememberMe: (v: boolean) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSent, setForgotSent] = useState(false);

  async function submitForgot(e: React.FormEvent) {
    e.preventDefault();
    setForgotError(null);
    setForgotLoading(true);
    try {
      const sb = await getSupabase();
      const adminPortalUrl = import.meta.env.VITE_ADMIN_PORTAL_URL || 'http://localhost:5174';
      const { error } = await sb.auth.resetPasswordForEmail(forgotEmail.trim(), {
        redirectTo: `${adminPortalUrl}/update-password`,
      });
      if (error) throw new Error(error.message);
      setForgotSent(true);
    } catch (err: any) {
      setForgotError(err.message);
    } finally {
      setForgotLoading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const err = await onLogin(email.trim(), password);
    if (err) setError(err);
    setLoading(false);
  }

  return (
    <div className="login-screen">
      <motion.div
        className="login-card"
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.05, duration: 0.3 }}
      >
        <div className="brand-header">
          <div className="brand-logo">
            <img src="/logo.png" style={{ width: 64, height: 64, objectFit: 'contain' }} alt="TrackOwl" />
          </div>
          <div className="brand-header-text">
            <h1 className="heading-1">{forgotMode ? 'Reset Password' : 'Welcome back'}</h1>
            <p className="text-muted">{forgotMode ? 'Enter your email for a reset link' : 'Sign in to TrackOwl'}</p>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {forgotMode ? (
            <motion.div key="forgot" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
              {forgotSent ? (
                <div style={{ textAlign: 'center', padding: '1.25rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ fontSize: '2rem' }}>📧</div>
                  <p style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9375rem' }}>Check your email</p>
                  <p className="text-muted" style={{ maxWidth: 280 }}>
                    A reset link was sent to <strong>{forgotEmail}</strong>. Open it to set a new password.
                  </p>
                  <button className="btn btn-secondary" style={{ width: '100%', marginTop: '0.25rem' }}
                    onClick={() => { setForgotMode(false); setForgotSent(false); setForgotEmail(''); }}>
                    Back to Sign In
                  </button>
                </div>
              ) : (
                <form onSubmit={submitForgot} className="login-form">
                  <div className="field-group">
                    <label className="field-label">Your Email</label>
                    <div style={{ position: 'relative' }}>
                      <Mail size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                      <input type="email" required autoFocus value={forgotEmail} onChange={e => setForgotEmail(e.target.value)}
                        placeholder="you@company.com" className="field-input" style={{ paddingLeft: '2.25rem' }} />
                    </div>
                  </div>
                  {forgotError && <div className="alert alert-warning"><ShieldAlert size={14} /><span>{forgotError}</span></div>}
                  <button type="submit" disabled={forgotLoading || !forgotEmail.trim()} className="btn btn-primary" style={{ width: '100%' }}>
                    {forgotLoading ? 'Sending…' : 'Send Reset Link'}
                    {!forgotLoading && <ArrowRight size={16} />}
                  </button>
                  <button type="button" className="btn btn-ghost" style={{ width: '100%', fontSize: '0.8125rem' }}
                    onClick={() => { setForgotMode(false); setForgotError(null); }}>
                    ← Back to Sign In
                  </button>
                </form>
              )}
            </motion.div>
          ) : (
            <motion.form key="login" onSubmit={submit} className="login-form"
              initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.2 }}>
              <div className="field-group">
                <label className="field-label">Email</label>
                <div style={{ position: 'relative' }}>
                  <Mail size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)' }} />
                  <input type="email" required autoFocus value={email} onChange={e => setEmail(e.target.value)}
                    placeholder="you@company.com" className="field-input" style={{ paddingLeft: '2.25rem' }} />
                </div>
              </div>

              <div className="field-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="field-label">Password</label>
                  <button type="button" onClick={() => { setForgotMode(true); setForgotEmail(email); setForgotError(null); }}
                    style={{ fontSize: '0.75rem', color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                    Forgot password?
                  </button>
                </div>
                <div style={{ position: 'relative' }}>
                  <Lock size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-tertiary)', pointerEvents: 'none' }} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="field-input"
                    style={{ paddingLeft: '2.25rem', paddingRight: '2.25rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                      background: 'none', border: 'none', cursor: 'pointer',
                      color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center',
                      padding: '2px'
                    }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {error && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  className="alert alert-warning" style={{ overflow: 'hidden' }}>
                  <ShieldAlert size={14} /><span>{error}</span>
                </motion.div>
              )}

              <label className="checkbox-wrap">
                <input type="checkbox" checked={rememberMe} onChange={e => setRememberMe(e.target.checked)} />
                <span>Keep me signed in</span>
              </label>

              <button type="submit" disabled={loading} className="btn btn-primary" style={{ width: '100%' }}>
                {loading ? 'Signing in…' : 'Sign In'}
                {!loading && <ArrowRight size={16} />}
              </button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Topbar
// ─────────────────────────────────────────────────────────────────────────────
function Topbar({ user, onLogout, onSettings, todoBadge, disabled, orgTimezone }: { user?: User; onLogout?: () => void; onSettings?: () => void; todoBadge?: number; disabled?: boolean; orgTimezone?: string }) {
  const initials = user?.full_name?.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'U';
  return (
    <header className="app-topbar">
      <div className="topbar-brand">
        <div className="topbar-logo">
          <img src="/header-white.svg" style={{ height: 24, width: 'auto', objectFit: 'contain' }} alt="TrackOwl" />
        </div>
      </div>
      {user && <LocalClock orgTimezone={orgTimezone} />}
      {user && onLogout && (
        <div className={`topbar-actions ${disabled ? 'disabled-actions' : ''}`}>
          {todoBadge != null && todoBadge > 0 && (
            <div style={{ position: 'relative', display: 'inline-flex' }} title={`${todoBadge} open task${todoBadge > 1 ? 's' : ''}`}>
              <ClipboardList size={18} style={{ color: '#fff' }} />
              <span style={{
                position: 'absolute', top: '-5px', right: '-7px',
                background: '#ef4444', color: '#fff', borderRadius: '999px',
                fontSize: '9px', fontWeight: 700, minWidth: '13px', height: '13px',
                display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 2px', lineHeight: 1,
              }}>{todoBadge > 9 ? '9+' : todoBadge}</span>
            </div>
          )}
          <div className="user-avatar" onClick={disabled ? undefined : onSettings} style={{ cursor: (onSettings && !disabled) ? 'pointer' : 'default', overflow: 'hidden' }}>
            <div className="user-avatar-wrap">
              {user.avatar_url ? (
                <SignedImage path={user.avatar_url} bucket="avatars" className="user-avatar-img" />
              ) : initials}
            </div>
          </div>
          <button onClick={disabled ? undefined : onLogout} className="btn btn-ghost" title={disabled ? "Stop timer to sign out" : "Sign out"} style={{ padding: '0.3rem', color: '#fff' }} disabled={disabled}>
            <LogOut size={16} />
          </button>
        </div>
      )}
    </header>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// My Tasks Panel
// ─────────────────────────────────────────────────────────────────────────────
function MyTasksPanel({ todos, onDone, disabled }: { todos: Todo[]; onDone: (id: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(true);
  // Which rows are showing their note. The window is 440px wide and this panel
  // sits under the project list, so a note shown permanently on every task
  // would push the rest off screen — one long note is enough to do it.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) =>
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  if (todos.length === 0) return null;
  return (
    <div className={`tasks-panel ${disabled ? 'disabled-actions' : ''}`}>
      <button onClick={() => setOpen(o => !o)} className={`tasks-panel-header ${open ? 'open' : ''}`}>
        <span className="tasks-panel-title">
          <ClipboardList size={12} />
          My Tasks
          <span className="tasks-badge">{todos.length > 9 ? '9+' : todos.length}</span>
        </span>
        {open ? <ChevronDown size={13} style={{ color: 'var(--text-tertiary)' }} /> : <ChevronUp size={13} style={{ color: 'var(--text-tertiary)' }} />}
      </button>

      {open && (
        <div className="tasks-list">
          {todos.map(todo => {
            const note = (todo.description || '').trim();
            const isOpen = expanded.has(todo.id);

            return (
              <div key={todo.id} className="task-item">
                <button className="task-check-btn" onClick={() => onDone(todo.id)} title="Mark as done">
                  <Circle size={14} />
                </button>

                {/* The whole row opens the note, not a small arrow — easier to
                    hit, and it is the obvious thing to press. Plain text when
                    there is no note, so nothing invites a press that does
                    nothing. */}
                {note ? (
                  <button
                    type="button"
                    className="task-body task-body-toggle"
                    onClick={() => toggle(todo.id)}
                    aria-expanded={isOpen}
                    title={isOpen ? 'Hide details' : 'Show details'}
                  >
                    <div className="task-line">
                      <span className="task-title">{todo.title}</span>
                      {todo.projectName && (
                        <span className="task-project-tag" style={{
                          background: 'var(--accent-light)',
                          color: 'var(--accent)',
                        }}>{todo.projectName}</span>
                      )}
                      <ChevronDown
                        size={12}
                        className={`task-caret ${isOpen ? 'open' : ''}`}
                      />
                    </div>

                    {isOpen && <p className="task-note">{note}</p>}

                    {todo.due_date && (
                      <div className="task-meta">
                        <Calendar size={10} />
                        {new Date(todo.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </div>
                    )}
                  </button>
                ) : (
                  <div className="task-body">
                    <div className="task-line">
                      <span className="task-title">{todo.title}</span>
                      {todo.projectName && (
                        <span className="task-project-tag" style={{
                          background: 'var(--accent-light)',
                          color: 'var(--accent)',
                        }}>{todo.projectName}</span>
                      )}
                    </div>

                    {todo.due_date && (
                      <div className="task-meta">
                        <Calendar size={10} />
                        {new Date(todo.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen: Projects
// ─────────────────────────────────────────────────────────────────────────────
function ProjectsScreen({ user, projects, onSelect, onLogout, onSettings, trackingError, setTrackingError, todos, onTodoDone, activeProjectId, isTracking, localElapsed, orgTimezone, onLimitReached, onNonWorkDay }: {
  user: User;
  projects: Project[];
  onSelect: (p: Project) => void;
  onLogout: () => void;
  onSettings: () => void;
  trackingError?: string | null;
  setTrackingError: (err: string | null) => void;
  todos: Todo[];
  onTodoDone: (id: string) => void;
  activeProjectId?: string | null;
  isTracking?: boolean;
  localElapsed?: number;
  orgTimezone?: string;
  onLimitReached?: (type: 'daily' | 'weekly', limitHours: number, projectName?: string) => void;
  onNonWorkDay?: (dayName: string, scheduleLabel: string, projectName?: string) => void;
}) {
  const tz = orgTimezone || 'UTC';
  const todayStr = getOrgBusinessDate(tz);

  const getProjectToday = (p: Project) => {
    if (isTracking && activeProjectId && p.id === activeProjectId) {
      return localElapsed || 0;
    }
    if (p.stats?.dateStr && p.stats.dateStr !== todayStr) {
      return 0;
    }
    return p.stats?.todaySeconds || 0;
  };

  const getProjectWeekly = (p: Project) => {
    const baseWeekly = p.stats?.weeklySeconds || 0;
    if (isTracking && activeProjectId && p.id === activeProjectId) {
      const todaySecs = (p.stats?.dateStr === todayStr ? p.stats?.todaySeconds : 0) || 0;
      const otherDaysWeekly = Math.max(0, baseWeekly - todaySecs);
      return otherDaysWeekly + (localElapsed || 0);
    }
    return baseWeekly;
  };

  const displayTotalToday = projects.reduce((s, p) => s + getProjectToday(p), 0);
  const displayTotalWeek = projects.reduce((s, p) => s + getProjectWeekly(p), 0);
  
  // Total tracked = all samples × 60s (including idle below limit)
  const totalToday = projects.reduce((s, p) => {
    if (p.stats?.dateStr && p.stats.dateStr !== todayStr) return s;
    return s + (p.stats?.todaySeconds || 0);
  }, 0);
  const totalWeek = projects.reduce((s, p) => s + (p.stats?.weeklySeconds || 0), 0);
  const tracked = projects.filter(p => (p.stats?.weeklySeconds || 0) > 0);
  const avgActivity = tracked.length > 0
    ? Math.round(tracked.reduce((s, p) => s + (p.stats?.activityPercent || 0), 0) / tracked.length)
    : 0;

  const dailyLimitHours = user.daily_limit;
  const weeklyLimitHours = user.weekly_limit;

  const dailyLimitSecs = (typeof dailyLimitHours === 'number' && dailyLimitHours > 0) ? dailyLimitHours * 3600 : null;
  const weeklyLimitSecs = (typeof weeklyLimitHours === 'number' && weeklyLimitHours > 0) ? weeklyLimitHours * 3600 : null;

  const isWeeklyLimitReached = weeklyLimitSecs !== null && totalWeek >= weeklyLimitSecs;
  const isDailyLimitReached = dailyLimitSecs !== null && totalToday >= dailyLimitSecs;
  const isNonWorkDay = !isWorkDayNow(user.work_days, orgTimezone);

  const todayProgressPct = dailyLimitSecs
    ? Math.min(100, Math.round((displayTotalToday / dailyLimitSecs) * 100))
    : 0;

  const itemVariants = {
    hidden: { opacity: 0, y: 10 },
    show: { opacity: 1, y: 0 },
  };

  return (
    <div className="projects-layout">
      <Topbar user={user} onLogout={onLogout} onSettings={onSettings} todoBadge={todos.length} orgTimezone={orgTimezone} />

      <div className="projects-scroll">
        {/* Stats Container (Hero + Secondary Strip) */}
        <div className="stats-container">
          <div className="stats-hero-card">
            <div className="stats-hero-header">
              <span className="stats-hero-pill">Today</span>
              {isTracking ? (
                <div className="stats-live-badge">
                  <span className="live-pulse-dot" />
                  <span>Live</span>
                </div>
              ) : (
                dailyLimitHours ? (
                  <span className="stats-hero-target-pill">
                    {todayProgressPct}% of {dailyLimitHours}h goal
                  </span>
                ) : null
              )}
            </div>

            <div className="stats-hero-body">
              <div className="stats-hero-value">{formatTime(displayTotalToday)}</div>
              {isTracking && dailyLimitHours && (
                <span className="stats-hero-target-pill">
                  {todayProgressPct}% of {dailyLimitHours}h goal
                </span>
              )}
            </div>

            {dailyLimitSecs && (
              <div className="stats-progress-track" title={`${todayProgressPct}% of daily limit`}>
                <div
                  className="stats-progress-fill"
                  style={{ width: `${Math.max(displayTotalToday > 0 ? 3 : 0, todayProgressPct)}%` }}
                />
              </div>
            )}

            {isTracking && (
              <div style={{ marginTop: '0.75rem', paddingTop: '0.625rem', borderTop: '1px solid rgba(15, 23, 42, 0.06)' }}>
                <BlockProgressBar elapsedSeconds={localElapsed || 0} />
              </div>
            )}
          </div>

          <div className="stats-secondary-grid">
            <div className="stats-secondary-card">
              <div className="stats-secondary-lbl">This Week</div>
              <div className="stats-secondary-val">{formatTime(displayTotalWeek)}</div>
            </div>
            <div className="stats-secondary-card">
              <div className="stats-secondary-lbl">Avg Activity</div>
              <div className="stats-secondary-val">{avgActivity}%</div>
            </div>
          </div>
        </div>

        {trackingError && (
          <div className="alert alert-warning" style={{ marginBottom: '0.75rem' }}>
            <ShieldAlert size={14} /><span>{trackingError}</span>
          </div>
        )}

        {user.tracking_enabled === false && (
          <div className="alert alert-warning" style={{ marginBottom: '1.5rem', background: 'rgba(252, 211, 77, 0.1)', borderColor: 'rgba(252, 211, 77, 0.3)' }}>
            <Lock size={14} style={{ color: 'var(--warning-text)' }} />
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Tracking is currently disabled for your account.</span>
          </div>
        )}

        <div className="section-header">
          <span className="section-title">Projects</span>
          <span className="section-count-badge">{projects.length} available</span>
        </div>

        {projects.length === 0 ? (
          <div className="projects-empty">
            <div className="projects-empty-icon"><CheckCircle2 size={24} /></div>
            <h3 className="heading-3">All caught up!</h3>
            <p className="text-muted" style={{ maxWidth: 260 }}>No active projects assigned. Contact your manager if this seems wrong.</p>
          </div>
        ) : (
          <motion.div className="project-list" variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.06 } } }} initial="hidden" animate="show">
            {projects.map((p, idx) => {
              const projectToday = getProjectToday(p);
              const projectWeekly = getProjectWeekly(p);
              const brandAccents = ['#0B2559', '#D4AF37', '#1E3A8A', '#D97706'];
              const projColor = brandAccents[idx % brandAccents.length];

              return (
                <motion.div key={p.id} variants={itemVariants}>
                  <div
                    className="project-card"
                    onClick={() => {
                      if (user.tracking_enabled === false) return;
                      if (isNonWorkDay) {
                        const todayName = WEEKDAY_FULL[isoWeekdayIn(orgTimezone)];
                        setTrackingError(`${todayName} is not one of your scheduled working days.`);
                        onNonWorkDay?.(todayName, workDaysLabel(user.work_days), p.name);
                        return;
                      }
                      if (isWeeklyLimitReached) {
                        setTrackingError(`Weekly limit (${weeklyLimitHours}h) reached. Please contact your manager.`);
                        onLimitReached?.('weekly', weeklyLimitHours || 0, p.name);
                        return;
                      }
                      if (isDailyLimitReached) {
                        setTrackingError(`Daily limit (${dailyLimitHours}h) reached. Please contact your manager.`);
                        onLimitReached?.('daily', dailyLimitHours || 0, p.name);
                        return;
                      }
                      onSelect(p);
                    }}
                    style={{ '--project-color': projColor } as any}
                  >
                    <div className="project-card-accent" />

                    <div className="project-card-body">
                      <div className="project-card-title">{p.name}</div>
                      {p.description && <div className="project-card-desc">{p.description}</div>}
                      {p.stats && (
                        <div className="project-card-meta">
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>
                            <strong style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{formatTime(projectWeekly)}</strong> this week
                          </span>
                          <span style={{ fontSize: '0.75rem', color: p.stats.activityPercent < 50 ? 'var(--danger)' : 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>
                            <strong style={{ fontWeight: 600 }}>{p.stats.activityPercent}%</strong> activity
                          </span>
                        </div>
                      )}
                    </div>

                    {p.stats && (
                      <div className="project-card-stats">
                        <div className="project-card-time">{formatTime(projectToday)}</div>
                        <div className="project-card-time-label">Today</div>
                      </div>
                    )}

                    <div className="project-card-footer">
                      <ChevronRight size={16} className="project-arrow" />
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}

        {/* Lightweight Summary Breakdown (Fills vertical balance when project count is small) */}
        {projects.length > 0 && projects.length < 4 && displayTotalWeek > 0 && (() => {
          const effectiveWeeklyGoalHours = weeklyLimitHours || (dailyLimitHours ? dailyLimitHours * Math.max(1, user.work_days?.length || 5) : null);
          const effectiveWeeklyGoalSecs = (typeof effectiveWeeklyGoalHours === 'number' && effectiveWeeklyGoalHours > 0)
            ? effectiveWeeklyGoalHours * 3600
            : null;

          const totalWeeklyCapacity = effectiveWeeklyGoalSecs
            ? Math.max(effectiveWeeklyGoalSecs, displayTotalWeek)
            : displayTotalWeek;

          const overallWeeklyPct = totalWeeklyCapacity > 0
            ? Math.min(100, Math.round((displayTotalWeek / totalWeeklyCapacity) * 100))
            : 0;

          // For small tracked times (>0), provide a minimum visible width so the indicator is visible
          const visualWeeklyPct = Math.max(displayTotalWeek > 0 ? 3 : 0, overallWeeklyPct);

          const activeProjects = projects.filter(p => getProjectWeekly(p) > 0);

          return (
            <div className="breakdown-card">
              <div className="breakdown-header">
                <span className="breakdown-title">This Week's Breakdown</span>
                <span className="breakdown-metric">
                  {formatTime(displayTotalWeek)} {effectiveWeeklyGoalHours ? `/ ${effectiveWeeklyGoalHours}h goal` : ''}
                </span>
              </div>

              <div className="breakdown-progress-track" title={`${overallWeeklyPct}% of weekly goal`}>
                {activeProjects.map((p, idx) => {
                  const sec = getProjectWeekly(p);
                  const projectShare = displayTotalWeek > 0 ? sec / displayTotalWeek : 0;
                  const pct = projectShare * visualWeeklyPct;
                  const isLast = idx === activeProjects.length - 1;
                  const brandAccents = ['#0B2559', '#D4AF37', '#1E3A8A', '#D97706'];
                  const segColor = brandAccents[idx % brandAccents.length];

                  return (
                    <div
                      key={p.id}
                      className="breakdown-progress-segment"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: segColor,
                        borderRadius: isLast && visualWeeklyPct < 100 ? '0 9999px 9999px 0' : undefined,
                      }}
                      title={`${p.name}: ${formatTime(sec)}`}
                    />
                  );
                })}
              </div>

              <div className="breakdown-legend">
                {activeProjects.map((p, idx) => {
                  const brandAccents = ['#0B2559', '#D4AF37', '#1E3A8A', '#D97706'];
                  const dotColor = brandAccents[idx % brandAccents.length];
                  return (
                    <div key={p.id} className="breakdown-legend-item">
                      <span
                        className="breakdown-legend-dot"
                        style={{ backgroundColor: dotColor }}
                      />
                      <span>{p.name}</span>
                      <strong style={{ color: 'var(--text-primary)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        ({formatTime(getProjectWeekly(p))})
                      </strong>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      <MyTasksPanel todos={todos} onDone={onTodoDone} />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen: Consent
// ─────────────────────────────────────────────────────────────────────────────
function ConsentScreen({ user, project, onAccept, onDecline }: {
  user: User;
  project: Project;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <div className="projects-layout">
      <Topbar />
      <div className="consent-scroll">
        <motion.div className="consent-card"
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}>

          <div className="consent-header">
            <div className="consent-icon">
              <ShieldAlert size={22} />
            </div>
            <h2 className="heading-2">Tracking Permissions</h2>
            <p className="text-muted" style={{ marginTop: '0.375rem' }}>
              About to track <strong style={{ color: 'var(--text-primary)' }}>{project.name}</strong>. Here's what's collected.
            </p>
          </div>

          <div className="consent-body">
            {(user.plan_type === 'Premium' || user.plan_type === 'Trial') && (
              <ConsentItem icon={<Eye size={16} />} title="Screenshots" desc="Up to 3 random captures every 10 min to verify work." />
            )}
            {(user.plan_type === 'Premium' || user.plan_type === 'Trial') && (
              <ConsentItem icon={<MonitorPlay size={16} />} title="Active Application" desc="Names of active windows (e.g. Chrome, VS Code)." />
            )}
            <ConsentItem icon={<MousePointerClick size={16} />} title="Activity Counts" desc="Mouse clicks and keystrokes count (not content)." />
            <ConsentItem icon={<MapPin size={16} />} title="General Location" desc="IP-based location for security auditing." />
            <div className="consent-note">
              Data is encrypted and only visible to your organization's admins. You can stop at any time.
            </div>
          </div>

          <div className="consent-actions">
            <button onClick={onAccept} className="btn btn-primary" style={{ width: '100%' }}>
              I Understand — Start Tracking
            </button>
            <button onClick={onDecline} className="btn btn-secondary" style={{ width: '100%' }}>
              Cancel
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function ConsentItem({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="consent-item">
      <div className="consent-item-icon">{icon}</div>
      <div>
        <div className="consent-item-title">{title}</div>
        <div className="consent-item-desc">{desc}</div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen: Tracker
// ─────────────────────────────────────────────────────────────────────────────
function TrackerScreen({ user, project, idlePaused = false, onResumeFromIdle, liveIdleSeconds = 0, onStop, onSettings, todos, onTodoDone, localElapsed = 0, orgTimezone, isPaused = false, onPauseResume }: {
  user: User;
  project: Project;
  sessionId?: string | null;
  idlePaused?: boolean;
  onResumeFromIdle?: () => void;
  liveIdleSeconds?: number;
  onStop: () => void;
  onSettings: () => void;
  todos: Todo[];
  onTodoDone: (id: string) => void;
  localElapsed?: number;
  orgTimezone?: string;
  isPaused?: boolean;
  onPauseResume?: () => void;
}) {
  const fmt = (n: number) => String(n).padStart(2, '0');

  // Auto-focus window, set always-on-top, and handle keyboard shortcuts when idle popup triggers
  useEffect(() => {
    if (!idlePaused) return;

    // Pop window to front with Always-On-Top
    trackerAPI.focusWindow?.(true);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        trackerAPI.setAlwaysOnTop?.(false);
        onResumeFromIdle?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      trackerAPI.setAlwaysOnTop?.(false);
    };
  }, [idlePaused, onResumeFromIdle]);

  const tz = orgTimezone || 'UTC';
  const todayStr = getOrgBusinessDate(tz);
  const baseKeptIdle = (project.stats?.dateStr === todayStr ? project.stats?.keptIdleSeconds : 0) || 0;

  // NEW FORMULA: Productive = Total Elapsed - Idle
  // liveIdleSeconds accumulates idle in the current unsaved session
  // baseKeptIdle is idle from previously completed/synced samples
  const totalIdleSeconds = baseKeptIdle + liveIdleSeconds;
  const displayProductive = Math.max(0, localElapsed - liveIdleSeconds);
  const displayIdle = totalIdleSeconds;

  const activeSecs = displayProductive;
  const hrsActive = Math.floor(activeSecs / 3600);
  const minsActive = Math.floor((activeSecs % 3600) / 60);
  const secsActive = activeSecs % 60;

  return (
    <div className="tracker-layout">
      {/* Idle Alert Popup */}
      <AnimatePresence>
        {idlePaused && (
          <motion.div
            className="idle-fullscreen-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              className="idle-popup-card"
              initial={{ scale: 0.94, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 8, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            >
              {/* Icon */}
              <div className="idle-icon-wrap">
                <div className="idle-icon-ring" />
                <div className="idle-icon-ring idle-icon-ring-2" />
                <div className="idle-icon-core">
                  <ShieldAlert size={22} />
                </div>
              </div>

              {/* Text */}
              <h2 className="idle-title">Away Detected</h2>
              <p className="idle-subtitle">
                No activity for <strong>{user?.idle_limit || 10} min</strong>
                {' · '}
                <span className="idle-project-inline">
                  <span className="idle-project-inline-dot" style={{ backgroundColor: project.color || 'var(--accent)' }} />
                  {project.name}
                </span>
              </p>

              {/* Time stat */}
              <div className="idle-stat-row">
                <div className="idle-stat">
                  <span className="idle-stat-label">Productive</span>
                  <span className="idle-stat-val">{fmt(hrsActive)}:{fmt(minsActive)}:{fmt(secsActive)}</span>
                </div>
                <div className="idle-stat-sep" />
                <div className="idle-stat">
                  <span className="idle-stat-label">Away</span>
                  <span className="idle-stat-val idle-stat-val-away">{user?.idle_limit || 10}m</span>
                </div>
              </div>

              {/* Actions */}
              <div className="idle-actions">
                <button
                  className="idle-action-resume"
                  onClick={() => {
                    trackerAPI.setAlwaysOnTop?.(false);
                    onResumeFromIdle?.();
                  }}
                >
                  <Play size={15} fill="currentColor" />
                  Resume
                  <span className="idle-kbd">↵</span>
                </button>

                {user?.keep_idle_mode !== 'never' && (
                  <button
                    className="idle-action-discard"
                    onClick={() => {
                      trackerAPI.setAlwaysOnTop?.(false);
                      (window as any).discardIdleTime?.(true);
                    }}
                  >
                    <Trash2 size={14} />
                    Discard idle
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <Topbar user={user} onLogout={onStop} onSettings={onSettings} todoBadge={todos.length} disabled={true} orgTimezone={orgTimezone} />

      <div className="tracker-body">
        <motion.div className="tracker-widget" initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.35 }}>
          <div className="tw-header">
            {isPaused ? (
              <div className="status-pill" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
                <div className="status-dot" style={{ backgroundColor: '#f59e0b' }} />
                Paused
              </div>
            ) : (
              <div className="status-pill status-live">
                <div className="status-dot" />
                Live
              </div>
            )}
            <div className="tracker-project-pill">
              <div className="tracker-project-dot" style={{ backgroundColor: project.color || 'var(--accent)' }} />
              <span className="tracker-project-name">{project.name}</span>
            </div>
          </div>

          <div className="timer-section" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: '0.625rem 0 0.875rem 0' }}>
            <span style={{ fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#666', marginBottom: '0.375rem' }}>
              Active Time
            </span>
            <div className="timer-display">
              {fmt(hrsActive)}:{fmt(minsActive)}:{fmt(secsActive)}
            </div>
          </div>

          <div style={{ width: '100%', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.625rem 0.875rem', marginBottom: '0.875rem' }}>
            <BlockProgressBar elapsedSeconds={localElapsed || 0} />
          </div>

          <div className="stats-dashboard">
            <div className="stat-item">
              <span className="stat-label">Productive</span>
              <span className="stat-value">{fmt(Math.floor(displayProductive / 3600))}:{fmt(Math.floor((displayProductive % 3600) / 60))}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Idle</span>
              <span className="stat-value">{fmt(Math.floor(displayIdle / 3600))}:{fmt(Math.floor((displayIdle % 3600) / 60))}</span>
            </div>
          </div>

          <div className="tracker-controls" style={{ display: 'flex', gap: '0.625rem', width: '100%' }}>
            {isPaused && (
              <button className="control-btn" onClick={onPauseResume || onResumeFromIdle} style={{ flex: 1, backgroundColor: 'var(--accent)', color: '#000', fontWeight: 600 }}>
                <Play size={14} fill="currentColor" />
                Resume Tracking
              </button>
            )}
            <button className="control-btn action-stop" onClick={onStop} style={{ flex: isPaused ? 1 : undefined }}>
              <Square size={14} fill="currentColor" />
              Stop Session
            </button>
          </div>

          <p className="timer-subtext">
            TrackOwl
          </p>
        </motion.div>
      </div>

      <MyTasksPanel todos={todos} onDone={onTodoDone} />
    </div>
  );
}
