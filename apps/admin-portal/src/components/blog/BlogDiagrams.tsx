export type BlogDiagramId =
    | 'offline-sync'
    | 'screenshot-window'
    | 'owl-lens-pipeline'
    | 'timezone-rollup'
    | 'activity-blocks'
    | 'margin-flow';

interface BlogDiagramProps {
    id: BlogDiagramId;
    title: string;
    caption: string;
}

export function BlogDiagram({ id, title, caption }: BlogDiagramProps) {
    return (
        <figure className="my-10">
            <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-5 sm:p-7">
                <div className="mb-4 flex items-center justify-between border-b border-slate-200/80 pb-3">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Architecture Diagram
                    </span>
                    <span className="text-xs font-medium text-[#001338]">{title}</span>
                </div>

                {id === 'offline-sync' && <OfflineSyncSvg />}
                {id === 'screenshot-window' && <ScreenshotWindowSvg />}
                {id === 'owl-lens-pipeline' && <OwlLensPipelineSvg />}
                {id === 'timezone-rollup' && <TimezoneRollupSvg />}
                {id === 'activity-blocks' && <ActivityBlocksSvg />}
                {id === 'margin-flow' && <MarginFlowSvg />}
            </div>
            <figcaption className="mt-3 text-[13.5px] leading-relaxed text-slate-500">
                {caption}
            </figcaption>
        </figure>
    );
}

function OfflineSyncSvg() {
    return (
        <svg viewBox="0 0 760 190" className="w-full h-auto" role="img" aria-label="Offline time tracking and automatic cloud sync flow">
            <defs>
                <marker id="arrow-navy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#001338" />
                </marker>
            </defs>
            {/* Step 1 */}
            <rect x="12" y="34" width="160" height="110" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
            <text x="28" y="60" fill="#64748B" fontSize="10" fontWeight="600" letterSpacing="1.2">01 · DESKTOP APP</text>
            <text x="28" y="84" fill="#001338" fontSize="14" fontWeight="700">Active Session</text>
            <text x="28" y="106" fill="#475569" fontSize="11.5">Project selected</text>
            <text x="28" y="124" fill="#475569" fontSize="11.5">Timer running</text>

            <line x1="172" y1="89" x2="212" y2="89" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-navy)" />

            {/* Step 2 */}
            <rect x="218" y="34" width="172" height="110" rx="6" fill="#FFFFFF" stroke="#B8860B" strokeWidth="1.5" />
            <text x="234" y="60" fill="#B8860B" fontSize="10" fontWeight="700" letterSpacing="1.2">02 · NETWORK DROP</text>
            <text x="234" y="84" fill="#001338" fontSize="14" fontWeight="700">Local SQLite Queue</text>
            <text x="234" y="106" fill="#475569" fontSize="11.5">Segments &amp; blocks</text>
            <text x="234" y="124" fill="#475569" fontSize="11.5">buffered on device</text>

            <line x1="390" y1="89" x2="430" y2="89" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-navy)" />

            {/* Step 3 */}
            <rect x="436" y="34" width="148" height="110" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
            <text x="452" y="60" fill="#64748B" fontSize="10" fontWeight="600" letterSpacing="1.2">03 · RECONNECT</text>
            <text x="452" y="84" fill="#001338" fontSize="14" fontWeight="700">Auto-Sync</text>
            <text x="452" y="106" fill="#475569" fontSize="11.5">Background flush</text>
            <text x="452" y="124" fill="#475569" fontSize="11.5">over HTTPS/TLS</text>

            <line x1="584" y1="89" x2="616" y2="89" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-navy)" />

            {/* Step 4 */}
            <rect x="622" y="34" width="126" height="110" rx="6" fill="#001338" />
            <text x="636" y="60" fill="#FACC15" fontSize="10" fontWeight="700" letterSpacing="1.2">04 · CLOUD</text>
            <text x="636" y="84" fill="#FFFFFF" fontSize="14" fontWeight="700">Timesheet</text>
            <text x="636" y="106" fill="#CBD5E1" fontSize="11.5">Server UTC</text>
            <text x="636" y="124" fill="#CBD5E1" fontSize="11.5">reconciled</text>

            <text x="12" y="172" fill="#64748B" fontSize="11">
                Zero manual recovery required — offline durations reconcile cleanly into the organization&apos;s business timezone.
            </text>
        </svg>
    );
}

