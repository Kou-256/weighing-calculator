# Dependency security maintenance

## 2026-11-28 update

- Next.js: 15.5.28 → 15.5.29, a patch release on the existing series.
- Addresses the newly reported advisories [SVG image rejection bypass](https://github.com/advisories/GHSA-7qx7-33qx-rqx2), [Edge runtime cookie exposure](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2), and [forwarded-response injection](https://github.com/advisories/GHSA-pc58-hwjq-p385). This is a dependency update, not evidence that the app was exploitable or compromised.
- `npm audit --json`: zero reported vulnerabilities in the full dependency tree on this date. Tailwind CSS 4 is already present in the current codebase; the development-tool findings in the October entry below are historical, not the current audit result.
- Existing stock schema/localStorage keys, recorded stock-use history, and notebook data remain unchanged. Stock favorites are optional boolean metadata in the existing schema.

## 2026-10-22 update

- Next.js: 15.5.20 → 15.5.28 (stay on the existing major/minor series).
- React / React DOM: 19.1.0 → 19.1.10.
- PostCSS: 8.5.31; its Nano ID and source-map-js dependencies resolve to patched versions.
- sharp: overridden to 0.35.5 so the compatible but vulnerable 0.34.x release is not retained.
- The lockfile is committed; use `npm ci` to reproduce the tested dependency tree.
- Application calculations, localStorage keys/schema, stock records, and UI source are unchanged.

Run `npm audit --omit=dev` for production dependencies and `npm audit` for the full build/development tree. A clean audit only means that the registry reports no known advisories for that dependency tree at that time; it is not a guarantee against all attacks or evidence that a deployment has not been compromised.

### Remaining build-tool advisories

The full audit still reports 7 affected development packages (5 high, 2 moderate), through Tailwind CSS 3's `braces` and `postcss-selector-parser` dependency chains. These are not included in the production-only audit. The suggested Tailwind CSS 4 upgrade is a breaking migration and has not been applied as part of this compatibility-preserving patch update.

- https://github.com/advisories/GHSA-vfj7-8cjw-p6xm
- https://github.com/advisories/GHSA-rj75-hqrm-r3gf

Do not build untrusted source, glob patterns, or styles in the project's build process. The calculator does not accept these as application inputs. Recheck upstream patches and plan the Tailwind migration separately; do not treat development dependencies as universally harmless.

### Scope

This app is Next.js/React, not PHP. PHP CVE-2026-109618 / CVE-2026-109619 are not addressed by installing a PHP runtime here. Hosting-provider internals, credentials, and compromise/incident investigation are outside a dependency audit.

No `npm audit fix --force` or storage migration was used.
