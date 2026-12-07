import { useEffect, useMemo, useState } from 'react';
import { Typography } from '@guardian/stand/Typography';
import { AlertBanner } from '@guardian/stand/AlertBanner';
import BurndownChart from './BurndownChart.tsx';
import ProgressChart from './ProgressChart.tsx';
import RepoDetail from './RepoDetail.tsx';
import { StatCard } from './components/StatCard.tsx';
import { ProgressBar } from './components/ProgressBar.tsx';
import { CoverageBar } from './components/CoverageBar.tsx';
import { PlatformBadge } from './components/PlatformBadge.tsx';
import { AppTopBar } from './components/AppTopBar.tsx';

export const MIGRATED_CATEGORY = 'Migrated (TS/TSX)';
export const TO_MIGRATE_CATEGORIES = ['JavaScript', 'HTML templates', 'CSS'];
const SCENARIO_BENCHMARK = 'Grid';
// Measured browser function coverage for the benchmark's e2e suite, from the
// guardian/grid "Features UI" coverage-reports artifact (run 47854365796,
// commit 21652a369, 2026-12-07). `idle` is the lowest single-feature coverage
// (image-usages), standing in for just loading the app.
const BENCHMARK_COVERAGE = { scenarios: 442, functionsPct: 67.37, idleFunctionsPct: 19.72 };

type CsvRow = Record<string, string | undefined>;

type SamplePoint = {
  t: number;
  commit: string;
  pr: string;
  toMigrate: number;
  percentComplete: number;
  cucumber: number;
  implemented: number;
  categories: Record<string, number>;
};

type AppStats = {
  app: string;
  platform: string;
  categories: Record<string, number>;
  baseline: number;
  toMigrate: number;
  migrated: number;
  migratedFromBaseline: number;
  cucumber: number;
  implemented: number;
  total: number;
  percentComplete: number;
  series: SamplePoint[];
  potentialScenarios: number;
  scenariosPct: number;
  implementedPct: number;
};

type Totals = {
  baseline: number;
  toMigrate: number;
  migrated: number;
  migratedFromBaseline: number;
  cucumber: number;
  implemented: number;
  total: number;
  percentComplete: number;
  potentialScenarios: number;
  scenariosPct: number;
  implementedPct: number;
};

type CategoryTotal = { category: string; lines: number };

type Model = {
  appList: AppStats[];
  totals: Totals;
  categoryTotals: CategoryTotal[];
  totalSeries: Array<[number, number]>;
};

/** Minimal CSV parser for simple, unquoted comma-separated values. */
function parseCsv(text: string): CsvRow[] {
  const lines = text.trim().split(/\r?\n/);
  const headerLine = lines[0];
  if (!headerLine) return [];
  const headers = headerLine.split(',');
  return lines.slice(1).map((line) => {
    const cells = line.split(',');
    return headers.reduce<CsvRow>((row, header, i) => {
      row[header] = cells[i];
      return row;
    }, {});
  });
}

export function formatNumber(n: number): string {
  return n.toLocaleString('en-GB');
}

function clampPercent(n: number): number {
  return Math.max(0, Math.min(100, n));
}

type SeriesHolder = { baseline: number; series: SamplePoint[] };

/**
 * Combined progress line: at each timestamp across all apps, carry forward each
 * app's last known to-migrate count and compute (baseline - current) / baseline.
 */
function buildTotalSeries(appList: SeriesHolder[]): Array<[number, number]> {
  const withData = appList.filter((a) => a.baseline > 0 && a.series.length);
  const sumBaseline = withData.reduce((s, a) => s + a.baseline, 0);
  if (!sumBaseline) return [];
  const times = [...new Set(withData.flatMap((a) => a.series.map((p) => p.t)))].sort(
    (x, y) => x - y
  );
  return times.map((t) => {
    let sumCurrent = 0;
    for (const a of withData) {
      let current = a.baseline; // before an app's first sample it sits at baseline (0%)
      for (const p of a.series) {
        if (p.t <= t) current = p.toMigrate;
        else break;
      }
      sumCurrent += current;
    }
    return [t, clampPercent(((sumBaseline - sumCurrent) / sumBaseline) * 100)];
  });
}

/** Tracks the current URL hash so we can route between the overview and detail views. */
function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