function ScreenshotWindowSvg() {
    return (
        <svg viewBox="0 0 760 185" className="w-full h-auto" role="img" aria-label="10-minute consent-based screenshot rolling window">
            {/* Off-the-clock left */}
            <rect x="12" y="42" width="110" height="72" rx="4" fill="#F1F5F9" stroke="#CBD5E1" strokeDasharray="4 4" />
            <text x="26" y="74" fill="#64748B" fontSize="11.5" fontWeight="600">Timer Off</text>
            <text x="26" y="92" fill="#94A3B8" fontSize="10.5">No capture</text>

            {/* Active 10-min window */}
            <rect x="136" y="34" width="488" height="88" rx="6" fill="#FFFFFF" stroke="#001338" strokeWidth="1.5" />
            <text x="154" y="56" fill="#001338" fontSize="11" fontWeight="700" letterSpacing="1">
                ACTIVE 10-MINUTE ROLLING WINDOW (USER-INITIATED)
            </text>

            {/* Timeline bar */}
            <line x1="154" y1="86" x2="606" y2="86" stroke="#CBD5E1" strokeWidth="2" />
            <text x="154" y="108" fill="#64748B" fontSize="10.5">00:00</text>
            <text x="366" y="108" fill="#64748B" fontSize="10.5">05:00</text>
            <text x="576" y="108" fill="#64748B" fontSize="10.5">10:00</text>

            {/* 3 Capture markers */}
            <circle cx="242" cy="86" r="6" fill="#001338" />
            <text x="220" y="73" fill="#001338" fontSize="10.5" fontWeight="600">Sample 1</text>

            <circle cx="404" cy="86" r="6" fill="#001338" />
            <text x="382" y="73" fill="#001338" fontSize="10.5" fontWeight="600">Sample 2</text>

            <circle cx="536" cy="86" r="6" fill="#B8860B" />
            <text x="514" y="73" fill="#B8860B" fontSize="10.5" fontWeight="600">Sample 3</text>

            {/* Off-the-clock right */}
            <rect x="638" y="42" width="110" height="72" rx="4" fill="#F1F5F9" stroke="#CBD5E1" strokeDasharray="4 4" />
            <text x="652" y="74" fill="#64748B" fontSize="11.5" fontWeight="600">Timer Off</text>
            <text x="652" y="92" fill="#94A3B8" fontSize="10.5">No capture</text>

            <text x="12" y="160" fill="#475569" fontSize="11.5">
                Up to 3 periodic samples per 10-minute active window · Stored via TLS &amp; short-lived signed URLs · Visible to employee &amp; admin
            </text>
        </svg>
    );
}

function OwlLensPipelineSvg() {
    return (
        <svg viewBox="0 0 760 220" className="w-full h-auto" role="img" aria-label="Owl Lens exception-based workforce intelligence pipeline">
            <defs>
                <marker id="arrow-ol" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#001338" />
                </marker>
            </defs>

            {/* Inputs */}
            <rect x="12" y="20" width="184" height="48" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="49" fill="#001338" fontSize="12.5" fontWeight="600">Session Start &amp; Duration</text>

            <rect x="12" y="84" width="184" height="48" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="113" fill="#001338" fontSize="12.5" fontWeight="600">10-Min Activity Blocks</text>

            <rect x="12" y="148" width="184" height="48" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="177" fill="#001338" fontSize="12.5" fontWeight="600">App &amp; Domain Telemetry</text>

            {/* Lines to engine */}
            <line x1="196" y1="44" x2="256" y2="72" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-ol)" />
            <line x1="196" y1="108" x2="256" y2="108" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-ol)" />
            <line x1="196" y1="172" x2="256" y2="144" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-ol)" />

            {/* Dual Lens */}
            <rect x="264" y="24" width="224" height="76" rx="6" fill="#FFFFFF" stroke="#001338" strokeWidth="1.4" />
            <text x="280" y="48" fill="#64748B" fontSize="10" fontWeight="700" letterSpacing="1">LENS 1 · CONTEXTUAL</text>
            <text x="280" y="70" fill="#001338" fontSize="13.5" fontWeight="700">Personal Rolling Baseline</text>
            <text x="280" y="88" fill="#475569" fontSize="11">Usual hours, apps &amp; rhythm</text>

            <rect x="264" y="118" width="224" height="76" rx="6" fill="#FFFFFF" stroke="#B8860B" strokeWidth="1.4" />
            <text x="280" y="142" fill="#B8860B" fontSize="10" fontWeight="700" letterSpacing="1">LENS 2 · OBJECTIVE</text>
            <text x="280" y="164" fill="#001338" fontSize="13.5" fontWeight="700">Fixed Company Rules</text>
            <text x="280" y="182" fill="#475569" fontSize="11">Input limits, idle &amp; site share</text>

            {/* Lines to output */}
            <line x1="488" y1="62" x2="544" y2="96" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-ol)" />
            <line x1="488" y1="156" x2="544" y2="122" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-ol)" />

            {/* Output Queue */}
            <rect x="552" y="34" width="196" height="148" rx="6" fill="#001338" />
            <text x="568" y="60" fill="#FACC15" fontSize="10" fontWeight="700" letterSpacing="1.2">OWL LENS QUEUE</text>
            <text x="568" y="84" fill="#FFFFFF" fontSize="14" fontWeight="700">Needs Attention</text>
            <text x="568" y="108" fill="#CBD5E1" fontSize="11.5">• Plain-language reason</text>
            <text x="568" y="128" fill="#CBD5E1" fontSize="11.5">• Flagged window proof</text>
            <text x="568" y="148" fill="#CBD5E1" fontSize="11.5">• Screenshot thumbnails</text>
            <text x="568" y="168" fill="#CBD5E1" fontSize="11.5">• One-click Acknowledge</text>
        </svg>
    );
}

