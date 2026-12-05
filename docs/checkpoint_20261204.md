# Current State Report: MTA Plugin Components, Host Availability & Roadmap Audit

**Date:** 2026-12-04 (supersedes the 2026-11-17 checkpoint)  
**Base Branch:** `main` (`4051d2c`)  
**Repository:** `mta-rhdh-plugin` (Static Backstage Monorepo)  
**Verification Status:** 35 test suites (406 tests) passing; `yarn check` (tsc, ESLint, Prettier, cspell, knip reports) clean. After pulling #43, run `yarn install`: `fflate` is a new dependency of `plugins/mta`, and `tsc` and five test suites fail without it.

---

## Executive Summary

- **Current Repository Status:** `main` is clean and stable. Since 2026-11-17, the work has been dependency alignment, hardening fixes, and doc corrections. No roadmap feature has landed.
- **Current Roadmap Step:** **Phase 2 Complete & Verified** $\rightarrow$ **Phase 2a in progress (~35%, unchanged)** $\rightarrow$ **Phase 3 pending (0%)**. Phase 5 task 5.1 (dependency alignment) is done out of order.
- **Target Runtime Changed:** The plan now targets **RHDH 2.1.0** (Backstage 1.54.9, New Frontend System, OCI dynamic plugins) instead of RHDH 1.10 / Scalprum.
- **UI Architecture:** Fully migrated to `@backstage/ui` (BUI tokens) and standard New Frontend System blueprints (`EntityContentBlueprint`, `HomePageWidgetBlueprint`, `PageBlueprint`, `FormFieldBlueprint`). `plugins/mta` neither imports nor declares Material-UI v4 or `@backstage/core-components`.
- **Runtime Surface Split:**
  - **Live in `./dev-host/`:** Core Migration Tab, Home Cards, `/mta` Page, Persona Settings card, and the Scaffolder Source Field.
  - **Dev Gallery Only (`yarn gallery`):** The entire Deployment Asset Generation workspace (`DeploymentAssetDialog`, `AssetFileBrowser`, `AssetRepositorySettings`, `AccessibleTextField`) and `MigrationStatusChip`.

---

## 0. Changes Since the 2026-11-17 Checkpoint

| PR  | Date               | Area                        | Change                                                                                                                                                                                                                                      |
| --- | ------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #32 | 2026-11-18         | CI                          | Verification also runs for merge queues.                                                                                                                                                                                                    |
| #31 | 2026-11-19         | `hack/`                     | PR worktree scripts resolve base/head remotes separately and delegate checkout to `gh pr checkout`.                                                                                                                                         |
| #36 | 2026-11-20         | Dependencies (Phase 5.1)    | Catalog React, Scaffolder Node, and TypeScript pinned to RHDH 2.1.0. Scaffolder action moved to the package-root `scaffolderActionsExtensionPoint` and Zod schemas. Plan Phase 5 rewritten for the RHDH 2.1 CLI, NFS, and OCI artifacts.    |
| #39 | 2026-11-30         | `mtaConfig` / `PhaseFailed` | `mta.support.email` must be a single dot-atom address with a dotted ASCII host; `mailto:` prefixes and query/fragment/recipient-list syntax are rejected (fixes #24).                                                                       |
| #40 | 2026-11-30         | `MtaApplicationSourceField` | The field resolves a saved selection with the SCM integrations registry, the same lookup its validator uses (fixes GitHub Enterprise "Repository needs review", #25).                                                                       |
| #41 | 2026-11-30         | `ApplicationSourcePicker`   | URL and root path errors are linked via `aria-describedby`; ids derive from `useId`; the duplicate "No applications match" empty state was removed.                                                                                         |
| #42 | 2026-11-30         | Deployment assets           | Dialog ignores render/commit results that settle after cancellation; unrelated `AbortError`s are reported as failures; `AssetFileBrowser` copy button is keyed per file. Contract doc comments describe abort semantics (fixes #27).        |
| #45 | 2026-11-30         | `PhaseFailed`               | Detail values wrapped in `Text`; the actions row renders only when it holds an action; canceled/profile-only/no-actions cases covered by tests.                                                                                             |
| #46 | 2026-12-01         | Docs                        | `AGENTS.md`, `README.md`, `docs/rhdh-story-comparison.md`, and the plan corrected: scaffolder extension point location, MUI removal, form field and optional `deploymentAssetsApiRef`, template served at `/create`, asset/Dev Spaces rows. |
| #43 | 2026-12-04         | Deployment assets           | The hand-written ZIP writer is replaced by `fflate` `zipSync` (≥ 0.8.3). Path validation and duplicate-path rejection remain; ZIP32 limits removed (fixes #26).                                                                             |
| —   | 2026-11-18 – 12-05 | Dependabot                  | ~25 transitive security/maintenance bumps (`node-forge`, `hono`, `multer`, `http-proxy-middleware`, `dompurify`, …). No source changes.                                                                                                     |

