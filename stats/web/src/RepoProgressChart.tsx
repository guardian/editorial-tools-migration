import { useMemo, useState } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { Button } from '@guardian/stand/Button';
import { DatePicker } from '@guardian/stand/DatePicker';
import { Typography } from '@guardian/stand/Typography';
import { CalendarDate, getLocalTimeZone, today, type DateValue } from '@internationalized/date';
import type { AppStats } from './App.tsx';
import { areaFill } from './areaFill.ts';

type PresetKey = '1m' | '3m' | '6m' | 'all' | 'custom';

const RANGE_PRESETS: Array<{ key: PresetKey; label: string; months: number | null }> = [
    { key: '1m', label: '1M', months: 1 },
    { key: '3m', label: '3M', months: 3 },
    { key: '6m', label: '6M', months: 6 },
    { key: 'all', label: 'All', months: null },
];

const DEFAULT_PRESET: PresetKey = '1m';

function clampPercent(n: number): number {
    return Math.max(0, Math.min(100, n));
}

function subMonths(ms: number, months: number): number {
    const d = new Date(ms);
    d.setMonth(d.getMonth() - months);
    return d.getTime();
}

function msToDate(ms: number): CalendarDate {
    const d = new Date(ms);
    return new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function dateToMs(value: DateValue): number {
    return value.toDate(getLocalTimeZone()).getTime();
}

type RepoProgressChartProps = {
    repo: AppStats;
    highlight?: { t: number; commit: string; pr: string } | null;
};

/**
 * Per-repo version of the overview chart: migration percent-complete plus the
 * testing coverage lines (scenarios written and implemented, as a share of the
 * repo's estimated potential scenarios) measured at every pull request.
 */
export default function RepoProgressChart({ repo, highlight }: RepoProgressChartProps) {
    const { dataMin, dataMax } = useMemo(() => {
        const ts = (repo.series || []).map((p) => p.t);
        if (!ts.length) return { dataMin: null, dataMax: null };
        return { dataMin: Math.min(...ts), dataMax: Math.max(...ts) };
    }, [repo]);

    const rangeMax = Math.max(dataMax ?? 0, dateToMs(today(getLocalTimeZone()).add({ weeks: 1 })));

    const [preset, setPreset] = useState<PresetKey>(DEFAULT_PRESET);
    const [customFrom, setCustomFrom] = useState<number | null>(null);
    const [customTo, setCustomTo] = useState<number | null>(null);

    const { viewMin, viewMax } = useMemo<{ viewMin: number | undefined; viewMax: number | undefined }>(() => {
        if (dataMax == null || dataMin == null) return { viewMin: undefined, viewMax: undefined };
        if (preset === 'custom') {
            return { viewMin: customFrom ?? dataMin, viewMax: customTo ?? rangeMax };
        }
        const p = RANGE_PRESETS.find((r) => r.key === preset);
        if (!p || p.months == null) return { viewMin: dataMin, viewMax: rangeMax };
        return { viewMin: Math.max(dataMin, subMonths(dataMax, p.months)), viewMax: rangeMax };
    }, [preset, customFrom, customTo, dataMin, dataMax, rangeMax]);

    const options = useMemo<Highcharts.Options>(() => {
        const potential = repo.potentialScenarios;
        // The repo's state at the highlighted commit (latest sample at or before it).
        const highlightPoint =
            highlight != null
                ? [...repo.series].reverse().find((p) => p.t <= highlight.t) ?? null
                : null;
        const highlightPercent =
            highlightPoint && potential
                ? clampPercent((highlightPoint.cucumber / potential) * 100)
                : 0;
        const series: Highcharts.SeriesOptionsType[] = [
            {
                type: 'area' as const,
                name: 'Migration complete',
                data: repo.series.map((p) => [p.t, Number(p.percentComplete.toFixed(2))]),
                color: '#0f172a',
                fillColor: areaFill('#0f172a'),
                lineWidth: 3,
                zIndex: 5,
            },
            {
                type: 'area' as const,
                name: 'Scenarios added',
                data: repo.series.map((p) => [
                    p.t,
                    Number((potential ? clampPercent((p.cucumber / potential) * 100) : 0).toFixed(2)),
                ]),
                color: '#38bdf8',
                fillColor: areaFill('#38bdf8'),
                lineWidth: 1.5,
            },
            {
                type: 'area' as const,
                name: 'Scenarios implemented',
                data: repo.series.map((p) => [
                    p.t,
                    Number((potential ? clampPercent((p.implemented / potential) * 100) : 0).toFixed(2)),
                ]),
                color: '#34d399',
                fillColor: areaFill('#34d399'),
                lineWidth: 1.5,
            },
        ];

        return {
            chart: {
                type: 'area',
                backgroundColor: 'transparent',
                height: 440,
                style: { fontFamily: 'inherit' },
            },
            title: { text: '' },
            credits: { enabled: false },
            legend: {
                itemStyle: { color: '#334155' },
                itemHoverStyle: { color: '#0f172a' },
            },
            xAxis: {
                type: 'datetime',
                min: viewMin ?? null,
                max: viewMax ?? null,
                lineColor: '#334155',
                tickColor: '#334155',
                labels: { style: { color: '#94a3b8' } },
                plotLines: highlightPoint
                    ? (() => {
                          const axisMin = viewMin ?? dataMin ?? highlightPoint.t;
                          const axisMax = viewMax ?? dataMax ?? highlightPoint.t;
                          const span = axisMax - axisMin;
                          // Flip the label to the left of the line near the right edge.
                          const alignRight = span > 0 && (highlightPoint.t - axisMin) / span > 0.7;
                          const meta = [
                              highlight?.commit ? highlight.commit.slice(0, 7) : null,
                              highlight?.pr ? `#${highlight.pr}` : null,
                          ]
                              .filter(Boolean)
                              .join(' · ');
                          const date = new Date(highlight?.t ?? highlightPoint.t).toLocaleDateString(
                              'en-GB',
                              { day: 'numeric', month: 'short', year: 'numeric' },
                          );
                          const labelText = [
                              `<b>${highlightPoint.cucumber} scenarios added</b>`,
                              // Before migration starts, report test-scenario progress instead.
                              highlightPoint.percentComplete > 0
                                  ? `${highlightPoint.percentComplete.toFixed(1)}% complete`
                                  : `${highlightPercent.toFixed(1)}% scenarios complete`,
                              meta,
                              date,
                          ]
                              .filter(Boolean)
                              .join('<br/>');
                          return [
                              {
                                  value: highlightPoint.t,
                                  color: 'rgba(15, 23, 42, 0.3)',
                                  width: 2,
                                  dashStyle: 'Dash' as const,
                                  zIndex: 4,
                                  label: {
                                      text: labelText,
                                      rotation: 0,
                                      align: alignRight ? ('right' as const) : ('left' as const),
                                      x: alignRight ? -6 : 6,
                                      y: 14,
                                      style: {
                                          color: 'rgba(15, 23, 42, 0.75)',
                                          fontSize: '0.7rem',
                                          fontWeight: '400',
                                          textAlign: alignRight ? 'right' : 'left',
                                      },
                                  },
                              },
                          ];
                      })()
                    : [],
            },
            yAxis: [
                {
                    min: 0,
                    max: 100,
                    plotLines: highlightPoint
                        ? [
                              {
                                  value: highlightPercent,
                                  color: 'rgba(56, 189, 248, 0.45)',
                                  width: 2,
                                  dashStyle: 'Dash' as const,
                                  zIndex: 4,
                              },
                          ]
                        : [],
                    title: { text: 'Percent', style: { color: '#94a3b8' } },
                    gridLineColor: '#243044',
                    labels: {
                        style: { color: '#94a3b8' },
                        formatter() {
                            return `${this.value}%`;
                        },
                    },
                },
                {
                    // Mirrors the percent axis, labelled as scenario counts out of the potential.
                    linkedTo: 0,
                    opposite: true,
                    visible: potential > 0,
                    gridLineWidth: 0,
                    title: { text: 'Scenarios added', style: { color: '#38bdf8' } },
                    labels: {
                        style: { color: '#38bdf8' },
                        formatter() {
                            return `${Math.round((Number(this.value) / 100) * potential)}`;
                        },
                    },
                },
            ],
            tooltip: {
                backgroundColor: '#1e293b',
                borderColor: '#334155',
                style: { color: '#e2e8f0' },
                xDateFormat: '%e %b %Y',
                pointFormatter() {
                    return `<b>${this.series.name}</b>: ${(this.y ?? 0).toFixed(1)}%<br/>`;
                },
            },
            plotOptions: {
                area: { marker: { enabled: false, radius: 2 } },
            },
            series,
        };
    }, [repo, viewMin, viewMax, highlight, dataMin, dataMax]);

    return (
        <section>
            <Typography element="h2" variant="headingMd">
                Progress over time
            </Typography>
            <Typography element="p" variant="bodyMd" className="subtitle">
                Percent of this app’s baseline Angular / Knockout code removed, alongside test
                scenarios added and implemented as a share of its estimated potential.
            </Typography>

            {dataMax != null && dataMin != null && (
                <div className="chart-controls">
                    <div className="range-presets">
                        {RANGE_PRESETS.map((r) => (
                            <Button
                                key={r.key}
                                size="xs"
                                variant={preset === r.key ? 'primary' : 'tertiary'}
                                onPress={() => setPreset(r.key)}
                            >
                                {r.label}
                            </Button>
                        ))}
                    </div>
                    <div className="range-custom">
                        <DatePicker
                            label="From"
                            value={viewMin != null ? msToDate(viewMin) : null}
                            minValue={msToDate(dataMin)}
                            maxValue={viewMax != null ? msToDate(viewMax) : null}
                            onChange={(value) => {
                                if (!value) return;
                                setCustomFrom(dateToMs(value));
                                setCustomTo((prev) => prev ?? viewMax ?? rangeMax);
                                setPreset('custom');
                            }}
                        />
                        <DatePicker
                            label="To"
                            value={viewMax != null ? msToDate(viewMax) : null}
                            minValue={viewMin != null ? msToDate(viewMin) : null}
                            maxValue={msToDate(rangeMax)}
                            onChange={(value) => {
                                if (!value) return;
                                setCustomTo(dateToMs(value));
                                setCustomFrom((prev) => prev ?? viewMin ?? dataMin);
                                setPreset('custom');
                            }}
                        />
                    </div>
                </div>
            )}

            {repo.series.length ? (
                <HighchartsReact highcharts={Highcharts} options={options} />
            ) : (
                <Typography element="p" variant="bodyMd">
                    No time-series data available for this app yet.
                </Typography>
            )}
        </section>
    );
}