function TimezoneRollupSvg() {
    return (
        <svg viewBox="0 0 760 195" className="w-full h-auto" role="img" aria-label="Multi-timezone UTC reconciliation into a single organization business date">
            <defs>
                <marker id="arrow-tz" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#001338" />
                </marker>
            </defs>

            <rect x="12" y="18" width="196" height="42" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="43" fill="#001338" fontSize="12" fontWeight="600">New York · 09:00–17:00 EST</text>

            <rect x="12" y="76" width="196" height="42" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="101" fill="#001338" fontSize="12" fontWeight="600">London · 14:00–22:00 GMT</text>

            <rect x="12" y="134" width="196" height="42" rx="5" fill="#FFFFFF" stroke="#CBD5E1" />
            <text x="26" y="159" fill="#001338" fontSize="12" fontWeight="600">Manila · 22:00–06:00 PHT</text>

            <line x1="208" y1="39" x2="278" y2="85" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-tz)" />
            <line x1="208" y1="97" x2="278" y2="97" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-tz)" />
            <line x1="208" y1="155" x2="278" y2="109" stroke="#94A3B8" strokeWidth="1.3" markerEnd="url(#arrow-tz)" />

            <rect x="286" y="54" width="184" height="86" rx="6" fill="#FFFFFF" stroke="#001338" strokeWidth="1.4" />
            <text x="302" y="78" fill="#64748B" fontSize="10" fontWeight="700" letterSpacing="1">SERVER CLOCK</text>
            <text x="302" y="100" fill="#001338" fontSize="14" fontWeight="700">Verified UTC Store</text>
            <text x="302" y="120" fill="#475569" fontSize="11">Immune to laptop clock drift</text>

            <line x1="470" y1="97" x2="526" y2="97" stroke="#001338" strokeWidth="1.5" markerEnd="url(#arrow-tz)" />

            <rect x="534" y="42" width="214" height="110" rx="6" fill="#001338" />
            <text x="550" y="68" fill="#FACC15" fontSize="10" fontWeight="700" letterSpacing="1.1">ORG BUSINESS DATE</text>
            <text x="550" y="92" fill="#FFFFFF" fontSize="14" fontWeight="700">Unified Timesheets</text>
            <text x="550" y="114" fill="#CBD5E1" fontSize="11.5">Consistent daily totals &amp;</text>
            <text x="550" y="132" fill="#CBD5E1" fontSize="11.5">payroll cutoffs for every role</text>
        </svg>
    );
}

