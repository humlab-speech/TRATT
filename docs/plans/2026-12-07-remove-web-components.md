# Remove web-components Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Delete the unused `web-components` app, its demo, and all tooling, dependencies and docs that exist only for it.

**Architecture:** Pure deletion. `libs/ngx-components` stays; the TRATT app imports it directly.

**Tech Stack:** Nx, Angular 21, npm, typedoc, `node --test`.

**Spec:** none. Basis: `apps/web-components` registers no elements from `main.ts`, the demo's tag names do not match the split entries, and VISP embeds the whole app in an iframe.

## Global Constraints

- Branch: `chore/remove-web-components`.
- Install with `npm install --legacy-peer-deps`.
- Do not touch `libs/ngx-components/src`. Selectors `tratt-audio-viewer` and `tratt-audioplayer` are the app's own Angular components.
- Leave history alone: `CHANGELOG.md` files and existing `docs/plans/*`.
- Commits follow conventional-changelog.

## Review Focus

- Docs deploy (`.github/workflows/main.yml` runs typedoc): a stale entry point breaks it. Covered in Task 1 Step 7.
- `build:release` is what VISP's Dockerfile runs: must still succeed. Task 1 Step 7.
- `lint:styles` walks a fixed root list: a deleted root must not remain. Task 1 Steps 1-4.
- Lockfile: `npm ci --legacy-peer-deps` must accept it (Docker and CI). Task 1 Step 6.

---

### Task 1: Remove app, tooling and dependencies

**Files:**
- Delete: `apps/web-components/`, `apps/web-components-demo/`, `prepare_web-components.js`, `scripts/optimize-web-components.js`
- Modify: `scripts/check-style-tokens.mjs`, `scripts/check-style-tokens.test.mjs`, `runner.js`, `typedoc.cjs`, `package.json`, `package-lock.json`

- [ ] **Step 1: Update the test.** In `scripts/check-style-tokens.test.mjs`, test `index.html and the other entry points are roots`, drop `'apps/web-components/src'` from the array and add:

```js
assert.ok(!roots.includes('apps/web-components/src'));
```

- [ ] **Step 2: Run** `node --test scripts/check-style-tokens.test.mjs`. Expected: FAIL on that assertion.

- [ ] **Step 3: Delete and unreference**

```bash
git rm -r apps/web-components apps/web-components-demo prepare_web-components.js scripts/optimize-web-components.js
rm -rf apps/web-components apps/web-components-demo tmp/web-components dist/libs/web-components dist/apps/web-components
```

  - `scripts/check-style-tokens.mjs`: remove `'apps/web-components/src',` from `roots`.
  - `runner.js`, `Project.updateLicenses`: remove the `copyFile` to `./apps/web-components/src/LICENSE.txt`.
  - `runner.js`, `OCTRA.buildLibs`: remove `run('node prepare_web-components.js')` and the two `copyFile` calls after it (README, CHANGELOG).
  - `typedoc.cjs`: remove `"apps/web-components"` from `entryPoints` (and the trailing comma).
  - `package.json`: remove script `build:web-components`, dependency `@angular/elements`, devDependency `concat`.

- [ ] **Step 4: Run** `node --test scripts/check-style-tokens.test.mjs && npm run lint:styles`. Expected: both exit 0.

- [ ] **Step 5: Refresh lockfile:** `npm install --legacy-peer-deps`. Check `git diff --stat package-lock.json`: only removals expected. Investigate any version bumps.

- [ ] **Step 6: Verify lockfile:** `npm ci --legacy-peer-deps`. Expected: exit 0.

- [ ] **Step 7: Verify builds and tests**

```bash
npx nx reset
npm run build:release
npm run build:libs
npx typedoc --out typedocs && node runner.js prepare:docs
npm run typecheck:spec && npm test && npm run test:scripts
```

Expected: all exit 0. If one fails, rerun it on `main` to tell a regression from an existing failure. Then `git status` and discard generated files that are not part of this change.

- [ ] **Step 8: Commit**

```bash
git add -u
git commit -m "chore: remove unused web-components app and demo"
```

### Task 2: Remove documentation references

**Files:**
- Modify: `libs/README.md` and the `README.md` of `annotation`, `assets`, `json-sets`, `media`, `utilities`, `web-media` under `libs/`

- [ ] **Step 1:** In `libs/README.md`, delete the whole `<tr>` row for `web-components` (around lines 103-115).
- [ ] **Step 2:** In the six library READMEs, delete the `See full example here` link to `web-components-demo`, plus any heading or lead-in sentence left empty by it.
- [ ] **Step 3: Verify**

```bash
git grep -nIiE 'web-?components|@angular/elements|createCustomElement' -- . ':!docs' ':!*CHANGELOG.md' ':!package-lock.json'
```

Expected: only the negative assertion in `scripts/check-style-tokens.test.mjs`.

- [ ] **Step 4: Commit**

```bash
git add libs
git commit -m "docs: drop web-components references"
```