---

## 1. MTA Plugin Component Inventory & Surface Availability

| Component                                                                                         | File Path                                                     | Surface Availability (`./dev-host/` vs Dev Gallery) | Render Trigger & Context                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`MigrationTabPage`**                                                                            | `src/components/MigrationTabPage.tsx`                         | **`./dev-host/` & Gallery**                         | Mounted on `/catalog/:namespace/component/:name/migration` via `EntityContentBlueprint`.                                                                                                                                     |
| **`MigrationTab`**                                                                                | `src/components/MigrationTab.tsx`                             | **`./dev-host/` & Gallery**                         | Core tab controller; inspects `konveyor.io/application-id`, loads persona role, manages active task polling and routes to phase screens.                                                                                     |
| **`MtaHomeCards` / `MtaHomeSection`**                                                             | `src/components/MtaHomeCards.tsx`                             | **`./dev-host/` & Gallery**                         | Mounted on `/` via `HomePageWidgetBlueprint` and `/mta` via `PageBlueprint`. Displays connected application status and critical/total finding counts.                                                                        |
| **`MtaPersonaCard`**                                                                              | `src/components/MtaPersonaCard.tsx`                           | **`./dev-host/` & Gallery**                         | Rendered in `./dev-host/` under Settings (`/settings` via `UserSettingsGeneralWithMta`) and Gallery. Displays active Backstage identity persona.                                                                             |
| **`PhaseNotStarted`**                                                                             | `src/components/phases/PhaseNotStarted.tsx`                   | **`./dev-host/` & Gallery**                         | Displays connection guidance when unlinked, or "Start discovery" button for architects when connected with no prior tasks.                                                                                                   |
| **`PhaseDiscovery`**                                                                              | `src/components/phases/PhaseDiscovery.tsx`                    | **`./dev-host/` & Gallery**                         | Displays active repository discovery task progress, repository URL/branch/path, and live activity polling.                                                                                                                   |
| **`PhasePathSelection`**                                                                          | `src/components/phases/PhasePathSelection.tsx`                | **`./dev-host/` & Gallery**                         | Displays discovered tags and effective analysis profile radio group; submits analysis or re-triggers discovery.                                                                                                              |
| **`PhaseAnalyzing`**                                                                              | `src/components/phases/PhaseAnalyzing.tsx`                    | **`./dev-host/` & Gallery**                         | Displays active analyzer task progress, profile name, repository details, and live task polling.                                                                                                                             |
| **`PhaseActive`**                                                                                 | `src/components/phases/PhaseActive.tsx`                       | **`./dev-host/` & Gallery** _(Partially Gated)_     | Renders analysis findings header, "Run analysis", optional "Open in Dev Spaces", and `FindingsTable`. _(Note: "Generate deployment assets" is hidden in `dev-host`.)_                                                        |
| **`PhaseFailed`**                                                                                 | `src/components/phases/PhaseFailed.tsx`                       | **`./dev-host/` & Gallery**                         | Displays task failure details, error alerts, retry CTA, profile selection CTA, and optional support contact. Actions row renders only when it holds an action (#45); malformed support emails are ignored (#39).             |
| **`FindingsTable`**                                                                               | `src/components/phases/FindingsTable.tsx`                     | **`./dev-host/` & Gallery**                         | Renders paginated findings with client-side search, severity sorting, and URL deep-linking (`?issue=<id>`).                                                                                                                  |
| **`IssueDetailPanel`**                                                                            | `src/components/shared/IssueDetailPanel.tsx`                  | **`./dev-host/` & Gallery**                         | Expandable finding row: rule description, incident message, code snippet, rule effort, and reference documentation links.                                                                                                    |
| **`SeverityChip`**                                                                                | `src/components/shared/SeverityChip.tsx`                      | **`./dev-host/` & Gallery**                         | Badges for `critical`, `major`, `minor`, `info` severities.                                                                                                                                                                  |
| **`MtaApplicationSourceField`**                                                                   | `src/components/MtaApplicationSourceField.tsx`                | **`./dev-host/` & Gallery**                         | Registered via `FormFieldBlueprint` (`ui:field: MtaApplicationSource`). Loaded on `/create` via `mta-register-application` template. Resolves selections with the SCM integrations registry, matching its validator (#40).   |
| **`ApplicationSourcePicker`**                                                                     | `src/components/ApplicationSourcePicker.tsx`                  | **`./dev-host/` & Gallery**                         | Internal catalog autocomplete and repository URL input used by `MtaApplicationSourceField`. Errors linked via `aria-describedby`, `useId`-based ids (#41).                                                                   |
| **`MigrationStatusChip`**                                                                         | `src/components/MigrationStatusChip.tsx`                      | **Dev Gallery ONLY**                                | Exported in `src/index.ts`, but **never rendered in `dev-host`** (`MtaHomeCards` uses custom icon tags instead). Only displayed in `dev/gallery/states.ts` / `GalleryTile.tsx`.                                              |
| **`DeploymentAssetDialog`**                                                                       | `src/components/deploymentAssets/DeploymentAssetDialog.tsx`   | **Dev Gallery ONLY**                                | Workspace modal for reviewing, downloading (ZIP via `fflate`, #43), or committing generated assets. Ignores results settling after cancellation (#42). **Hidden in `dev-host`**: no host registers `deploymentAssetsApiRef`. |
| **`createZipArchive`**                                                                            | `src/components/deploymentAssets/createZipArchive.ts`         | **Dev Gallery ONLY** (via dialog)                   | Thin `fflate` `zipSync` wrapper; rejects unsafe (`..`, absolute, backslash, control character) and duplicate paths.                                                                                                          |
| **`AssetFileBrowser`**                                                                            | `src/components/deploymentAssets/AssetFileBrowser.tsx`        | **Dev Gallery ONLY**                                | File tree and code preview pane rendered inside `DeploymentAssetDialog` and standalone gallery tiles. Copy button keyed per file (#42).                                                                                      |
| **`AssetRepositorySettings`**                                                                     | `src/components/deploymentAssets/AssetRepositorySettings.tsx` | **Dev Gallery ONLY**                                | Form for target repository and branch settings rendered inside `DeploymentAssetDialog`.                                                                                                                                      |
| **`AccessibleTextField`**                                                                         | `src/components/deploymentAssets/AccessibleTextField.tsx`     | **Dev Gallery ONLY**                                | Custom input component used inside `AssetRepositorySettings`.                                                                                                                                                                |
| **`Section`, `DetailRow`, `DetailList`, `StatusTag`, `EmptyState`, `TaskProgress`, `IconAction`** | `src/components/shared/MtaUi.tsx`                             | **`./dev-host/` & Gallery**                         | Reusable shared BUI layout and presentation primitives.                                                                                                                                                                      |
| **`MigrationIcon`**                                                                               | `src/icons/MigrationIcon.tsx`                                 | **`./dev-host/` & Gallery**                         | SVG icon used in navigation and `/mta` page blueprint.                                                                                                                                                                       |
| **`GalleryPage` & `GalleryTile`**                                                                 | `dev/gallery/*`                                               | **Dev Gallery ONLY**                                | Development test harness (`yarn gallery`, documented in `plugins/mta/dev/README.md`) mounting fixture-backed tiles.                                                                                                          |

---

## 2. Backend Support for Real Hub Instance

`plugins/mta-backend` implements `KonveyorClient` proxying Tackle2 Hub REST endpoints under `/hub/*`. No backend behavior changed since 2026-11-17; #36 only migrated the Scaffolder action's extension point import and schemas.

```mermaid
flowchart LR
    subgraph Frontend["Frontend (plugins/mta)"]
        Tab["MigrationTab / Phase Screens"]
        Home["MtaHomeCards (/ & /mta)"]
        ScaffolderField["MtaApplicationSourceField (/create)"]
        AssetUI["DeploymentAssetDialog (Gallery)"]
    end

    subgraph Backend["Backend Plugins"]
        MB["mta-backend Proxy<br/>(KonveyorClient)"]
        ScaffolderModule["scaffolder-backend-module-mta-actions"]
        CatMod["catalog-backend-module-mta-entity-provider"]
        MockHub["mta-mock-hub-backend"]
    end

    subgraph RealHub["Live Tackle2 Hub API"]
        HubAPI["/hub/applications<br/>/hub/tasks<br/>/hub/analysis/insights"]
    end

    Tab -->|Works| MB
    Home -->|Works| MB
    MB -->|Live HTTP| HubAPI
    ScaffolderField -->|Mock-Backed| ScaffolderModule
    ScaffolderModule -->|Calls Mock| MockHub
    CatMod -->|Polls Mock| MockHub
    AssetUI -.->|Missing API Provider & Backend| Backend
```

### Components that WORK with a Real Hub Instance

1. **`MigrationTab`, `PhaseDiscovery`, `PhasePathSelection`, `PhaseAnalyzing`, `PhaseActive`, `PhaseFailed`**:
   - `GET /applications/:id`: Reads application domain model, repository, and tags.
   - `GET /applications/:id/tasks`: Fetches task history and recovers active task state across page reloads.
   - `POST /applications/:id/discover`: Creates `language-discovery` task and submits it (`PUT /tasks/:id/submit`).
   - `GET /applications/:id/analysis/profiles`: Reads effective numeric analysis profiles calculated by Hub for discovered tags.
   - `POST /applications/:id/analyze`: Submits `analyzer` task with `{ profile: { id: profileId }, tagger: { enabled: true } }`.
   - `GET /tasks/:id`: Polls real lifecycle states (`Created`, `Ready`, `Running`, `Succeeded`, `Failed`, `Canceled`).
   - `GET /applications/:id/analysis`: Fetches the latest analysis metadata that has not been archived.
   - `GET /applications/:id/issues` & `GET /insights/:id/incidents`: Fetches genuine rule insights and incident source snippets.
   - Retry actions: Re-executes discovery or re-submits analysis preserving profile ID.
2. **`FindingsTable`, `IssueDetailPanel`, `SeverityChip`**:
   - Consume normalized live incident evidence, code snippets, file/line locations, and rule documentation links.
3. **`MtaHomeCards` / `MtaHomeSection`**:
   - Works via Backstage Catalog aggregation + `mta-backend` batch calls. Maps real Hub task states and aggregates critical/total counts.

### Components that NEED Implementation to Work with a Real Hub Instance

1. **Deployment Assets Suite (`DeploymentAssetDialog`, `AssetFileBrowser`, `AssetRepositorySettings`, `AccessibleTextField`)**:
   - **Current State:** Optional frontend contract (`deploymentAssetsApiRef`), now hardened for cancellation (#42) and using `fflate` for ZIP download (#43). The dialog commits to a new `mta/deployment-assets` branch and leaves the pull request to the user. The repository contains **zero backend implementation**.
   - **Backend Gaps:**
     - Missing backend routes in `mta-backend/src/router.ts`.
     - Missing `KonveyorClient` methods to trigger Tackle2 generators (`/hub/generators` / `/hub/targets`).
     - Missing SCM git client integration to commit rendered files to `ASSET_BRANCH_NAME` (`mta/deployment-assets`).
     - `dev-host/app` lacks an `ApiBlueprint` factory binding `deploymentAssetsApiRef`.
     - Implementations should reject aborted requests with an `AbortError`; an aborted commit may already have landed (contract doc comments from #42).
2. **Scaffolder Registration Flow (`MtaApplicationSourceField`, `ApplicationSourcePicker`)**:
   - **Current State:** The form field UI renders at `/create`, but submitting the template executes `plugins/scaffolder-backend-module-mta-actions`, which still calls `mta-mock-hub-backend` (`/register`), NOT the live Hub. The action now uses the package-root extension point and Zod schemas (#36).
   - **Backend Gaps:**
     - `registerWithHub()` must be updated to call `POST /hub/applications` via `mta-backend` / `KonveyorClient`.
     - `catalog-backend-module-mta-entity-provider` still polls `mta-mock-hub-backend` on a 10s interval instead of the real Hub.
3. **In-App Application Connection / Hub Import**:
   - **Current State:** Connecting a Backstage Component to Hub requires either `yarn start --scenario live` snapshotting or manual YAML editing.
   - **Backend Gaps:** No in-app endpoint exists to link an existing Backstage Component with an existing Hub application or import a Hub application directly into the catalog. (Planned in Phase 2a.)
4. **User-Delegated Authentication (OIDC)**:
   - **Current State:** All proxy traffic is unauthenticated.
   - **Backend Gaps:** `router.ts` does not inspect `req.headers.authorization`; `KonveyorClient` does not forward user bearer tokens. (Planned in Phase 3.)

---

## 3. Implementation Plan & Comparison Docs Audit

### Current Step & Completion Metrics

```
[ Phase 1: 100% ] ---> [ Phase 2: 100% ] ---> [ Phase 2a: ~35% ] ---> [ Phase 3: 0% ] ---> [ Phase 4: 10% ] ---> [ Phase 5: ~25% ] ---> [ Phase 6: 0% ]
                                                  ▲ (CURRENT STEP)
```

| Phase        | Story / Target                                          | Status          | Completion Metric | Completed Work & Remaining Gaps                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | ------------------------------------------------------- | --------------- | :---------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1**  | MTA-7937: Prototype Scaffolding Removal & Persona Setup | **Done**        |     **100%**      | Removed prototype switcher; persona detection via Backstage identity catalog group membership (`mta-architects`, `mta-developers`); test personas Sarah and Chen configured.                                                                                                                                                                                                                                                                          |
| **Phase 2**  | MTA-7475: Wire Static Plugin to Konveyor Hub (No Auth)  | **Done**        |     **100%**      | `KonveyorClient` implemented; live discovery, profiles, analyzer tasks, insights, incidents, and error recovery verified against live operator Hub. Fully migrated to BUI.                                                                                                                                                                                                                                                                            |
| **Phase 2a** | Developer Seed Data & Matched Startup Scenarios         | **In Progress** |     **~35%**      | **Completed:** Seed YAMLs in `dev-host/data/seeds/` (`coolstore`, `example-applications`, `petclinic-source`); `scenarios.mjs` supporting `live`, `live-seeded`, `live-unconnected`, and `offline`.<br>**Remaining:** 3-cohort layout (Hub-only, Backstage-only, Matched); analyzer run orchestration; landing-page "Sample data" panel (`dev-host/app/src/modules/home/`); dev-backend import/connect/reset endpoints. No progress since 2026-11-17. |
| **Phase 3**  | MTA-7938: User-Delegated OIDC Authentication            | **Pending**     |      **0%**       | Discover the deployed Hub issuer and register a client; `mtaAuthApiRef` token acquisition; request-scoped token forwarding in `MtaApiClient`, `mta-backend`, and `KonveyorClient`.                                                                                                                                                                                                                                                                    |
| **Phase 4**  | MTA-7939: Scaffolder & Catalog Live Hub Integration     | **Pending**     |      **10%**      | Scaffolder form field extension merged (`MtaApplicationSourceField`, hardened by #40/#41), but backend action and entity provider still target `mta-mock-hub-backend`. Mock Hub deletion pending cutover.                                                                                                                                                                                                                                             |
| **Phase 5**  | MTA-7940: Dynamic Plugin Export Chain for RHDH 2.1      | **In Progress** |     **~25%**      | **Completed (#36):** Task 5.1, shared dependencies aligned to the RHDH 2.1.0 manifests; Scaffolder import fixed; knip reports regenerated.<br>**Remaining:** 5.2 lazy `import()` in the NFS entry point (`alpha.tsx`); 5.3 pin `@red-hat-developer-hub/cli@2.1.0`, add `export:dynamic`, package OCI artifacts (no Scalprum metadata); 5.4 verify on RHDH 2.1.                                                                                        |
| **Phase 6**  | MTA-7941: End-to-End Live Cutover                       | **Pending**     |      **0%**       | Install the Phase 5 OCI artifacts on a pinned RHDH 2.1 target with live Hub and user OIDC tokens; enable the catalog and Scaffolder modules only after Phase 4.                                                                                                                                                                                                                                                                                       |

### RHDH Story Comparison Mapping (`docs/rhdh-story-comparison.md`, corrected by #46)

- **DTUX-2888 (Onboarding & Discovery):** Live discovery and profile selection work on connected components. The registration template is loaded and served at `/create`, but its action/provider remain mock-backed. Inline onboarding of unconnected components remains incomplete.
- **DTUX-2890 (Analysis Dashboard):** Parity with live Hub data (real tasks, issues, incident snippets, links, rule effort). A support contact configured under `mta.support` shows on failure; the prototype's three standardized error categories are not reproduced.
- **DTUX-2901 (Asset Generation):** **Partial, UI only.** With a host-registered `deploymentAssetsApiRef`, architects can preview, download (ZIP), and commit assets to a new branch. No implementation ships, so the feature is isolated to the Dev Gallery.
- **DTUX-2911 (Dev Spaces Launch):** **Partial.** With `mta.devSpaces.url` set, every persona sees "Open in Dev Spaces" on the findings view; it opens the fixed dashboard URL, not a workspace for the application.
- **DTUX-2925 (Home Cards):** Live status and findings aggregation functional; registration CTA flow remains mock-dependent.
- **DTUX-3071 (Ownership & Assignment):** Filtered by catalog group `group:default/mta-architects` and developer assignment annotation. Full individual OR-ownership query is not yet implemented.

---

## 4. Gaps in Implementation Plan & Documentation

Cross-referenced against `implementation plan 2026-09-01.md` (header dated 2026-11-19, last touched by #46).

1. **Deployment Assets Contract Unrepresented in Plan:** _(open)_
   - _Observation:_ PRs #17–#19, #42, #43 built and hardened `DeploymentAssetsApi`, `deploymentAssetsApiRef`, `DeploymentAssetDialog`, `AssetFileBrowser`, and `createZipArchive` in `plugins/mta`. `fflate` is now a runtime dependency.
   - _Plan Gap:_ The plan mentions deployment assets only as deleted prototype mock data (§1). It has no phase, task, or §8 file delta row for a host implementation (generator invocation, SCM commit) or for the release decision on the optional ref. `docs/rhdh-story-comparison.md` and `AGENTS.md` now document the shipped UI (#46); the plan does not.
2. **Scaffolder Field Out of Sync with Phase Schedule:** _(narrowed)_
   - _Observation:_ `MtaApplicationSourceField` is wired via `FormFieldBlueprint` and the template at `/create` (PRs #15, #16; fixes #40, #41).
   - _Plan Gap:_ #46 removed the plan's false "template not loaded" note from task 4.1, but the plan still never names the `MtaApplicationSource` field, `FormFieldBlueprint`, or that the frontend half of Phase 4 is done. Phase 5's gate does list "Scaffolder field and action registration".
3. **Orphaned `MigrationStatusChip` Component:** _(open)_
   - _Observation:_ `MigrationStatusChip.tsx` is maintained, tested, and exported from `src/index.ts`, but used only in `dev/gallery/states.ts` and `GalleryTile.tsx`.
   - _Doc Gap:_ Neither `README.md` nor the plan says whether it is deprecated or meant for future catalog table views. As a public export, it will ship in the Phase 5 artifact.
4. **Dev Gallery Role Not Defined in the Plan:** _(narrowed)_
   - _Observation:_ `plugins/mta/dev/` holds a 40+ state gallery (`yarn gallery`, documented in `plugins/mta/dev/README.md`).
   - _Plan Gap:_ §6 now says to "use the static dev host and gallery for development", but the plan still does not name `yarn gallery` or its role in PR review and visual checks.
5. **App-Config Reference Gaps:** _(corrected; narrowed)_
   - _Correction:_ The 2026-11-17 checkpoint said the schema was missing. `plugins/mta/config.d.ts` has declared `mta.devSpaces.url`, `mta.support.name`, and `mta.support.email` (frontend visibility) since #14, and `plugins/mta/README.md` documents them, including the stricter email rule from #39.
   - _Remaining Gap:_ `dev-host/app-config.yaml` defines only `mta.baseUrl`; it has no commented examples of these keys, so the dev host never shows the support contact or the Dev Spaces link. `mta.baseUrl` is not declared in any `config.d.ts`.
6. **Class & Entity Naming Divergence:** _(open, acknowledged)_
   - _Observation:_ The plan's Phase 2 status note says the code uses `KonveyorClient`/`Konveyor*` and native fetch.
   - _Plan Gap:_ §5.1 code samples, Phase 3 task 3.4/3.5, and §8 file delta rows still name `TackleClient.ts`, `TackleApplication`, and `TackleTask`, and §5.1 imports `node-fetch`.
7. **Phase 3 Task Table Contradicts Its Own Compatibility Note:** _(new)_
   - _Observation:_ Phase 3's compatibility note and Phase 2a's authorization constraints say to discover the deployed issuer and not assume Keycloak, and that a scaffolder execution token is not a Hub token.
   - _Plan Gap:_ Task 3.1 is titled "Configure OIDC auth provider for MTA Hub Keycloak", §4 hard-codes a Keycloak `metadataUrl`, and task 3.5 proposes the "Backstage execution token" as a fallback.
8. **Phase 5 Progress Not Recorded:** _(new)_
   - _Observation:_ #36 completed task 5.1 and rewrote Phase 5.
   - _Plan Gap:_ Phase 5 has no implementation status line (Phase 2 and 2a have one), and §9 shows Phase 5 depending on nothing while §7 says export work "can proceed alongside Phase 4". Readers cannot tell 5.1 is done.
9. **Plan Verification Commands Out of Date:** _(new)_
   - _Observation:_ `AGENTS.md` names `yarn check` (tsc, lint, Prettier, cspell, knip) as the first check; CI fails on stale `knip-report.md` files.
   - _Plan Gap:_ §10 still lists only `yarn tsc`.
10. **Scenario List Incomplete in Plan:** _(new)_
    - _Observation:_ `dev-host/start/scenarios.mjs` offers `live`, `live-seeded`, `live-unconnected`, and `offline`.
    - _Plan Gap:_ Phase 2a mentions `live`, `live-seeded`, and `offline` only; `live-unconnected` is absent.

---

## 5. Roadmap Next Steps: Preparing for Phase 2a and Phase 3

### Immediate Next Step: Phase 2a (Developer Seed Data & Matched Startup Scenarios)

Phase 2a establishes reproducible developer datasets and in-app connection controls without requiring manual YAML edits:

1. **Task 2a.1 & 2a.2 — Cohort Definitions & Runner Expansion (`dev-host/start/`):**
   - Expand `dev-host/data/seeds/` into one versioned manifest covering the 3 explicit cohorts:
     - **Hub-only:** `legacy-billing-import` and `customer-portal-link` (seeded in Hub, absent from catalog).
     - **Backstage-only:** `customer-portal` and `data-pipeline` (seeded in catalog without Hub ID).
     - **Matched:** `inventory-service` (active analysis), `migration-path-selection` (discovered), `order-management` (not started), `notification-hub` (zero findings), `migration-failure` (failed task).
   - Update `provisionSeeds` in `scenarios.mjs` to trigger initial discovery/analysis tasks so matched applications start in their expected states, and to persist a scenario-key-to-Hub-ID mapping bound to the UI origin.
2. **Task 2a.3 & 2a.4 — Landing-Page Sample Data Panel (`dev-host/app/src/modules/home/`):**
   - Implement a development-only widget on `/` with actions:
     - **Load test data / Reconcile:** Triggers seed runner and refreshes catalog.
     - **Import from Hub:** Creates a catalog Component for a selected Hub-only application.
     - **Connect application:** Associates an unconnected Backstage Component with a Hub candidate, or registers a new Hub application.
     - **Restore initial samples:** Resets seed-owned records without deleting operator data.
3. **Task 2a.5 — Dev Adapter Endpoints (`dev-host/backend/`):**
   - Implement a lightweight, dev-only backend module in `dev-host/backend` to serve the Sample Data Panel mutations, ensuring no seed endpoints leak into publishable plugins.
4. **Optional quick wins (doc/config, no roadmap dependency):**
   - Add commented `mta.support` / `mta.devSpaces` examples to `dev-host/app-config.yaml` (gap 5).
   - Decide whether `MigrationStatusChip` stays a public export before Phase 5 packaging (gap 3).

### Following Step: Phase 3 (User-Delegated OIDC Authentication)

Once Phase 2a provides stable multi-state test data. Follow the plan's Phase 3 compatibility note rather than the Keycloak-specific sketches (gap 7):

1. **Task 3.1 — Hub OIDC Provider in `dev-host/app-config.yaml`:**
   - Read the deployed Hub's issuer discovery document and register a client there; configure the Backstage OIDC provider from that metadata. Do not hard-code a Keycloak path.
2. **Task 3.2 — `mtaAuthApiRef` in `plugins/mta`:**
   - Define `mtaAuthApiRef = createApiRef<OAuthApi & ProfileInfoApi & SessionApi>({ id: 'plugin.mta.auth' })`.
   - Wire it into `mtaPlugin` in `alpha.tsx`.
3. **Task 3.3 — Request-Scoped Token Forwarding in `MtaApiClient`:**
   - Inject `mtaAuthApiRef` into `MtaApiClient`; call `authApi.getAccessToken()` and send the Hub token to `mta-backend`. Keep it distinct from Backstage request credentials.
4. **Task 3.4 — Token Extraction in `mta-backend`:**
   - Update `router.ts` to extract the user's Hub token and pass it to `KonveyorClient` (not `TackleClient`, gap 6).
   - Forward the token in `KonveyorClient` requests to `/hub/*`, preserving Tackle2 RBAC and user-level audit trails. Reject missing tokens with HTTP 401, and carry Hub `401`/`403` through to the UI.
5. **Task 3.5 — Scaffolder token:**
   - Obtain a user Hub token for `mta:register-application` (for example a template secret); a scaffolder execution token is not a Hub token.

### Parallel Track: Phase 5 (RHDH 2.1 Export)

Task 5.1 is done, so 5.2–5.3 can proceed alongside Phase 2a/3 without touching the dev host: lazy `import()` for page, tab, home widget, and form-field UI in `alpha.tsx`; pin `@red-hat-developer-hub/cli@2.1.0`; add `export:dynamic`. Production enablement still waits for Phases 3 and 4.
