# Feature library

A Play application serving feature catalogues, specifications and recorded
scenarios. The React viewer is imported from Grid's `e2e-tests/feature-library`.
The viewer and its data are produced independently:

- This project's `npm run build` bundles only the UI, styles, logo and fonts.
- The application's CI runs the action in `action.yml` after its Playwright tests
	to generate `library.json` and `media/` and upload them as a GitHub artifact.
- A consumer downloads that artifact beside the UI assets before serving or
	packaging the site. No source checkout or Playwright report is needed at runtime.

## Use In Application CI

In the application's existing test job (for example, Grid's), give the Playwright
test step `id: e2e`, then add this step after it:

```yaml
- name: Export feature library data
	id: feature-library
	if: ${{ !cancelled() && (steps.e2e.outcome == 'success' || steps.e2e.outcome == 'failure') }}
	uses: guardian/editorial-tools-migration/feature-library@<commit-sha>
	with:
		features-directory: e2e-tests/features
		report-directory: e2e-tests/playwright-report
		artifact-name: feature-library-grid
		retention-days: '7'
```

Replace `<commit-sha>` with the full SHA of a published commit containing this
action. The action is implemented here; the Grid workflow must still add this step.
The application must already be checked out and its tests must have finished.
The condition exports failed test results too, without hiding the test failure,
and skips export when tests were skipped or the workflow was cancelled.

The job only needs `permissions: contents: read`; no deployment credentials are
required. This composite action uses bash and Node.js 24, installs its own locked
npm dependencies, and does not run tests or install browsers. Use a GitHub-hosted
Linux runner or an up-to-date compatible self-hosted runner. If this repository
is private, allow the consuming repository to use it in GitHub's Actions access
settings.

| Input | Default | Meaning |
| --- | --- | --- |
| `features-directory` | `e2e-tests/features` | Root containing `.feature` files, including nested folders. |
| `report-directory` | `e2e-tests/playwright-report` | Playwright HTML report and its attachments. |
| `artifact-name` | `feature-library-data` | Name of the uploaded snapshot. |
| `retention-days` | `7` | Retention within the repository's allowed limits. |

Input paths are relative to the caller's workspace root, regardless of the job's
default working directory; absolute paths also work. The action writes to a fresh
temporary directory, not into the application's checkout. It uploads only:

```text
library.json
media/
	<hashed-name>.webm
	<hashed-name>.mp4
```

The manifest includes definitions, steps, examples, statuses, attempts and relative
recording URLs. Available recordings are copied; missing or unsafe attachments
produce warnings and are marked unavailable. An empty media directory may be
omitted by artifact upload when there are no recordings.

Outputs are `directory` (local path for subsequent steps in the same job),
`artifact-id`, and `artifact-url`. The URL is an authenticated artifact download,
not a public URL that the viewer can fetch. Use unique artifact names for matrix
jobs. For one combined catalogue from sharded tests, merge the reports into one
HTML report first and run this action once after merging.

### Report Requirements

Configure Playwright's HTML reporter and retain videos for the scenarios you want
to display. The report directory must contain `index.html` and its referenced
attachments, usually in `data/`. Raw `test-results` directories containing only
videos and `.last-run.json` do not contain enough metadata for reliable matching.

Missing or malformed HTML reports fail the export rather than publishing an empty
run. Valid reports with failed tests are supported. Keep feature definitions and
reports from the same source revision. Playwright's embedded HTML format is an
internal API, so check compatibility when upgrading Playwright.

## Run

Use Node.js 22.18+ and npm, plus the Java/sbt toolchain required by this Play app.
From this directory:

```sh
npm ci
npm run build
gh run download RUN_ID --repo guardian/grid --name feature-library-grid --dir public/library
sbt run
```

Replace `RUN_ID` with a run that produced the artifact. Downloading from a private
repository requires an authenticated GitHub CLI with access to that run.

Open http://localhost:9000/library/. The root URL redirects there; the existing
`/management/healthcheck` endpoint remains available.

For local exporter development, generate data explicitly instead of downloading
an artifact:

```sh
npm run export -- \
	--features temp/grid/e2e-tests/features \
	--report temp/grid/e2e-tests/playwright-report \
	--output public/library
```

The export command requires all three paths. It produces no UI assets and does
not execute Grid tests or need Docker or a running Grid stack. It removes stale
exporter-named recordings when reusing an output directory.

For a frontend-only preview, run `npm start` after supplying a snapshot. It builds
only the UI and prints a localhost URL, starting at port 4173 and trying higher
ports if occupied. There is no watch mode. Refresh after replacing the snapshot;
rebuild after changing UI source. Without a snapshot the viewer shows its data
loading error. The old `build`/`start` options `--e2e` and `--report` have been
replaced by the separate export command.

## Build And Deploy

`web/` contains the viewer, Gherkin/report importer, data exporter and preview server.
The local logo and fonts in `web/assets/` come from the reference export. Builds
do not read the temporary viewer source, `dist`, or Grid's `kahuna` assets.

`npm run build` writes `index.html`, `app.js`, `styles.css`, `grid-logo.svg` and
`fonts/` to `public/library/`. It does not read any e2e inputs, create `library.json`
or `media/`, or modify existing snapshot files. `--output` optionally changes the
UI destination.

Run the UI build and download the chosen data artifact **before** `sbt stage` or
Debian packaging to include both in the application. Play serves only the combined
export, not the source directories. Generated files and dependencies are ignored
by Git. Publish UI, manifest and media together; do not mix snapshots or run
concurrent exporters into one directory.

This repository's CI builds and tests the viewer/exporter before packaging Play.
It does not yet select or download an application's data artifact. The action
only produces and uploads data; automatic cross-repository retrieval, deployment
and runtime updates are separate integration work.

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

The tests cover Gherkin parsing, result matching, missing media, path containment,
CLI data export and the independence of the UI build from snapshots. The browser
test uses isolated fixtures to check navigation,
filters, playback, error states and responsive layouts. Play tests cover routing
and the health check.