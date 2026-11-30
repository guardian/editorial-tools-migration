# Feature library

A Play application serving Grid's feature catalogue, specifications and recorded
scenarios. The React viewer is imported from Grid's `e2e-tests/feature-library`;
its layout, navigation, filters and video controls are preserved.

## Run

Use Node.js 22.18+ and npm, plus the Java/sbt toolchain required by this Play app.
From this directory:

```sh
npm ci
npm run build
sbt run
```

Open http://localhost:9000/library/. The root URL redirects there; the existing
`/management/healthcheck` endpoint remains available.

By default, the build reads `temp/grid/e2e-tests/features` and
`temp/grid/e2e-tests/playwright-report`. To use another checkout or report:

```sh
npm run build -- --e2e /path/to/e2e-tests --report /path/to/playwright-report
```

The report directory must contain the Playwright HTML report (`index.html`) and
its video attachments, usually in `data/`. Raw `test-results` directories containing
only videos and `.last-run.json` are not a report: they lack the scenario titles,
feature paths and attempt metadata needed to reliably match recordings. Preserve
the HTML report and its attachments alongside the test results. Never match videos
by the truncated test-results directory names.

A missing report is allowed: definitions are still shown, with scenarios marked
not run or planned. An invalid existing report fails the build. The application
does not execute the Grid tests or need Docker or a running Grid stack.

For a frontend-only preview, run `npm start` (the same `--e2e` and `--report`
options are supported). It prints a localhost URL, starting at port 4173 and
trying higher ports if occupied. There is no watch mode; rebuild and refresh after
changing inputs or source files.

## Build And Deploy

`web/` contains the viewer, Gherkin/report importer, exporter and preview server.
The local logo and fonts in `web/assets/` come from the reference export. Builds
do not read the temporary viewer source, `dist`, or Grid's `kahuna` assets.

`npm run build` writes a self-contained snapshot to `public/library/`, including
the manifest and copies of its recordings. Play serves only that exported tree,
not the input directories. Run the npm build **before** `sbt stage` or Debian
packaging so the snapshot is included in the application. Generated files and
dependencies are ignored by Git. Rebuild after updating definitions or reports;
avoid concurrent builds into the same directory.

Recordings can contain sensitive data. This viewer adds no authentication; deploy
behind appropriate access controls. Keep feature definitions and reports from the
same source revision, and publish the bundle, manifest and media together.

## Checks

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
sbt test
```

The importer tests cover Gherkin parsing, result matching, missing media and
path containment. The browser test uses isolated fixtures to check navigation,
filters, playback, error states and responsive layouts. Play tests cover routing
and the health check.