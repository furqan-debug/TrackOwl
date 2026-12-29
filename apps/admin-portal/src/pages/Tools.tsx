import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
    ArrowLeft,
    ArrowRight,
    Calculator,
    Clock,
    Download,
    FileSpreadsheet,
    Percent,
    Printer,
    RotateCcw,
} from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import { BlogHeader } from '../components/blog/BlogChrome';
import { Footer } from '../components/Footer';
import { ContactModal } from '../components/ContactModal';
import { SITE_ORIGIN, useSeo } from '../lib/useSeo';

const SERIF = 'font-editorial-serif';

type ToolSlug = 'roi-calculator' | 'timesheet-calculator' | 'utilization-calculator';

interface ToolMeta {
    slug: ToolSlug;
    name: string;
    shortName: string;
    eyebrow: string;
    title: string;
    description: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string[];
    relatedBlogSlug: string;
    relatedBlogTitle: string;
}

const TOOLS_CATALOG: ToolMeta[] = [
    {
        slug: 'roi-calculator',
        name: 'Time-Tracking ROI Calculator',
        shortName: 'ROI Calculator',
        eyebrow: 'Financial Impact',
        title: 'Time-Tracking ROI & Unbilled Hours Calculator',
        description:
            'Estimate how much revenue your team loses to unrecorded minutes and manual Friday timesheet admin—and compare it against automated tracking at $2.99/user.',
        metaTitle: 'Free Time-Tracking ROI & Unbilled Hours Calculator | TrackOwl',
        metaDescription:
            'Calculate annual revenue recovered from unbilled minutes and manual timesheet administration. Compare time-tracking ROI for remote teams and agencies.',
        keywords: [
            'time tracking roi calculator',
            'unbilled hours calculator',
            'timesheet admin savings',
            'agency time tracking roi',
            'TrackOwl pricing calculator',
        ],
        relatedBlogSlug: 'employee-time-tracking-for-remote-and-hybrid-teams',
        relatedBlogTitle: 'Employee Time Tracking for Remote & Hybrid Teams',
    },
    {
        slug: 'timesheet-calculator',
        name: 'Timesheet & Overtime Calculator',
        shortName: 'Timesheet Calculator',
        eyebrow: 'Payroll & Attendance',
        title: 'Free Weekly Timesheet & Overtime Pay Calculator',
        description:
            'Enter daily clock-in, clock-out, and unpaid break minutes to compute regular hours, overtime pay, and gross payroll. Export as CSV or print directly, or download blank templates.',
        metaTitle: 'Free Timesheet & Overtime Pay Calculator (CSV & Print) | TrackOwl',
        metaDescription:
            'Calculate weekly work hours, unpaid breaks, and 1.5x overtime pay instantly. Export to CSV, print clean timesheets, or download free weekly and bi-weekly templates.',
        keywords: [
            'free timesheet calculator',
            'overtime pay calculator',
            'weekly hours calculator',
            'free timesheet template csv',
            'bi-weekly timesheet template',
        ],
        relatedBlogSlug: 'automated-timesheets-and-approvals-for-distributed-teams',
        relatedBlogTitle: 'Automated Timesheets & Approval Workflows',
    },
    {
        slug: 'utilization-calculator',
        name: 'Agency Utilization & FTE Calculator',
        shortName: 'Utilization & FTE',
        eyebrow: 'Capacity Planning',
        title: 'Agency Billable Utilization & FTE Capacity Calculator',
        description:
            'Measure your team’s billable utilization percentage, full-time equivalent (FTE) headcount, and the annual revenue impact of closing your utilization gap.',
        metaTitle: 'Free Billable Utilization & FTE Calculator for Agencies | TrackOwl',
        metaDescription:
            'Compute agency billable utilization rate, full-time equivalent (FTE) capacity, and revenue gap from non-billable hours in seconds.',
        keywords: [
            'billable utilization calculator',
            'fte calculator',
            'agency capacity planning calculator',
            'billable hours utilization rate',
            'workforce utilization formula',
        ],
        relatedBlogSlug: 'workforce-management-project-budgets-and-billable-hours',
        relatedBlogTitle: 'Workforce Management for Agencies & Service Teams',
    },
];

function formatCurrency(value: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(Number.isFinite(value) ? value : 0);
}

function formatNumber(value: number, decimals = 1): string {
    return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: decimals,
        minimumFractionDigits: decimals === 0 ? 0 : Math.min(decimals, 1),
    }).format(Number.isFinite(value) ? value : 0);
}

function downloadCsvFile(filename: string, content: string) {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}

