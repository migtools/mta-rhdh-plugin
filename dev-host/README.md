# Development host

Everything in this folder exists only to run the plugins in `plugins/` inside a
realistic local Backstage. **This repository has no production or deployable
Backstage install.** There is no production config, container image, or external
database; do not add them here. The product is the plugin packages.

```text
dev-host/
  app/                 Frontend host (workspace "app"): navigation, home, dev-user sign-in, Sample data page
  backend/             Backend host (workspace "backend"): plugin/module registrations
  app-config.yaml      The single host config (in-memory SQLite, dev-user auth, catalog locations)
  app-config.local.yaml  Optional, gitignored personal overrides; added by `yarn start` when present
  data/
    catalog/           Static catalog files: Backstage samples, MTA personas, templates
    samples/           Sample manifest (applications.yaml) and catalog intent (catalog.yaml)
    assignments.json   Hub application name -> assigned developer user ref (`live` only)
  start/               `yarn start` scenario selector, catalog generation, and `yarn samples`
  .generated/          Gitignored: scenario catalog output and last selected scenario
```

## Starting

```sh
cp .env.example .env    # once; set MTA_HUB_BASE_URL to the Konveyor UI origin (no /hub)
yarn start              # pick a scenario; Enter keeps the last one
yarn start --scenario offline
```

`yarn start` loads the repository-root `.env` when present, prepares the selected
scenario, writes `.generated/catalog.yaml`, and runs `backstage-cli repo start`
with `app-config.yaml` (plus `app-config.local.yaml` if it exists). The catalog
database is in memory, so every start reloads exactly the selected scenario.

| Scenario  | Hub access | Catalog MTA Components                                                                 |
| --------- | ---------- | -------------------------------------------------------------------------------------- |
| `samples` | Read-only  | The development samples in their recorded Hub/catalog stages (run `yarn samples push`) |
| `live`    | Read-only  | One connected `mta-application-<id>` per Hub application                               |
| `offline` | None       | The catalog-defined samples (`startup-link`, `catalog-*` paths) without Hub IDs only   |

No scenario writes to Hub. Without a TTY (CI, Playwright), the `--scenario`
flag or the last saved choice is used; the default is `samples`.

`yarn start:frontend` starts only the app and skips scenario preparation.
`yarn start:backend` and `yarn start:tmux` prompt like `yarn start`.

No browser tab opens on start. To open one again, set `BROWSER` in your shell or
`.env`: an empty value uses the system default browser, or give a browser name.

## Sample data

`data/samples/applications.yaml` lists the sample applications, which of them
to preload into Hub, and the Hub state each must reach. `data/samples/catalog.yaml`
gives each one a catalog `path`:

| `path`             | Initial stage                                         | Completing action               |
| ------------------ | ----------------------------------------------------- | ------------------------------- |
| `startup-import`   | Component built from the Hub record, connected        | —                               |
| `startup-link`     | Component defined in catalog.yaml, connected          | —                               |
| `hub-import`       | In Hub only                                           | `import`                        |
| `catalog-link`     | Catalog-defined, unconnected; same app exists in Hub  | `link` to a same-repository app |
| `catalog-register` | Catalog-defined, unconnected; not in Hub (no preload) | `register` adds it to Hub       |

```sh
yarn samples push                      # WRITES to Hub: profiles, archetype, preloaded apps; waits for expected states
yarn start --scenario samples
yarn samples status                    # Hub state, connection, and available actions per sample
yarn samples import petclinic-legacy
yarn samples link daytrader7 [--hub-id N]
yarn samples register seam-booking     # WRITES to Hub; discovery starts automatically
yarn samples reset --yes               # restore initial stages; deletes apps added by register
yarn samples reset --hub --yes         # also deletes the apps push created
```

`push` reuses same-name applications with the same repository and refuses
same-name applications with a different one. Point `MTA_HUB_BASE_URL` only at a
development Hub before running `push`, `register`, or `reset`. Actions are recorded
per Hub origin in `.generated/samples-state.json`; while the `samples` scenario is
active they also rewrite `.generated/catalog.yaml`, which the catalog reprocesses
every 5 s. Add `--json` for machine-readable output.

The development-only **Sample data** page (`/sample-data`, in the sidebar) runs
the same commands through the `dev-samples` backend plugin (`backend/src/samples/`).
Its frontend lives in `app/src/modules/samples/`. Its actions are enabled only in
the `samples` scenario.

### Starting with a running Hub

