export type PayrollPresetId = 'quickbooks' | 'xero' | 'gusto' | 'adp' | 'deel';

export interface PayrollExportRow {
    memberName: string;
    memberEmail: string;
    projectName: string;
    workDate: string; // YYYY-MM-DD in workspace timezone
    hours: number;
    regularHours: number;
    overtimeHours: number;
}

export interface CalendarSessionEvent {
    id: string;
    memberName: string;
    projectName: string;
    startedAt: string;
    endedAt: string;
}

function csvEscape(val: string | number): string {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/** ISO week key (YYYY-Www) so 40h overtime is computed per calendar week, not per entire multi-week range. */
export function getIsoWeekKey(workDate: string): string {
    const [y, m, d] = workDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
    const dayNum = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** Aggregate daily rows into per-member totals with accurate per-week 40h overtime math. */
export function aggregateByMember(rows: PayrollExportRow[], weeklyRegularCap = 40) {
    const map = new Map<
        string,
        {
            memberName: string;
            memberEmail: string;
            hoursByWeek: Map<string, number>;
            projects: Set<string>;
        }
    >();

    for (const row of rows) {
        const key = row.memberEmail || row.memberName;
        const existing = map.get(key) ?? {
            memberName: row.memberName,
            memberEmail: row.memberEmail,
            hoursByWeek: new Map<string, number>(),
            projects: new Set<string>(),
        };
        const wk = getIsoWeekKey(row.workDate);
        existing.hoursByWeek.set(wk, (existing.hoursByWeek.get(wk) || 0) + row.hours);
        if (row.projectName) existing.projects.add(row.projectName);
        map.set(key, existing);
    }

    return Array.from(map.values()).map((entry) => {
        let regularHours = 0;
        let overtimeHours = 0;
        let totalHours = 0;
        for (const weekHours of entry.hoursByWeek.values()) {
            totalHours += weekHours;
            regularHours += Math.min(weekHours, weeklyRegularCap);
            overtimeHours += Math.max(0, weekHours - weeklyRegularCap);
        }
        return {
            memberName: entry.memberName,
            memberEmail: entry.memberEmail,
            totalHours,
            regularHours,
            overtimeHours,
            projects: entry.projects,
        };
    });
}

export function buildPayrollCsv(
    preset: PayrollPresetId,
    rows: PayrollExportRow[],
    startDate: string,
    endDate: string
): { filename: string; content: string; rowCount: number } {
    const suffix = `${startDate}_to_${endDate}`;

    if (preset === 'quickbooks') {
        const lines = ['Employee,Email,Date,Customer/Project,Hours,Billable'];
        for (const r of rows) {
            lines.push(
                [
                    csvEscape(r.memberName),
                    csvEscape(r.memberEmail),
                    csvEscape(r.workDate),
                    csvEscape(r.projectName || 'General'),
                    r.hours.toFixed(2),
                    'Yes',
                ].join(',')
            );
        }
        return {
            filename: `trackowl-quickbooks-${suffix}.csv`,
            content: lines.join('\n'),
            rowCount: rows.length,
        };
    }

    if (preset === 'xero') {
        const lines = ['EmployeeName,Email,StartDate,EndDate,EarningsRate,NumberOfUnits'];
        const agg = aggregateByMember(rows);
        for (const m of agg) {
            lines.push(
                [
                    csvEscape(m.memberName),
                    csvEscape(m.memberEmail),
                    csvEscape(startDate),
                    csvEscape(endDate),
                    'Ordinary Hours',
                    m.regularHours.toFixed(2),
                ].join(',')
            );
            if (m.overtimeHours > 0) {
                lines.push(
                    [
                        csvEscape(m.memberName),
                        csvEscape(m.memberEmail),
                        csvEscape(startDate),
                        csvEscape(endDate),
                        'Overtime Hours',
                        m.overtimeHours.toFixed(2),
                    ].join(',')
                );
            }
        }
        return {
            filename: `trackowl-xero-payroll-${suffix}.csv`,
            content: lines.join('\n'),
            rowCount: agg.length,
        };
    }

    if (preset === 'gusto') {
        const lines = [
            'first_name,last_name,email,regular_hours,overtime_hours,pay_period_start,pay_period_end',
        ];
        const agg = aggregateByMember(rows);
        for (const m of agg) {
            const parts = m.memberName.trim().split(/\s+/);
            const first = parts[0] || '';
            const last = parts.slice(1).join(' ');
            lines.push(
                [
                    csvEscape(first),
                    csvEscape(last),
                    csvEscape(m.memberEmail),
                    m.regularHours.toFixed(2),
                    m.overtimeHours.toFixed(2),
                    csvEscape(startDate),
                    csvEscape(endDate),
                ].join(',')
            );
        }
        return {
            filename: `trackowl-gusto-payroll-${suffix}.csv`,
            content: lines.join('\n'),
            rowCount: agg.length,
        };
    }

    if (preset === 'adp') {
        const lines = [
            'Employee Name,Email,Period Start,Period End,Reg Hours,O/T Hours,Total Hours',
        ];
        const agg = aggregateByMember(rows);
        for (const m of agg) {
            lines.push(
                [
                    csvEscape(m.memberName),
                    csvEscape(m.memberEmail),
                    csvEscape(startDate),
                    csvEscape(endDate),
                    m.regularHours.toFixed(2),
                    m.overtimeHours.toFixed(2),
                    m.totalHours.toFixed(2),
                ].join(',')
            );
        }
        return {
            filename: `trackowl-adp-workforce-${suffix}.csv`,
            content: lines.join('\n'),
            rowCount: agg.length,
        };
    }

    // Deel contractor / EOR hours import format
    const lines = ['Worker Name,Worker Email,Work Date,Project,Hours Worked,Description'];
    for (const r of rows) {
        lines.push(
            [
                csvEscape(r.memberName),
                csvEscape(r.memberEmail),
                csvEscape(r.workDate),
                csvEscape(r.projectName || 'General'),
                r.hours.toFixed(2),
                csvEscape(`Tracked via TrackOwl (${r.projectName || 'General'})`),
            ].join(',')
        );
    }
    return {
        filename: `trackowl-deel-${suffix}.csv`,
        content: lines.join('\n'),
        rowCount: rows.length,
    };
}

export function exportPayrollCsv(
    preset: PayrollPresetId,
    rows: PayrollExportRow[],
    startDate: string,
    endDate: string
): number {
    const built = buildPayrollCsv(preset, rows, startDate, endDate);
    triggerFileDownload(built.filename, built.content, 'text/csv;charset=utf-8;');
    return built.rowCount;
}

function formatIcsUtc(iso: string): string {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
        d.getUTCHours()
    )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcsText(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function buildSessionsIcs(
    events: CalendarSessionEvent[],
    orgName: string,
    startDate: string,
    endDate: string
): { filename: string; content: string; eventCount: number } {
    const nowStamp = formatIcsUtc(new Date().toISOString());
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//TrackOwl//Workforce Schedule Export//EN',
        'CALSCALE:GREGORIAN',
        `X-WR-CALNAME:${escapeIcsText(`${orgName} — TrackOwl Sessions`)}`,
    ];

    for (const ev of events) {
        lines.push(
            'BEGIN:VEVENT',
            `UID:trackowl-session-${ev.id}@trackowl.ai`,
            `DTSTAMP:${nowStamp}`,
            `DTSTART:${formatIcsUtc(ev.startedAt)}`,
            `DTEND:${formatIcsUtc(ev.endedAt)}`,
            `SUMMARY:${escapeIcsText(`${ev.memberName} — ${ev.projectName || 'Tracked Session'}`)}`,
            `DESCRIPTION:${escapeIcsText(`Tracked in TrackOwl (${orgName})`)}`,
            'END:VEVENT'
        );
    }

    lines.push('END:VCALENDAR');
    return {
        filename: `trackowl-calendar-${startDate}_to_${endDate}.ics`,
        content: lines.join('\r\n'),
        eventCount: events.length,
    };
}

export function exportSessionsIcs(
    events: CalendarSessionEvent[],
    orgName: string,
    startDate: string,
    endDate: string
): number {
    const built = buildSessionsIcs(events, orgName, startDate, endDate);
    triggerFileDownload(built.filename, built.content, 'text/calendar;charset=utf-8;');
    return built.eventCount;
}
