# Feature library

A Play application serving feature catalogues, specifications and recorded
scenarios. The React viewer is imported from Grid's `e2e-tests/feature-library`.
The viewer and its data are produced independently:

- This project's `npm run build` bundles only the UI, styles, logo and fonts.
- The application's CI runs the action in `action.yml` after its Playwright tests
	to generate `library.json` and `media/` and upload them as a Riff-Raff build.
- Deploying that build in Riff-Raff writes them to
	`catalogue/grid/` in the stage's bucket (`feature-library-code` or
	`feature-library-prod`), looked up from the SSM parameter
	`/<STAGE>/workflow/feature-library/featureCatalogueBucketName`.
	No source checkout or Playwright report is needed at runtime.

## Use In Application CI

In the application's existing test job (for example, Grid's), give the Playwright
test step `id: e2e`, then add this step after it:

```yaml
permissions:
  contents: read
  id-token: write       # Riff-Raff upload via OIDC
  pull-requests: write  # Riff-Raff PR comment

steps:
  # ...checkout and Playwright tests (id: e2e)...
  - name: Publish feature library catalogue
    if: ${{ !cancelled() && (steps.e2e.outcome == 'success' || steps.e2e.outcome == 'failure') }}
    uses: guardian/editorial-tools-migration/feature-library@<commit-sha>
    with:
      features-directory: e2e-tests/features
      report-directory: e2e-tests/playwright-report
      project-name: media-service::grid-feature-library
      role-arn: ${{ secrets.GU_RIFF_RAFF_ROLE_ARN }}
```

Replace `<commit-sha>` with the full SHA of a published commit containing this
action, and `project-name` with the Riff-Raff project chosen for the producer. The
action is implemented here; the Grid workflow must still add this step. The
condition publishes failed test results too, without hiding the test failure, and
skips publishing when tests were skipped or the workflow was cancelled.

Prerequisites in the producer repository:

- Register the repository and project in
	[guardian/riffraff-platform](https://github.com/guardian/riffraff-platform);
	merging that creates the `GU_RIFF_RAFF_ROLE_ARN` secret.
- The repository needs a deployable topic such as `production`.
- Deploy the build to CODE and then PROD in Riff-Raff manually, or configure
	continuous deployment for the project, for example from `main`.

| Input | Default | Meaning |
| --- | --- | --- |
| `features-directory` | `e2e-tests/features` | Root containing `.feature` files, including nested folders. |
| `report-directory` | `e2e-tests/playwright-report` | Playwright HTML report and its attachments. |
| `project-name` | required | Riff-Raff project, e.g. `<stack>::<app>`. |
| `role-arn` | required | Riff-Raff upload role, normally `secrets.GU_RIFF_RAFF_ROLE_ARN`. |
| `github-token` | `github.token` | Used for the Riff-Raff PR comment. |
| `dry-run` | `false` | Print the Riff-Raff package instead of uploading it. |

Input paths are relative to the caller's workspace root, regardless of the job's
default working directory; absolute paths also work. The action exports to a
fresh runner temporary directory, not into the application's checkout. Deploying
the build writes only these keys, with stack/stage/package prefixes disabled:

```text
catalogue/grid/library.json
catalogue/grid/media/<hashed-name>.webm
catalogue/grid/media/<hashed-name>.mp4
```

Objects are private, served with `Cache-Control: no-cache`, and typed as JSON,
WebM or MP4. The manifest includes definitions, steps, examples, statuses,
attempts and relative recording URLs. Available recordings are copied; missing or
unsafe attachments produce warnings and are marked unavailable.

Riff-Raff's S3 deployment adds and overwrites objects but does not delete them,
so recordings from older builds remain in `media/` until removed separately; the
current `library.json` references only the current recordings. The `directory`
output is the local export path for later steps in the same job. For one combined
catalogue from sharded tests, merge the reports into one HTML report first and run
this action once after merging.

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
aws s3 sync s3://feature-library-code/catalogue/grid/ public/library/ --profile workflow
sbt run
```

The sync needs read access to the bucket, for example Janus credentials for the
`workflow` account.

Open https://feature-library.local.dev-gutools.co.uk/library/. The root URL
redirects there; the existing `/management/healthcheck` endpoint remains available
without authentication.

All other endpoints require a Guardian Google login via
[pan-domain authentication](https://github.com/guardian/pan-domain-authentication),
using a multifactor account. 

For local exporter development, generate data explicitly instead of downloading
a deployed catalogue:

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

Run the UI build and download the chosen catalogue **before** `sbt stage` or
Debian packaging to include both in the application. Play serves only the combined
export, not the source directories. Generated files and dependencies are ignored
by Git. Publish UI, manifest and media together; do not mix snapshots or run
concurrent exporters into one directory.

This repository's CI builds and tests the viewer/exporter before packaging Play.
The Play app still serves the snapshot bundled in `public/library/`; it does not
yet read `catalogue/` from S3 at runtime, and its instances have no read access
to those keys. Serving deployed catalogues directly is separate work.

Recordings can contain sensitive data and are only served to authenticated users.
Keep feature definitions and reports from the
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