/* -------------------------------------------------------------------------- */
/* 1. ROI CALCULATOR                                                          */
/* -------------------------------------------------------------------------- */
function RoiCalculatorWidget({ onDemo }: { onDemo: () => void }) {
    const navigate = useNavigate();
    const [teamSize, setTeamSize] = useState(25);
    const [hourlyRate, setHourlyRate] = useState(65);
    const [unbilledMinsPerDay, setUnbilledMinsPerDay] = useState(18);
    const [adminHoursPerWeek, setAdminHoursPerWeek] = useState(4);
    const [workingDaysPerYear, setWorkingDaysPerYear] = useState(240);

    const results = useMemo(() => {
        const safeTeam = Math.max(1, teamSize);
        const safeRate = Math.max(0, hourlyRate);
        const safeMins = Math.max(0, unbilledMinsPerDay);
        const safeAdmin = Math.max(0, adminHoursPerWeek);
        const safeDays = Math.max(1, workingDaysPerYear);

        const recoveredHoursPerYear = (safeTeam * safeMins * safeDays) / 60;
        const recoveredRevenuePerYear = recoveredHoursPerYear * safeRate;
        const adminHoursSavedPerYear = safeAdmin * 50;
        const adminCostSavedPerYear = adminHoursSavedPerYear * safeRate;
        const totalAnnualValue = recoveredRevenuePerYear + adminCostSavedPerYear;

        const trackOwlAnnualCost = safeTeam * 2.99 * 12;
        const netAnnualGain = totalAnnualValue - trackOwlAnnualCost;
        const roiMultiple =
            trackOwlAnnualCost > 0 ? totalAnnualValue / trackOwlAnnualCost : 0;

        return {
            recoveredHoursPerYear,
            recoveredRevenuePerYear,
            adminHoursSavedPerYear,
            adminCostSavedPerYear,
            totalAnnualValue,
            trackOwlAnnualCost,
            netAnnualGain,
            roiMultiple,
        };
    }, [teamSize, hourlyRate, unbilledMinsPerDay, adminHoursPerWeek, workingDaysPerYear]);

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
                <div>
                    <h2 className="text-base font-semibold text-[#001338]">
                        Your team assumptions
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                        Adjust sliders or type values directly to model your workspace.
                    </p>
                </div>

                <div className="space-y-5">
                    <div>
                        <div className="flex justify-between text-sm mb-1.5">
                            <label htmlFor="roi-team" className="font-medium text-slate-700">
                                Team size (tracked members)
                            </label>
                            <span className="font-semibold text-[#001338] tabular-nums">
                                {teamSize} people
                            </span>
                        </div>
                        <input
                            id="roi-team"
                            type="range"
                            min={1}
                            max={250}
                            value={teamSize}
                            onChange={(e) => setTeamSize(Number(e.target.value))}
                            className="w-full accent-[#001338]"
                        />
                    </div>

                    <div>
                        <div className="flex justify-between text-sm mb-1.5">
                            <label htmlFor="roi-rate" className="font-medium text-slate-700">
                                Blended hourly / billable rate (USD)
                            </label>
                            <span className="font-semibold text-[#001338] tabular-nums">
                                ${hourlyRate}/hr
                            </span>
                        </div>
                        <input
                            id="roi-rate"
                            type="range"
                            min={10}
                            max={250}
                            step={5}
                            value={hourlyRate}
                            onChange={(e) => setHourlyRate(Number(e.target.value))}
                            className="w-full accent-[#001338]"
                        />
                    </div>

                    <div>
                        <div className="flex justify-between text-sm mb-1.5">
                            <label htmlFor="roi-mins" className="font-medium text-slate-700">
                                Unrecorded billable minutes / person / day
                            </label>
                            <span className="font-semibold text-[#001338] tabular-nums">
                                {unbilledMinsPerDay} min/day
                            </span>
                        </div>
                        <input
                            id="roi-mins"
                            type="range"
                            min={0}
                            max={60}
                            value={unbilledMinsPerDay}
                            onChange={(e) => setUnbilledMinsPerDay(Number(e.target.value))}
                            className="w-full accent-[#001338]"
                        />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                        <div>
                            <label
                                htmlFor="roi-admin"
                                className="block text-xs font-medium text-slate-600 mb-1.5"
                            >
                                Manual timesheet admin (hrs/week)
                            </label>
                            <input
                                id="roi-admin"
                                type="number"
                                min={0}
                                max={80}
                                value={adminHoursPerWeek}
                                onChange={(e) => setAdminHoursPerWeek(Number(e.target.value))}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="roi-days"
                                className="block text-xs font-medium text-slate-600 mb-1.5"
                            >
                                Working days / year
                            </label>
                            <input
                                id="roi-days"
                                type="number"
                                min={100}
                                max={365}
                                value={workingDaysPerYear}
                                onChange={(e) => setWorkingDaysPerYear(Number(e.target.value))}
                                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8 space-y-6">
                <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B]">
                        Estimated Annual Impact
                    </p>
                    <p
                        className={twMerge(
                            SERIF,
                            'mt-1 text-4xl sm:text-5xl font-medium tracking-[-0.02em] text-[#001338] tabular-nums'
                        )}
                    >
                        {formatCurrency(results.totalAnnualValue)}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                        Total recovered value per year across {teamSize} team members
                    </p>
                </div>

                <dl className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-600">Recovered billable hours / year</dt>
                        <dd className="font-semibold text-[#001338] tabular-nums">
                            {formatNumber(results.recoveredHoursPerYear, 0)} hrs (
                            {formatCurrency(results.recoveredRevenuePerYear)})
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-600">Payroll &amp; timesheet admin saved</dt>
                        <dd className="font-semibold text-[#001338] tabular-nums">
                            {formatNumber(results.adminHoursSavedPerYear, 0)} hrs (
                            {formatCurrency(results.adminCostSavedPerYear)})
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-600">
                            TrackOwl annual cost ($2.99/user/mo)
                        </dt>
                        <dd className="font-semibold text-[#001338] tabular-nums">
                            {formatCurrency(results.trackOwlAnnualCost)}
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="font-semibold text-[#001338]">Net annual gain &amp; ROI</dt>
                        <dd className="font-semibold text-emerald-700 tabular-nums">
                            {formatCurrency(results.netAnnualGain)} (
                            {formatNumber(results.roiMultiple, 1)}×)
                        </dd>
                    </div>
                </dl>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => navigate('/signup')}
                        className="px-5 py-2.5 rounded-lg bg-[#001338] text-white text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer"
                    >
                        Start free trial
                    </button>
                    <button
                        type="button"
                        onClick={onDemo}
                        className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-[#001338] text-sm font-semibold hover:border-[#001338] transition-colors cursor-pointer"
                    >
                        Request a demo
                    </button>
                </div>
            </div>
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* 2. TIMESHEET & OVERTIME CALCULATOR + CSV TEMPLATES                         */
/* -------------------------------------------------------------------------- */
interface DayRow {
    day: string;
    start: string;
    end: string;
    breakMins: number;
}

const DEFAULT_WEEK: DayRow[] = [
    { day: 'Monday', start: '09:00', end: '17:30', breakMins: 30 },
    { day: 'Tuesday', start: '09:00', end: '18:00', breakMins: 30 },
    { day: 'Wednesday', start: '09:00', end: '17:30', breakMins: 30 },
    { day: 'Thursday', start: '09:00', end: '18:30', breakMins: 30 },
    { day: 'Friday', start: '09:00', end: '17:30', breakMins: 30 },
    { day: 'Saturday', start: '', end: '', breakMins: 0 },
    { day: 'Sunday', start: '', end: '', breakMins: 0 },
];

function computeRowHours(row: DayRow): number {
    if (!row.start || !row.end) return 0;
    const [sh, sm] = row.start.split(':').map(Number);
    const [eh, em] = row.end.split(':').map(Number);
    if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
    let diffMins = eh * 60 + em - (sh * 60 + sm);
    if (diffMins < 0) diffMins += 24 * 60;
    const netMins = Math.max(0, diffMins - Math.max(0, row.breakMins || 0));
    return netMins / 60;
}

function TimesheetCalculatorWidget() {
    const navigate = useNavigate();
    const [rows, setRows] = useState<DayRow[]>(DEFAULT_WEEK);
    const [hourlyRate, setHourlyRate] = useState(32);
    const [overtimeThreshold, setOvertimeThreshold] = useState(40);
    const [overtimeMultiplier, setOvertimeMultiplier] = useState(1.5);

    const summary = useMemo(() => {
        const dailyHours = rows.map(computeRowHours);
        const totalHours = dailyHours.reduce((acc, h) => acc + h, 0);
        const threshold = Math.max(0, overtimeThreshold);
        const regularHours = Math.min(totalHours, threshold);
        const overtimeHours = Math.max(0, totalHours - threshold);
        const regularPay = regularHours * Math.max(0, hourlyRate);
        const overtimePay =
            overtimeHours * Math.max(0, hourlyRate) * Math.max(1, overtimeMultiplier);
        const grossPay = regularPay + overtimePay;

        return {
            dailyHours,
            totalHours,
            regularHours,
            overtimeHours,
            regularPay,
            overtimePay,
            grossPay,
        };
    }, [rows, hourlyRate, overtimeThreshold, overtimeMultiplier]);

    const updateRow = (index: number, patch: Partial<DayRow>) => {
        setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    };

    const handleExportCurrentCsv = () => {
        const header = 'Day,Clock In,Clock Out,Unpaid Break (min),Net Hours';
        const lines = rows.map(
            (r, i) =>
                `${r.day},${r.start || '-'},${r.end || '-'},${r.breakMins},${summary.dailyHours[i].toFixed(2)}`
        );
        lines.push('');
        lines.push(`Total Hours,,,,${summary.totalHours.toFixed(2)}`);
        lines.push(`Regular Hours,,,,${summary.regularHours.toFixed(2)}`);
        lines.push(`Overtime Hours,,,,${summary.overtimeHours.toFixed(2)}`);
        lines.push(`Gross Pay (USD),,,,${summary.grossPay.toFixed(2)}`);
        downloadCsvFile('trackowl-weekly-timesheet.csv', [header, ...lines].join('\n'));
    };

    const handleDownloadBlankTemplate = (kind: 'weekly' | 'biweekly') => {
        const header =
            'Employee Name,Date,Day,Project / Task,Clock In,Clock Out,Unpaid Break (min),Regular Hours,Overtime Hours,Manager Approval';
        const days =
            kind === 'weekly'
                ? ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
                : [
                      'Week 1 - Monday',
                      'Week 1 - Tuesday',
                      'Week 1 - Wednesday',
                      'Week 1 - Thursday',
                      'Week 1 - Friday',
                      'Week 1 - Saturday',
                      'Week 1 - Sunday',
                      'Week 2 - Monday',
                      'Week 2 - Tuesday',
                      'Week 2 - Wednesday',
                      'Week 2 - Thursday',
                      'Week 2 - Friday',
                      'Week 2 - Saturday',
                      'Week 2 - Sunday',
                  ];
        const body = days.map((d) => `,,${d},,,,,,,`);
        downloadCsvFile(
            `trackowl-blank-${kind}-timesheet-template.csv`,
            [header, ...body].join('\n')
        );
    };

    return (
        <div className="space-y-8">
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                        <label className="flex items-center gap-2 text-slate-600">
                            <span>Hourly rate ($)</span>
                            <input
                                type="number"
                                min={0}
                                step={1}
                                value={hourlyRate}
                                onChange={(e) => setHourlyRate(Number(e.target.value))}
                                className="w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                            />
                        </label>
                        <label className="flex items-center gap-2 text-slate-600">
                            <span>OT after (hrs)</span>
                            <input
                                type="number"
                                min={0}
                                max={80}
                                value={overtimeThreshold}
                                onChange={(e) => setOvertimeThreshold(Number(e.target.value))}
                                className="w-16 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm font-semibold text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                            />
                        </label>
                        <label className="flex items-center gap-2 text-slate-600">
                            <span>OT multiplier</span>
                            <select
                                value={overtimeMultiplier}
                                onChange={(e) => setOvertimeMultiplier(Number(e.target.value))}
                                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm font-semibold text-[#001338] focus:border-[#001338] focus:outline-none"
                            >
                                <option value={1.5}>1.5×</option>
                                <option value={2}>2.0×</option>
                                <option value={1.25}>1.25×</option>
                            </select>
                        </label>
                    </div>

                    <button
                        type="button"
                        onClick={() => setRows(DEFAULT_WEEK)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#001338] cursor-pointer"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset week
                    </button>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                        <thead>
                            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                                <th className="py-3 px-6">Day</th>
                                <th className="py-3 px-4">Clock In</th>
                                <th className="py-3 px-4">Clock Out</th>
                                <th className="py-3 px-4">Break (min)</th>
                                <th className="py-3 px-6 text-right">Net Hours</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map((row, idx) => (
                                <tr key={row.day} className="hover:bg-slate-50/70">
                                    <td className="py-3 px-6 font-medium text-[#001338]">
                                        {row.day}
                                    </td>
                                    <td className="py-2.5 px-4">
                                        <input
                                            type="time"
                                            value={row.start}
                                            onChange={(e) =>
                                                updateRow(idx, { start: e.target.value })
                                            }
                                            aria-label={`${row.day} clock in`}
                                            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                                        />
                                    </td>
                                    <td className="py-2.5 px-4">
                                        <input
                                            type="time"
                                            value={row.end}
                                            onChange={(e) =>
                                                updateRow(idx, { end: e.target.value })
                                            }
                                            aria-label={`${row.day} clock out`}
                                            className="rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                                        />
                                    </td>
                                    <td className="py-2.5 px-4">
                                        <input
                                            type="number"
                                            min={0}
                                            max={240}
                                            value={row.breakMins}
                                            onChange={(e) =>
                                                updateRow(idx, {
                                                    breakMins: Number(e.target.value),
                                                })
                                            }
                                            aria-label={`${row.day} unpaid break minutes`}
                                            className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                                        />
                                    </td>
                                    <td className="py-3 px-6 text-right font-semibold text-[#001338] tabular-nums">
                                        {summary.dailyHours[idx].toFixed(2)} h
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <div className="px-6 py-5 border-t border-slate-200 bg-[#F8FAFC] flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
                        <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                                Total Hours
                            </div>
                            <div className="text-xl font-bold text-[#001338] tabular-nums">
                                {summary.totalHours.toFixed(2)} h
                            </div>
                        </div>
                        <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                                Regular
                            </div>
                            <div className="text-xl font-bold text-[#001338] tabular-nums">
                                {summary.regularHours.toFixed(2)} h
                            </div>
                        </div>
                        <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#B8860B]">
                                Overtime ({overtimeMultiplier}×)
                            </div>
                            <div className="text-xl font-bold text-[#001338] tabular-nums">
                                {summary.overtimeHours.toFixed(2)} h
                            </div>
                        </div>
                        <div>
                            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-emerald-700">
                                Gross Pay
                            </div>
                            <div className="text-xl font-bold text-emerald-700 tabular-nums">
                                {formatCurrency(summary.grossPay)}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                        <button
                            type="button"
                            onClick={handleExportCurrentCsv}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#001338] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#18315e] transition-colors cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5" />
                            Export CSV
                        </button>
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#001338] hover:border-[#001338] transition-colors cursor-pointer"
                        >
                            <Printer className="w-3.5 h-3.5" />
                            Print
                        </button>
                    </div>
                </div>
            </div>

            {/* Free Downloadable Blank Templates */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="max-w-[56ch]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#B8860B] mb-1">
                        Free Spreadsheet Templates
                    </p>
                    <h3 className="text-lg font-semibold text-[#001338]">
                        Download blank weekly &amp; bi-weekly CSV templates
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                        Opens cleanly in Excel, Google Sheets, and Apple Numbers. When manual spreadsheets start costing hours every Friday,{' '}
                        <button
                            type="button"
                            onClick={() => navigate('/signup')}
                            className="font-semibold text-[#001338] underline underline-offset-2 hover:text-[#B8860B] cursor-pointer"
                        >
                            automate timesheets with TrackOwl
                        </button>
                        .
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                    <button
                        type="button"
                        onClick={() => handleDownloadBlankTemplate('weekly')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#001338] hover:border-[#001338] transition-colors cursor-pointer"
                    >
                        <FileSpreadsheet className="w-4 h-4 text-[#B8860B]" />
                        Weekly CSV
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDownloadBlankTemplate('biweekly')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#001338] hover:border-[#001338] transition-colors cursor-pointer"
                    >
                        <FileSpreadsheet className="w-4 h-4 text-[#B8860B]" />
                        Bi-Weekly CSV
                    </button>
                </div>
            </div>
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* 3. AGENCY BILLABLE UTILIZATION & FTE CALCULATOR                            */
/* -------------------------------------------------------------------------- */
function UtilizationCalculatorWidget({ onDemo }: { onDemo: () => void }) {
    const navigate = useNavigate();
    const [teamSize, setTeamSize] = useState(15);
    const [scheduledHoursPerWeek, setScheduledHoursPerWeek] = useState(40);
    const [billableHoursPerWeek, setBillableHoursPerWeek] = useState(28);
    const [targetUtilization, setTargetUtilization] = useState(78);
    const [billableRate, setBillableRate] = useState(95);

    const results = useMemo(() => {
        const totalScheduledWeekly = Math.max(1, teamSize * scheduledHoursPerWeek);
        const totalBillableWeekly = Math.max(0, teamSize * billableHoursPerWeek);
        const actualUtilization = Math.min(
            100,
            (totalBillableWeekly / totalScheduledWeekly) * 100
        );
        const fteCount = totalScheduledWeekly / 40;
        const targetBillableWeekly = (totalScheduledWeekly * targetUtilization) / 100;
        const weeklyHourGap = Math.max(0, targetBillableWeekly - totalBillableWeekly);
        const annualRevenueGap = weeklyHourGap * billableRate * 48;

        return {
            actualUtilization,
            fteCount,
            totalBillableWeekly,
            totalScheduledWeekly,
            weeklyHourGap,
            annualRevenueGap,
        };
    }, [teamSize, scheduledHoursPerWeek, billableHoursPerWeek, targetUtilization, billableRate]);

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-5">
                <h2 className="text-base font-semibold text-[#001338]">
                    Capacity &amp; billing inputs
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label
                            htmlFor="util-team"
                            className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                            Team members
                        </label>
                        <input
                            id="util-team"
                            type="number"
                            min={1}
                            max={500}
                            value={teamSize}
                            onChange={(e) => setTeamSize(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="util-sched"
                            className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                            Scheduled hrs / person / wk
                        </label>
                        <input
                            id="util-sched"
                            type="number"
                            min={1}
                            max={80}
                            value={scheduledHoursPerWeek}
                            onChange={(e) => setScheduledHoursPerWeek(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="util-bill"
                            className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                            Billable hrs / person / wk
                        </label>
                        <input
                            id="util-bill"
                            type="number"
                            min={0}
                            max={80}
                            value={billableHoursPerWeek}
                            onChange={(e) => setBillableHoursPerWeek(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                        />
                    </div>
                    <div>
                        <label
                            htmlFor="util-rate"
                            className="block text-xs font-medium text-slate-600 mb-1.5"
                        >
                            Blended billable rate ($/hr)
                        </label>
                        <input
                            id="util-rate"
                            type="number"
                            min={0}
                            max={1000}
                            value={billableRate}
                            onChange={(e) => setBillableRate(Number(e.target.value))}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-[#001338] tabular-nums focus:border-[#001338] focus:outline-none"
                        />
                    </div>
                </div>

                <div>
                    <div className="flex justify-between text-sm mb-1.5">
                        <label htmlFor="util-target" className="font-medium text-slate-700">
                            Target billable utilization
                        </label>
                        <span className="font-semibold text-[#001338] tabular-nums">
                            {targetUtilization}%
                        </span>
                    </div>
                    <input
                        id="util-target"
                        type="range"
                        min={40}
                        max={95}
                        value={targetUtilization}
                        onChange={(e) => setTargetUtilization(Number(e.target.value))}
                        className="w-full accent-[#001338]"
                    />
                </div>
            </div>

            <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-[#F8FAFC] p-6 sm:p-8 space-y-6">
                <div className="grid grid-cols-2 gap-6">
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B]">
                            Billable Utilization
                        </p>
                        <p
                            className={twMerge(
                                SERIF,
                                'mt-1 text-4xl font-medium text-[#001338] tabular-nums'
                            )}
                        >
                            {formatNumber(results.actualUtilization, 1)}%
                        </p>
                    </div>
                    <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                            FTE Equivalent (40h)
                        </p>
                        <p
                            className={twMerge(
                                SERIF,
                                'mt-1 text-4xl font-medium text-[#001338] tabular-nums'
                            )}
                        >
                            {formatNumber(results.fteCount, 1)}
                        </p>
                    </div>
                </div>

                <dl className="divide-y divide-slate-200 border-y border-slate-200 text-sm">
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-600">Weekly billable / scheduled hours</dt>
                        <dd className="font-semibold text-[#001338] tabular-nums">
                            {formatNumber(results.totalBillableWeekly, 0)} /{' '}
                            {formatNumber(results.totalScheduledWeekly, 0)} hrs
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="text-slate-600">
                            Gap to {targetUtilization}% target
                        </dt>
                        <dd className="font-semibold text-[#001338] tabular-nums">
                            {formatNumber(results.weeklyHourGap, 1)} hrs/week
                        </dd>
                    </div>
                    <div className="py-3 flex justify-between gap-4">
                        <dt className="font-semibold text-[#001338]">
                            Annual unrealized revenue (48 wks)
                        </dt>
                        <dd className="font-semibold text-amber-700 tabular-nums">
                            {formatCurrency(results.annualRevenueGap)}
                        </dd>
                    </div>
                </dl>

                <div className="flex flex-wrap items-center gap-3">
                    <button
                        type="button"
                        onClick={() => navigate('/signup')}
                        className="px-5 py-2.5 rounded-lg bg-[#001338] text-white text-sm font-semibold hover:bg-[#18315e] transition-colors cursor-pointer"
                    >
                        Track billable hours free
                    </button>
                    <button
                        type="button"
                        onClick={onDemo}
                        className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-[#001338] text-sm font-semibold hover:border-[#001338] transition-colors cursor-pointer"
                    >
                        Book a walkthrough
                    </button>
                </div>
            </div>
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* MAIN PAGE COMPONENT (/tools and /tools/:toolSlug)                          */
/* -------------------------------------------------------------------------- */
export function Tools() {
    const { toolSlug } = useParams<{ toolSlug?: string }>();
    const [isContactOpen, setIsContactOpen] = useState(false);
    const [contactType, setContactType] = useState<'sales' | 'demo' | 'general'>('demo');

    const activeTool = useMemo(
        () => TOOLS_CATALOG.find((t) => t.slug === toolSlug) ?? null,
        [toolSlug]
    );

    const jsonLd = useMemo(() => {
        if (activeTool) {
            const url = `${SITE_ORIGIN}/tools/${activeTool.slug}`;
            return {
                '@context': 'https://schema.org',
                '@graph': [
                    {
                        '@type': 'WebApplication',
                        name: activeTool.title,
                        url,
                        applicationCategory: 'BusinessApplication',
                        operatingSystem: 'Web',
                        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
                        description: activeTool.metaDescription,
                    },
                    {
                        '@type': 'BreadcrumbList',
                        itemListElement: [
                            { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
                            { '@type': 'ListItem', position: 2, name: 'Tools', item: `${SITE_ORIGIN}/tools` },
                            { '@type': 'ListItem', position: 3, name: activeTool.name, item: url },
                        ],
                    },
                ],
            };
        }

        return {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'Free Workforce Calculators & Timesheet Templates | TrackOwl',
            url: `${SITE_ORIGIN}/tools`,
            description:
                'Free interactive calculators for time-tracking ROI, weekly timesheets & overtime pay, and agency billable utilization.',
        };
    }, [activeTool]);

    useSeo(
        activeTool
            ? {
                  title: activeTool.metaTitle,
                  description: activeTool.metaDescription,
                  canonicalPath: `/tools/${activeTool.slug}`,
                  keywords: activeTool.keywords,
                  jsonLd,
              }
            : {
                  title: 'Free Workforce Calculators & Timesheet Templates | TrackOwl',
                  description:
                      'Free interactive ROI, weekly timesheet & overtime pay, and agency billable utilization calculators built for remote and hybrid teams.',
                  canonicalPath: '/tools',
                  keywords: [
                      'free timesheet calculator',
                      'time tracking roi calculator',
                      'overtime calculator',
                      'billable utilization calculator',
                      'free timesheet templates',
                  ],
                  jsonLd,
              }
    );

    const openDemo = () => {
        setContactType('demo');
        setIsContactOpen(true);
    };

    const openGeneralContact = () => {
        setContactType('general');
        setIsContactOpen(true);
    };

    const getToolIcon = (slug: ToolSlug) => {
        if (slug === 'roi-calculator') return <Calculator className="w-5 h-5" />;
        if (slug === 'timesheet-calculator') return <Clock className="w-5 h-5" />;
        return <Percent className="w-5 h-5" />;
    };

    return (
        <div className="light blog-editorial min-h-screen bg-white font-sans text-slate-900 flex flex-col justify-between">
            <BlogHeader />

            <main className="flex-1 pt-24 sm:pt-28 pb-20">
                <div className="mx-auto max-w-[1120px] px-6 lg:px-10">
                    {/* Breadcrumb */}
                    <nav aria-label="Breadcrumb" className="pt-6 mb-5">
                        <ol className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                            <li>
                                <Link to="/blog" className="hover:text-[#001338] transition-colors">
                                    Blog
                                </Link>
                            </li>
                            <li aria-hidden="true" className="text-slate-300">
                                /
                            </li>
                            {activeTool ? (
                                <>
                                    <li>
                                        <Link
                                            to="/tools"
                                            className="hover:text-[#001338] transition-colors"
                                        >
                                            Free Tools
                                        </Link>
                                    </li>
                                    <li aria-hidden="true" className="text-slate-300">
                                        /
                                    </li>
                                    <li className="text-[#B8860B] font-semibold uppercase tracking-[0.12em]">
                                        {activeTool.shortName}
                                    </li>
                                </>
                            ) : (
                                <li className="text-[#B8860B] font-semibold uppercase tracking-[0.12em]">
                                    Free Tools &amp; Templates
                                </li>
                            )}
                        </ol>
                    </nav>

                    {/* Header */}
                    <header className="pb-9 border-b border-slate-200 mb-10">
                        <h1
                            className={twMerge(
                                SERIF,
                                'max-w-[820px] text-3xl sm:text-4xl lg:text-[44px] font-medium tracking-[-0.02em] leading-[1.12] text-[#001338]'
                            )}
                        >
                            {activeTool
                                ? activeTool.title
                                : 'Free Workforce Calculators & Timesheet Templates'}
                        </h1>
                        <p className="mt-4 max-w-[68ch] text-base sm:text-[17.5px] leading-[1.65] text-slate-600">
                            {activeTool
                                ? activeTool.description
                                : 'Practical browser-based calculators and downloadable CSV timesheet templates for remote managers, payroll teams, and agency leaders—no signup required.'}
                        </p>

                        {/* Tool Switcher Pills */}
                        <div className="mt-6 flex flex-wrap items-center gap-2.5">
                            <Link
                                to="/tools"
                                className={twMerge(
                                    'px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors',
                                    !activeTool
                                        ? 'border-[#001338] bg-[#001338] text-white'
                                        : 'border-slate-200 bg-white text-slate-600 hover:border-[#001338] hover:text-[#001338]'
                                )}
                            >
                                All Tools
                            </Link>
                            {TOOLS_CATALOG.map((tool) => {
                                const isCurrent = activeTool?.slug === tool.slug;
                                return (
                                    <Link
                                        key={tool.slug}
                                        to={`/tools/${tool.slug}`}
                                        className={twMerge(
                                            'px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors',
                                            isCurrent
                                                ? 'border-[#001338] bg-[#001338] text-white'
                                                : 'border-slate-200 bg-white text-slate-600 hover:border-[#001338] hover:text-[#001338]'
                                        )}
                                    >
                                        {tool.shortName}
                                    </Link>
                                );
                            })}
                        </div>
                    </header>

                    {/* Body: Hub Grid OR Specific Calculator */}
                    {!activeTool ? (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                            {TOOLS_CATALOG.map((tool) => (
                                <Link
                                    key={tool.slug}
                                    to={`/tools/${tool.slug}`}
                                    className="group rounded-xl border border-slate-200 bg-white p-7 hover:border-[#001338] transition-colors flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="w-10 h-10 rounded-lg bg-[#F8FAFC] border border-slate-200 flex items-center justify-center text-[#001338] mb-5">
                                            {getToolIcon(tool.slug)}
                                        </div>
                                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B] mb-2">
                                            {tool.eyebrow}
                                        </p>
                                        <h2
                                            className={twMerge(
                                                SERIF,
                                                'text-2xl font-medium text-[#001338] group-hover:text-blue-900 leading-snug mb-3'
                                            )}
                                        >
                                            {tool.name}
                                        </h2>
                                        <p className="text-sm leading-relaxed text-slate-600">
                                            {tool.description}
                                        </p>
                                    </div>
                                    <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#001338] group-hover:text-[#B8860B]">
                                        Open tool <ArrowRight className="w-3.5 h-3.5" />
                                    </span>
                                </Link>
                            ))}
                        </div>
                    ) : (
                        <div className="space-y-12">
                            {activeTool.slug === 'roi-calculator' && (
                                <RoiCalculatorWidget onDemo={openDemo} />
                            )}
                            {activeTool.slug === 'timesheet-calculator' && (
                                <TimesheetCalculatorWidget />
                            )}
                            {activeTool.slug === 'utilization-calculator' && (
                                <UtilizationCalculatorWidget onDemo={openDemo} />
                            )}

                            {/* Related Guide Bridge */}
                            <div className="pt-8 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div>
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#B8860B]">
                                        Related Reading
                                    </p>
                                    <Link
                                        to={`/blog/${activeTool.relatedBlogSlug}`}
                                        className="mt-1 inline-flex items-center gap-1.5 text-base font-semibold text-[#001338] hover:text-[#B8860B] transition-colors"
                                    >
                                        {activeTool.relatedBlogTitle}
                                        <ArrowRight className="w-4 h-4" />
                                    </Link>
                                </div>
                                <Link
                                    to="/tools"
                                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-[#001338]"
                                >
                                    <ArrowLeft className="w-4 h-4" />
                                    All free calculators
                                </Link>
                            </div>
                        </div>
                    )}
                </div>
            </main>

            <Footer onContactClick={openGeneralContact} />
            <ContactModal
                isOpen={isContactOpen}
                onClose={() => setIsContactOpen(false)}
                initialRequestType={contactType}
            />
        </div>
    );
}
