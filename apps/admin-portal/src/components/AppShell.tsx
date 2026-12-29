import { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Menu, Sun, Moon } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { MobileNav } from './MobileNav.tsx';
import { useAuth } from '../context/AuthContext';
import { LockScreen } from './access/LockScreen';
import { useTheme } from '../hooks/useTheme';
import logoDark from '../assets/branding/logo-dark.webp';
import logoLight from '../assets/branding/logo-light.webp';

interface AppShellProps {
    children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
    const location = useLocation();
    const [mobileMenuPath, setMobileMenuPath] = useState<string | null>(null);
    const mobileMenuOpen = mobileMenuPath === location.pathname;
    const setMobileMenuOpen = (open: boolean) => setMobileMenuPath(open ? location.pathname : null);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const { organization } = useAuth();
    const { theme, toggleTheme } = useTheme();
    const isLockedPath = location.pathname === '/dashboard/pricing' || location.pathname === '/dashboard/settings/billing';
    const isLocked = organization?.subscription_status === 'Locked' && !isLockedPath;

    const mainRef = useRef<HTMLElement>(null);

    useEffect(() => {
        // Ensure that navigating between pages, forms, or detail views always starts at the top
        mainRef.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }, [location.pathname, location.search]);

    useEffect(() => {
        function handleEscape(e: KeyboardEvent) {
            if (e.key === 'Escape') setMobileMenuPath(null);
        }
        document.addEventListener('keydown', handleEscape);
        return () => document.removeEventListener('keydown', handleEscape);
    }, []);

    return (
        <div className="flex h-screen bg-[var(--bg-main)] text-[var(--text-main)] overflow-hidden font-sans">
            {isLocked && <LockScreen />}
            
            {/* Desktop Sidebar */}
            <div className="hidden md:flex h-full shrink-0">
                <Sidebar 
                    isCollapsed={sidebarCollapsed} 
                    onToggle={() => setSidebarCollapsed(!sidebarCollapsed)} 
                />
            </div>

            <div className="flex-1 flex flex-col min-w-0 h-full relative">
                {/* Mobile Top Bar — hidden on md+ */}
                <div className="md:hidden sticky top-0 z-[60] flex items-center justify-between px-4 h-14 bg-[var(--bg-surface)] border-b border-[var(--border-color)] shrink-0">
                    <img
                        src={theme === 'dark' ? logoDark : logoLight}
                        alt="TrackOwl"
                        className="h-8 w-auto object-contain"
                    />
                    <div className="flex items-center gap-2">
                        <button
                            onClick={toggleTheme}
                            className="w-10 h-10 flex items-center justify-center rounded-xl border border-[var(--border-color)] text-[var(--text-muted)] hover:text-primary hover:bg-primary/5 active:scale-95 transition-all"
                            aria-label="Toggle theme"
                        >
                            {theme === 'dark' ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
                        </button>
                        <button
                            onClick={() => setMobileMenuOpen(true)}
                            className="w-10 h-10 flex items-center justify-center rounded-xl bg-primary text-white shadow-md active:scale-95 transition-all"
                            aria-label="Open menu"
                        >
                            <Menu className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
                    {/* Mobile overlay */}
                    {mobileMenuOpen && (
                        <MobileNav onClose={() => setMobileMenuOpen(false)} />
                    )}

                    <main ref={mainRef} className="flex-1 overflow-y-auto no-scrollbar">
                        <div className="max-w-[1600px] mx-auto w-full min-h-full py-4 px-3 md:py-6 md:px-4 lg:px-6">
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </div>
    );
}
