# Dependency Audit & Upgrade Roadmap (`TD-13` / `SEC-06`)

This document records the dependency security audit for `backend/` and `frontend/`, non-breaking updates applied in Phase 6, and remaining vulnerabilities whose fixes require breaking major-version upgrades (intentionally avoided during non-breaking remediation).

---

## 1. Compatible Non-Breaking Updates Applied

- **Semver lower-bound alignment (`backend/package.json` & `frontend/package.json`):** Updated version floors to match the latest non-breaking patches within each dependency's current major range (`dotenv ^16.6.1`, `express ^4.22.3`, `helmet ^8.3.1`, `multer ^1.4.5-lts.2`, `nodemailer ^6.10.1`, `pdfkit ^0.15.2`, `zod ^3.25.76`, `react-router-dom ^6.30.6`, `vite ^6.4.6`, `vitest ^2.1.9`, `@vitejs/plugin-react ^4.7.0`, `@testing-library/jest-dom ^6.9.1`). Note: `vite` top-level in `frontend/` is at `6.4.6` (above the `<=6.4.5` advisory window).
- **Transitive lockfile updates (`npm update` without `--force`):**
  - `backend/`: updated `jwa` (`2.0.1` → `2.0.2`), deduplicated `isarray`.
  - `frontend/`: updated `update-browserslist-db` (`1.4.0` → `1.4.1`), `node-releases` (`2.0.70` → `2.0.71`), `electron-to-chromium` (`1.5.513` → `1.5.515`).

---

## 2. Remaining `npm audit` Findings Requiring Breaking Major Upgrades

All remaining findings require major upgrades (`npm audit fix --force`) and were intentionally **not** forced to avoid breaking runtime behavior without dedicated migration test passes:

### Backend (`4` remaining: `2 high`, `2 moderate`)
| Package | Current | Advisory Fix Target | Severity | JOBTRACK-PRO Risk & Deferral Rationale |
|---|---|---|---|---|
| `nodemailer` | `6.10.1` | `11.2.0` (Major ×5) | High | Affects `addressparser`, SMTP header/CRLF handling, and legacy `disableFileAccess`/`disableUrlAccess` paths. App only sends fixed-subject verification/reminder templates with escaped user names and normalized emails, never forwarding user-supplied raw MIME or attachments. |
| `zod` | `3.25.76` | `4.6.7` (Major) | High | Memory exhaustion on oversized constrained collections. App enforces `express.json({ limit: '1mb' })` and explicit array/string size caps across validators (`zod` v4 changes core schema APIs across all `backend/src/validators/*.js`). |
| `node-cron` (`uuid`) | `3.0.3` | `4.6.2` (Major) | Moderate | Transitive `uuid <11.1.1` buffer bounds issue in `v3`/`v5`/`v6` with `buf`. App runs cron scheduler internally without passing user buffers to `uuid`. |

### Frontend (`10` remaining: `3 critical`, `3 high`, `4 moderate`)
| Package | Scope | Current | Advisory Fix Target | Severity | JOBTRACK-PRO Risk & Deferral Rationale |
|---|---|---|---|---|---|
| `react-router-dom` / `react-router` | **Production** | `6.30.6` | `7.18.8` (Major) | High | Open-redirect via malformed paths, SSR hydration `deserializeErrors()`, and `matchPath` ReDoS. App is a client-only Vite SPA (no SSR hydration) using static hardcoded route paths and `<Link>`/`useNavigate()` destinations without unvalidated user-controlled redirect URLs. Upgrading to `react-router-dom@7` requires router v7 API/flag migration. |
| `vitest` (`tinypool`, `vite` nested, `@vitest/mocker`, `esbuild`, `vite-node`) | **Dev / Test Only** | `2.1.9` | `5.1.2` (Major ×3) | Critical / Moderate | `vitest@2.1.9` nests `vite@5` / `esbuild` / `tinypool <=2.1.1`. Never shipped in `frontend/dist/` production assets; upgrading to `vitest@5` requires updating Vitest/Vite config & JS test environment APIs. |
| `jsdom` (`parse5`) | **Dev / Test Only** | `25.0.1` | `29.1.1` (Major ×4) | High | Test-only DOM shim; never bundled into production builds. |

---

## 3. Recommended Follow-Up Upgrade Sequence
1. **Production priority first:** Plan a dedicated PR to migrate `react-router-dom` `6.x` → `7.x` (enabling v7 future flags cleanly) and `zod` `3.x` → `4.x` (updating `backend/src/validators/*.js`), followed by `nodemailer` `6.x` → `11.x` + `node-cron` `3.x` → `4.x`.
2. **Dev tooling second:** Upgrade `vitest` (`2.x` → latest compatible with Vite `6+`/`7+`) and `jsdom` together in a dedicated test-runner PR.
