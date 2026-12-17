import clsx from 'clsx';
import {
    siAdp,
    siAsana,
    siClickup,
    siDiscord,
    siGithub,
    siGitlab,
    siGooglecalendar,
    siGooglechat,
    siJira,
    siLinear,
    siQuickbooks,
    siTrello,
    siXero,
    siZapier,
} from 'simple-icons';
import { siMicrosoftteams, siSlack } from 'brand-icons';

export type BrandIconKey =
    | 'slack'
    | 'ms_teams'
    | 'discord'
    | 'google_chat'
    | 'webhook'
    | 'github'
    | 'jira'
    | 'linear'
    | 'trello'
    | 'clickup'
    | 'asana'
    | 'gitlab'
    | 'quickbooks'
    | 'xero'
    | 'gusto'
    | 'adp'
    | 'deel'
    | 'ical';

interface SimpleIconDef {
    path: string;
    hex: string;
    title: string;
}

const SVG_ICONS: Partial<Record<BrandIconKey, SimpleIconDef>> = {
    slack: siSlack,
    ms_teams: siMicrosoftteams,
    discord: siDiscord,
    google_chat: siGooglechat,
    webhook: siZapier,
    github: siGithub,
    jira: siJira,
    linear: siLinear,
    trello: siTrello,
    clickup: siClickup,
    asana: siAsana,
    gitlab: siGitlab,
    quickbooks: siQuickbooks,
    xero: siXero,
    adp: siAdp,
    ical: siGooglecalendar,
};

const MONOGRAMS: Partial<Record<BrandIconKey, { letter: string; color: string }>> = {
    gusto: { letter: 'g', color: '#F45D48' },
    deel: { letter: 'd', color: '#15357A' },
};

interface IntegrationBrandIconProps {
    brand: BrandIconKey;
    size?: 'sm' | 'md' | 'lg';
    className?: string;
}

export function IntegrationBrandIcon({
    brand,
    size = 'md',
    className,
}: IntegrationBrandIconProps) {
    const boxSize =
        size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-11 h-11 rounded-xl' : 'w-10 h-10 rounded-xl';
    const glyphSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-5 h-5' : 'w-[19px] h-[19px]';

    // Crisp light tile in both themes so dark vendor marks (Slack #4A154B,
    // GitHub #181717, Jira #0052CC, Deel #15357A) stay 100% legible in dark mode.
    const tileClasses = clsx(
        boxSize,
        'bg-white dark:bg-slate-100 border border-slate-200 dark:border-white/20 shadow-xs flex items-center justify-center shrink-0',
        className
    );

    const icon = SVG_ICONS[brand];

    if (icon) {
        return (
            <div className={tileClasses} aria-hidden="true">
                <svg viewBox="0 0 24 24" className={glyphSize} style={{ fill: `#${icon.hex}` }}>
                    <path d={icon.path} />
                </svg>
            </div>
        );
    }

    const mono = MONOGRAMS[brand];
    if (mono) {
        return (
            <div className={tileClasses} aria-hidden="true">
                <span
                    className={clsx(
                        'font-extrabold leading-none tracking-tight select-none',
                        size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-[18px]'
                    )}
                    style={{ color: mono.color }}
                >
                    {mono.letter}
                </span>
            </div>
        );
    }

    return (
        <div className={clsx(tileClasses, 'text-slate-700 text-xs font-bold')} aria-hidden="true">
            {brand.slice(0, 2).toUpperCase()}
        </div>
    );
}