export default function App() {
  const [rows, setRows] = useState<CsvRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hash = useHashRoute();

  useEffect(() => {
    fetch('/report.csv')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load report.csv (${res.status})`);
        return res.text();
      })
      .then((text) => setRows(parseCsv(text)))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const model = useMemo<Model | null>(() => {
    if (!rows) return null;

    // The CSV may hold a full per-PR history (many commits per app). Group rows
    // into one sample per (app, commit); tables use the latest sample, the chart
    // uses the whole time series.
    type Sample = {
      t: number | null;
      commit: string;
      pr: string;
      baseline: number;
      toMigrate: number;
      migrated: number;
      cucumber: number;
      implemented: number;
      categories: Record<string, number>;
    };
    type AppEntry = { app: string; platform: string; samples: Map<string, Sample> };

    const apps = new Map<string, AppEntry>();
    for (const row of rows) {
      const appName = row.app ?? '';
      const lines = Number(row.lines) || 0;
      let appEntry = apps.get(appName);
      if (!appEntry) {
        appEntry = { app: appName, platform: row.platform ?? '', samples: new Map() };
        apps.set(appName, appEntry);
      }
      const key = row.commit || row.timestamp || '';
      let s = appEntry.samples.get(key);
      if (!s) {
        s = {
          t: row.timestamp ? Date.parse(row.timestamp) : null,
          commit: row.commit || '',
          pr: row.pr || '',
          baseline: Number(row.baseline) || 0,
          toMigrate: 0,
          migrated: 0,
          cucumber: 0,
          implemented: 0,
          categories: {},
        };
        appEntry.samples.set(key, s);
      }
      if (row.category) s.categories[row.category] = lines;
      if (row.status === 'migrated') s.migrated += lines;
      else if (row.status === 'added') s.cucumber += lines;
      else if (row.status === 'implemented') s.implemented += lines;
      else s.toMigrate += lines;
    }

    // JS + HTML lines at each app's baseline commit (its earliest sample).
    const baselineCode = new Map<string, number>();

    // Progress is measured by how much of the baseline Angular/Knockout code has
    // been removed (baseline - current), not from React added.
    const appList: AppStats[] = [...apps.values()].map((a) => {
      const samples = [...a.samples.values()].sort((x, y) => (x.t || 0) - (y.t || 0));
      const first = samples[0]?.categories ?? {};
      baselineCode.set(a.app, (first['JavaScript'] || 0) + (first['HTML templates'] || 0));
      const latest = samples[samples.length - 1];
      const baseline = latest?.baseline ?? 0;
      const toMigrate = latest?.toMigrate ?? 0;
      const migrated = latest?.migrated ?? 0;
      const cucumber = latest?.cucumber ?? 0;
      const implemented = latest?.implemented ?? 0;
      const categories = latest?.categories ?? {};
      const series: SamplePoint[] = samples
        .filter((s): s is Sample & { t: number } => s.t != null && s.baseline > 0)
        .map((s) => ({
          t: s.t,
          commit: s.commit,
          pr: s.pr,
          toMigrate: s.toMigrate,
          percentComplete: clampPercent(((s.baseline - s.toMigrate) / s.baseline) * 100),
          cucumber: s.cucumber,
          implemented: s.implemented,
          categories: s.categories,
        }));
      const total = toMigrate + migrated;
      const percentComplete = baseline
        ? clampPercent(((baseline - toMigrate) / baseline) * 100)
        : 0;
      // Lines of the baseline that have been migrated away (not React added).
      const migratedFromBaseline = Math.max(0, baseline - toMigrate);
      return {
        app: a.app,
        platform: a.platform,
        categories,
        baseline,
        toMigrate,
        migrated,
        migratedFromBaseline,
        cucumber,
        implemented,
        total,
        percentComplete,
        series,
        potentialScenarios: 0,
        scenariosPct: 0,
        implementedPct: 0,
      };
    });

    const totals: Totals = {
      baseline: appList.reduce((s, a) => s + a.baseline, 0),
      toMigrate: appList.reduce((s, a) => s + a.toMigrate, 0),
      migrated: appList.reduce((s, a) => s + a.migrated, 0),
      cucumber: appList.reduce((s, a) => s + a.cucumber, 0),
      implemented: appList.reduce((s, a) => s + a.implemented, 0),
      total: 0,
      percentComplete: 0,
      migratedFromBaseline: 0,
      potentialScenarios: 0,
      scenariosPct: 0,
      implementedPct: 0,
    };
    totals.total = totals.toMigrate + totals.migrated;
    totals.percentComplete = totals.baseline
      ? clampPercent(((totals.baseline - totals.toMigrate) / totals.baseline) * 100)
      : 0;
    totals.migratedFromBaseline = Math.max(0, totals.baseline - totals.toMigrate);

    // Estimate each app's potential scenario count by applying Grid's
    // scenarios-per-line ratio to that app's own baseline LOC (Grid has the
    // largest code and test sample). Grid's scenarios only cover part of the
    // code that needs interaction, so scale its count up to full coverage:
    //   covered share = (measured - idle) / (100 - idle)
    //   potential     = scenarios measured / covered share
    // Only JS + HTML lines are used: behaviour lives there, and CSS share varies
    // widely (45% of Restorer's baseline vs 23% of Grid's), which would skew it.
    const { scenarios, functionsPct, idleFunctionsPct } = BENCHMARK_COVERAGE;
    const coveredShare = (functionsPct - idleFunctionsPct) / (100 - idleFunctionsPct);
    const benchCode = baselineCode.get(SCENARIO_BENCHMARK) ?? 0;
    const ratio = benchCode && coveredShare > 0 ? scenarios / coveredShare / benchCode : 0;
    for (const a of appList) {
      a.potentialScenarios = Math.round(ratio * (baselineCode.get(a.app) ?? 0));
      a.scenariosPct = a.potentialScenarios ? clampPercent((a.cucumber / a.potentialScenarios) * 100) : 0;
      a.implementedPct = a.potentialScenarios ? clampPercent((a.implemented / a.potentialScenarios) * 100) : 0;
    }
    totals.potentialScenarios = appList.reduce((s, a) => s + a.potentialScenarios, 0);
    totals.scenariosPct = totals.potentialScenarios
      ? clampPercent((totals.cucumber / totals.potentialScenarios) * 100)
      : 0;
    totals.implementedPct = totals.potentialScenarios
      ? clampPercent((totals.implemented / totals.potentialScenarios) * 100)
      : 0;

    const categoryTotals: CategoryTotal[] = TO_MIGRATE_CATEGORIES.map((category) => ({
      category,
      lines: appList.reduce((s, a) => s + (a.categories[category] || 0), 0),
    }));

    const totalSeries = buildTotalSeries(appList);

    return { appList, totals, categoryTotals, totalSeries };
  }, [rows]);

  if (error) {
    return (
      <>
        <AppTopBar />
        <main className="container">
          <AlertBanner level="error">
            <Typography element="p" variant="bodyMd">
              {error}
            </Typography>
            <Typography element="p" variant="bodyMd">
              Generate the data first from the project root: <code>python3 count_frontend_loc.py</code>
            </Typography>
          </AlertBanner>
        </main>
      </>
    );
  }

  if (!model) {
    return (
      <>
        <AppTopBar />
        <main className="container">
          <Typography element="p" variant="bodyMd">
            Loading…
          </Typography>
        </main>
      </>
    );
  }

  const { appList, totals, totalSeries } = model;
  const topBarRepos = appList.map((a) => ({ name: a.app, percent: a.percentComplete }));

  const repoMatch = /^#\/repo\/(.+)$/.exec(hash);
  if (repoMatch?.[1]) {
    const name = decodeURIComponent(repoMatch[1]);
    return (
      <>
        <AppTopBar repos={topBarRepos} />
        <RepoDetail name={name} repo={appList.find((a) => a.app === name)} />
      </>
    );
  }

  return (
    <>
      <AppTopBar repos={topBarRepos} />
      <main className="container">
        <ProgressChart appList={appList} totalSeries={totalSeries} />

      <section className="cards">
        <StatCard label="Lines to migrate" value={formatNumber(totals.toMigrate)} accent="warn" />
        <StatCard label="Baseline" value={formatNumber(totals.baseline)} />
        <StatCard label="Complete" value={`${totals.percentComplete.toFixed(1)}%`} accent="good" />
      </section>

      <section>
        <Typography element="h2" variant="headingMd">
          Migration summary by application
        </Typography>
        <table>
          <thead>
            <tr>
              <th>App</th>
              <th>Platform</th>
              <th className="num">Baseline</th>
              <th className="num">To migrate</th>
              <th className="num">Migrated</th>
              <th>Progress</th>
            </tr>
          </thead>
          <tbody>
            {appList.map((a) => (
              <tr key={a.app}>
                <td>
                  <a href={`#/repo/${encodeURIComponent(a.app)}`}>{a.app}</a>
                </td>
                <td>
                  <PlatformBadge platform={a.platform} />
                </td>
                <td className="num">{formatNumber(a.baseline)}</td>
                <td className="num">{formatNumber(a.toMigrate)}</td>
                <td className="num">{formatNumber(a.migratedFromBaseline)}</td>
                <td>
                  <ProgressBar percent={a.percentComplete} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td></td>
              <td className="num">{formatNumber(totals.baseline)}</td>
              <td className="num">{formatNumber(totals.toMigrate)}</td>
              <td className="num">{formatNumber(totals.migratedFromBaseline)}</td>
              <td>
                <ProgressBar percent={totals.percentComplete} />
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section>
        <Typography element="h2" variant="headingMd">
          Testing summary by application
        </Typography>
        <table>
          <thead>
            <tr>
              <th>App</th>
              <th>Platform</th>
              <th className="num">Scenarios</th>
              <th className="num">Implemented</th>
              <th className="num">Potential</th>
              <th>Coverage</th>
            </tr>
          </thead>
          <tbody>
            {appList.map((a) => (
              <tr key={a.app}>
                <td>{a.app}</td>
                <td>
                  <PlatformBadge platform={a.platform} />
                </td>
                <td className="num">{formatNumber(a.cucumber)}</td>
                <td className="num">{formatNumber(a.implemented)}</td>
                <td className="num">{formatNumber(a.potentialScenarios)}</td>
                <td>
                  <CoverageBar
                    scenariosPercent={a.scenariosPct}
                    implementedPercent={a.implementedPct}
                  />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td></td>
              <td className="num">{formatNumber(totals.cucumber)}</td>
              <td className="num">{formatNumber(totals.implemented)}</td>
              <td className="num">{formatNumber(totals.potentialScenarios)}</td>
              <td>
                <CoverageBar
                  scenariosPercent={totals.scenariosPct}
                  implementedPercent={totals.implementedPct}
                />
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <BurndownChart totalToMigrate={totals.toMigrate} />
      </main>
    </>
  );
}

export type { AppStats };
