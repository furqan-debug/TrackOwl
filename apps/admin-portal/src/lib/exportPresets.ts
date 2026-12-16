export type PayrollPresetId = 'quickbooks' | 'xero' | 'gusto' | 'adp' | 'deel';

export interface PayrollExportRow {
    memberName: string;
    memberEmail: string;
    projectName: string;
    workDate: string; // YYYY-MM-DD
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

/** Aggregate daily rows into per-member totals for payroll systems that expect period rows. */
function aggregateByMember(rows: PayrollExportRow[]) {
    const map = new Map<
        string,
        {
            memberName: string;
            memberEmail: string;
            totalHours: number;
            regularHours: number;
            overtimeHours: number;
            projects: Set<string>;
        }
    >();

    for (const row of rows) {
        const key = row.memberEmail || row.memberName;
        const existing = map.get(key) ?? {
            memberName: row.memberName,
            memberEmail: row.memberEmail,
            totalHours: 0,
            regularHours: 0,
            overtimeHours: 0,
            projects: new Set<string>(),
        };
        existing.totalHours += row.hours;
        if (row.projectName) existing.projects.add(row.projectName);
        map.set(key, existing);
    }

    return Array.from(map.values()).map((entry) => {
        const regularHours = Math.min(entry.totalHours, 40);
        const overtimeHours = Math.max(0, entry.totalHours - 40);
        return { ...entry, regularHours, overtimeHours };
    });
}

export function exportPayrollCsv(
    preset: PayrollPresetId,
    rows: PayrollExportRow[],
    startDate: string,
    endDate: string
): number {
    let lines: string[] = [];
    const suffix = `${startDate}_to_${endDate}`;

    if (preset === 'quickbooks') {
        lines.push('Employee,Email,Date,Customer/Project,Hours,Billable');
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
        triggerFileDownload(`trackowl-quickbooks-${suffix}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
        return rows.length;
    }

    if (preset === 'xero') {
        lines.push('EmployeeName,Email,StartDate,EndDate,EarningsRate,NumberOfUnits');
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
        triggerFileDownload(`trackowl-xero-payroll-${suffix}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
        return agg.length;
    }

    if (preset === 'gusto') {
        lines.push('first_name,last_name,email,regular_hours,overtime_hours,pay_period_start,pay_period_end');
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
        triggerFileDownload(`trackowl-gusto-payroll-${suffix}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
        return agg.length;
    }

    if (preset === 'adp') {
        lines.push('Employee Name,Email,Period Start,Period End,Reg Hours,O/T Hours,Total Hours');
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
        triggerFileDownload(`trackowl-adp-workforce-${suffix}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
        return agg.length;
    }

    // Deel contractor / EOR hours import format
    lines = ['Worker Name,Worker Email,Work Date,Project,Hours Worked,Description'];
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
    triggerFileDownload(`trackowl-deel-${suffix}.csv`, lines.join('\n'), 'text/csv;charset=utf-8;');
    return rows.length;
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

export function exportSessionsIcs(
    events: CalendarSessionEvent[],
    orgName: string,
    startDate: string,
    endDate: string
): number {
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
    triggerFileDownload(
        `trackowl-calendar-${startDate}_to_${endDate}.ics`,
        lines.join('\r\n'),
        'text/calendar;charset=utf-8;'
    );
    return events.length;
}
