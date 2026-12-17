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

const MONOGRAMS: Partial<Record<BrandIconKey, { letter: string; color: string; label: string }>> = {
    gusto: { letter: 'g', color: '#F45D48', label: 'Gusto' },
    deel: { letter: 'd', color: '#15357A', label: 'Deel' },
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

    const icon = SVG_ICONS[brand];
    const isDarkMono = brand === 'github';

    if (icon) {
        return (
            <div
                className={clsx(
                    boxSize,
                    'border border-border bg-main flex items-center justify-center shrink-0',
                    className
                )}
                aria-hidden="true"
            >
                <svg
                    viewBox="0 0 24 24"
                    className={clsx(glyphSize, isDarkMono && 'text-slate-900 dark:text-white fill-current')}
                    style={isDarkMono ? undefined : { fill: `#${icon.hex}` }}
                >
                    <path d={icon.path} />
                </svg>
            </div>
        );
    }

    const mono = MONOGRAMS[brand];
    if (mono) {
        return (
            <div
                className={clsx(
                    boxSize,
                    'border border-border bg-main flex items-center justify-center shrink-0',
                    className
                )}
                aria-hidden="true"
            >
                <span
                    className={clsx(
                        'font-extrabold leading-none tracking-tight select-none',
                        size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-[18px]'
                    )}
                    style={{ color: brand === 'deel' ? undefined : mono.color }}
                >
                    <span className={brand === 'deel' ? 'text-[#15357A] dark:text-blue-400' : undefined}>
                        {mono.letter}
                    </span>
                </span>
            </div>
        );
    }

    return (
        <div
            className={clsx(
                boxSize,
                'border border-border bg-main flex items-center justify-center shrink-0 text-text-muted text-xs font-bold',
                className
            )}
            aria-hidden="true"
        >
            {brand.slice(0, 2).toUpperCase()}
        </div>
    );
}