Set `MTA_HUB_BASE_URL` in `.env` to the Hub's UI origin first (see
[Starting](#starting)). `.env.example` names the shared development Hub; replace it
if you use another one.

```mermaid
flowchart TD
  A[.env has MTA_HUB_BASE_URL] --> B{Samples already in this Hub?}
  B -- "No (empty Hub)" --> C["yarn samples push<br/>writes to Hub, about 15 min"]
  C --> D["yarn start --scenario samples"]
  B -- Yes --> D
  B -- "No, start first" --> E["yarn start --scenario samples<br/>warns: not found in Hub"]
  E --> F["Sample data page: Push samples to Hub"]
  F --> G["Push rewrites the catalog file;<br/>the catalog picks it up within about 5 s"]
  D --> H["Sample data page: Import / Link… / Add to Hub / Restore"]
  G --> H
```

#### Empty Hub

1. `yarn samples push` is the only step that fills the Hub. It:
   - checks that the Hub has the targets named in `applications.yaml`
     (Containerization, Linux, Quarkus) and the Language/Java tag, and fails
     before creating anything if one is missing;
   - creates the analysis profiles, the archetype, and the preloaded apps;
   - waits until each app reaches its `expect` state. Hub starts discovery when it
     creates an app; `push` submits the analysis for the `analyzed` samples. Expect
     about 15 minutes.
2. `yarn start --scenario samples` reads the Hub and the saved sample state,
   writes the catalog, and starts Backstage. It never writes to the Hub.

You can also start first and push later. Before the push, startup warns for
each preloaded sample (`Hub application "coolstore" not found in Hub; run yarn
samples push`) and the catalog holds only the catalog-defined Components,
unconnected. "Push samples to Hub" on the Sample data page then pushes and rewrites the
catalog, and the connections appear within seconds.

#### Hub with the samples already loaded

- Skip the push: run `yarn start --scenario samples`. Plain `yarn start` also
  works: `samples` is the default when no choice is saved, otherwise the last
  choice is used, and a terminal gets a prompt.
- Re-running `push` is safe and fast. It reuses matching apps (logs `exists`) and
  creates no new tasks. Run it again when startup warns `Hub state is running,
expected analyzed` (for example after an interrupted push; it continues without
  resubmitting finished tasks) or after adding samples to `applications.yaml`.
- A same-name app with a different repository is never adopted; `push` refuses
  it and the Sample data page shows the problem on that row.
- Import, link, and register survive restarts. Pointing `.env` at a different Hub
  uses that Hub's own saved state, so Hub IDs never carry over.
- `yarn samples reset --hub --yes` deletes only apps that `push` or `register`
  created; applications that already existed in the Hub are left alone.

#### In both cases

- An unreachable Hub stops `samples` startup, as it does `live`. `offline`
  needs no Hub.
- Sample data page actions are disabled outside the `samples` scenario.
- The first page load can take a few seconds while `/status` runs the CLI,
  which reads tasks from the Hub.

#### Authentication failures (`401` / `403`)

The development host and `yarn samples` do not bypass Hub authentication. If the
Hub named by `MTA_HUB_BASE_URL` requires credentials (or rejects anonymous
requests with `401 Unauthorized` or `403 Forbidden`):

- `yarn samples push|import|link|register|reset` and
  `yarn start --scenario samples|live` fail with a non-zero exit code and the
  Hub HTTP status instead of silently reporting an empty inventory. `yarn samples
status` reports the failure in its `hubError` diagnostic field so `/sample-data`
  can still display the error alongside the sample table.
- On the **Sample data** page (`/sample-data`), home cards, and entity
  **Migration** tabs, `401`/`403` responses surface as explicit errors rather
  than "Not Started" or zero findings.
- Use an isolated development Hub configured for anonymous access for Phase 2 /
  2a workflows, or `yarn start --scenario offline` when no Hub is available.

#### Scenario walkthrough (reload, restart, repeat-load, reset)

1. **Prepare & start**: Run `yarn samples push` (or start with
   `yarn start --scenario samples` and click **Push samples to Hub** on
   `/sample-data`). Confirm matched samples (`coolstore`, `customer-tomcat`,
   `book-server`, `customer-tomcat-missing-branch`) appear on the Home page with
   their real Hub states.
2. **Exercise cohorts**: On `/sample-data`, run **Import** on `petclinic-legacy`
   (keeps its Hub ID), **Link** on `daytrader7` (links to the existing Hub app),
   and **Add to Hub** on `seam-booking` (creates one Hub app and starts
   discovery). Wait ~5 s for catalog reprocessing and verify each Component's
   **Migration** tab.
3. **Browser reload & Backstage restart**: Reload the browser, then stop and
   restart `yarn start --scenario samples`. Verify imported, linked, and
   registered associations remain intact with no duplicate Components or
   re-submitted analyses.
4. **Repeat-load**: Re-run `yarn samples push` (or **Push samples to Hub**).
   Existing matching apps log `exists`, completed tasks are not re-run, and
   completed import/link/register actions are preserved.
5. **Reset**: Run `yarn samples reset --yes` (or **Restore initial samples** on
   `/sample-data`) to return to the initial cohort layout and delete only apps
   created by `register` (add `--hub` to also remove `push`-created apps while
   leaving unrelated Hub apps untouched).

## Registration template

`/create` serves the scaffolder pages, including the MTA template in
`data/catalog/konveyor/mta-template.yaml`. The template registers the repository
of an existing catalog application, or a Git repository, with the in-memory mock
Hub, so both onboarding paths work without a live Hub.

## Adding a scenario

Add an entry to `start/scenarios.mjs` with an `id`, `label`, `description`, and a
`prepare(log)` function that returns Component entities (build them with the
helpers in `start/catalog.mjs`). `dev-host/app-config.yaml` already loads the
generated file; scenarios do not need their own config.

## Adding a plugin

`backstage-cli new` (`yarn new`) only auto-wires new plugins into
`packages/app` and `packages/backend`, which do not exist here. After generating
a plugin, add it manually:

- Frontend: add the dependency to `dev-host/app/package.json` and the feature to
  `dev-host/app/src/App.tsx`.
- Backend: add the dependency to `dev-host/backend/package.json` and
  `backend.add(import('<package>'))` to `dev-host/backend/src/index.ts`.

Then run `yarn install`.