function ActivityBlocksSvg() {
    const blocks = [
        { label: '10:00', pct: 84, tone: '#001338' },
        { label: '10:10', pct: 76, tone: '#001338' },
        { label: '10:20', pct: 68, tone: '#001338' },
        { label: '10:30', pct: 12, tone: '#B8860B', note: 'Idle rule' },
        { label: '10:40', pct: 79, tone: '#001338' },
        { label: '10:50', pct: 88, tone: '#001338' },
    ];

    return (
        <svg viewBox="0 0 760 195" className="w-full h-auto" role="img" aria-label="One hour divided into six 10-minute activity blocks">
            <text x="12" y="24" fill="#475569" fontSize="11.5" fontWeight="600">
                1-Hour Session Breakdown · Six 10-Minute Activity Blocks (Input presence only — zero keystroke text logged)
            </text>
            {blocks.map((b, i) => {
                const x = 12 + i * 124;
                const barHeight = Math.round((b.pct / 100) * 84);
                const y = 136 - barHeight;
                return (
                    <g key={b.label}>
                        <rect x={x} y="42" width="112" height="94" rx="4" fill="#FFFFFF" stroke="#CBD5E1" />
                        <rect x={x + 10} y={y} width="92" height={barHeight} rx="3" fill={b.tone} opacity={b.note ? 0.85 : 0.9} />
                        <text x={x + 10} y="156" fill="#001338" fontSize="11.5" fontWeight="700">{b.label}</text>
                        <text x={x + 76} y="156" fill="#475569" fontSize="11">{b.pct}%</text>
                        {b.note && (
                            <text x={x + 10} y="62" fill="#B8860B" fontSize="10.5" fontWeight="700">{b.note}</text>
                        )}
                    </g>
                );
            })}
            <text x="12" y="182" fill="#64748B" fontSize="11">
                Configurable idle threshold triggers Prompt, Always discard, or Always keep when inactivity exceeds policy.
            </text>
        </svg>
    );
}

function MarginFlowSvg() {
    return (
        <svg viewBox="0 0 760 205" className="w-full h-auto" role="img" aria-label="Tracked project hours feeding member pay rates and client billing rates">
            <defs>
                <marker id="arrow-mf" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#001338" />
                </marker>
            </defs>

            <rect x="12" y="54" width="196" height="92" rx="6" fill="#FFFFFF" stroke="#001338" strokeWidth="1.5" />
            <text x="28" y="80" fill="#64748B" fontSize="10" fontWeight="700" letterSpacing="1">VERIFIED HOURS</text>
            <text x="28" y="102" fill="#001338" fontSize="14" fontWeight="700">Client · Project · Todo</text>
            <text x="28" y="124" fill="#475569" fontSize="11.5">Desktop + approved time</text>

            <line x1="208" y1="84" x2="278" y2="56" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-mf)" />
            <line x1="208" y1="116" x2="278" y2="144" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-mf)" />

            <rect x="286" y="18" width="210" height="72" rx="6" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.3" />
            <text x="302" y="42" fill="#64748B" fontSize="10" fontWeight="700" letterSpacing="1">DELIVERY COST</text>
            <text x="302" y="64" fill="#001338" fontSize="13.5" fontWeight="700">Member Pay Rate</text>
            <text x="302" y="80" fill="#475569" fontSize="11">Powers Amounts Owed &amp; Payments</text>

            <rect x="286" y="110" width="210" height="72" rx="6" fill="#FFFFFF" stroke="#B8860B" strokeWidth="1.4" />
            <text x="302" y="134" fill="#B8860B" fontSize="10" fontWeight="700" letterSpacing="1">CLIENT REVENUE</text>
            <text x="302" y="156" fill="#001338" fontSize="13.5" fontWeight="700">Project Billing Rate</text>
            <text x="302" y="172" fill="#475569" fontSize="11">Tracks budget burn &amp; billables</text>

            <line x1="496" y1="54" x2="554" y2="88" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-mf)" />
            <line x1="496" y1="146" x2="554" y2="112" stroke="#001338" strokeWidth="1.4" markerEnd="url(#arrow-mf)" />

            <rect x="562" y="46" width="186" height="108" rx="6" fill="#001338" />
            <text x="578" y="72" fill="#FACC15" fontSize="10" fontWeight="700" letterSpacing="1.1">FINANCIAL CLARITY</text>
            <text x="578" y="96" fill="#FFFFFF" fontSize="14" fontWeight="700">Margin &amp; Exports</text>
            <text x="578" y="118" fill="#CBD5E1" fontSize="11.5">CSV / PDF reports ready</text>
            <text x="578" y="136" fill="#CBD5E1" fontSize="11.5">for payroll &amp; invoicing</text>
        </svg>
    );
}
