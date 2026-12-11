# OathX

OathX is an academic capstone and experimental portfolio project by Ammaar Rehman. It explores device inventory and security hygiene for small nonprofits. This release is for fictional demonstration and evaluation only. OathX helps teams record who is responsible for each device, identify gaps in recorded security controls, and track remediation. Its rules turn saved observations into practical next steps for patching, endpoint protection, backups, and device reviews.

In December 2026, Cyber Ready Clinic awarded Ammaar Rehman **Most Innovative Use of AI** for OathX, his Fall 2026 capstone. [Official Cyber Ready Clinic capstone profile](https://www.cyberreadyclinic.com/practitioner1/capstones/oathx)

[Try the fictional v2 demo](https://ammaarrehman.github.io/asset-security-dashboard/demo/) · [Open the original v1 capstone](https://ammaarrehman.github.io/asset-security-dashboard/) · [Read the original v1 documentation](https://github.com/ammaarrehman/asset-security-dashboard/blob/6ef0136d516979e10841fcbee30ae655b951bbba/README.md) · [Capstone presentation](docs/presentation/README.md)

## Where to try it

| Experience | What you can try |
| --- | --- |
| **Public v2 demo** | A browser-only inventory with device records, findings, and follow-ups. A fresh browser profile starts with 18 fictional devices. Search for **Outreach Laptop 03**, open its record, and change its recorded patch status to see the finding update. Changes stay in that browser profile. First launch can copy a valid v1 inventory into a separate v2 record. The demo has no accounts or backend. |
| **Local authenticated workspace** | An invitation-only, fictional workspace on a separate local origin. Try Admin, Worker, or Viewer access, switch between fictional organizations, and explore device custody, Work, Activity, and Organization Orbit. [Local setup](docs/oathx/local-workspace.md) |
| **Real-account pilot** | A future operational pilot. Hosted security qualification, operational approvals, and release verification are pending. |

OathX evaluates information people record. Its findings describe recorded gaps and unknowns. The published v2.0.0 release does not discover devices, monitor them, scan for vulnerabilities, independently verify controls, or establish compliance.

**Local v2.1 discovery prototype.** In an isolated lab, I tested importing a snapshot of recently learned IPv4 neighbors. An administrator can review an observation and link it to an existing device record or register a new one. This experimental preview runs locally and is unavailable in the public demo and published repository.

## Inside a fictional workspace

These screenshots show the **local authenticated workspace** as an Admin for Avery Literacy, a fictional organization. The public browser-only demo has its own interface and dataset.

![Home showing the coverage ring and recommended next actions](docs/oathx/screenshots/01-OathX-Home.png)

| Devices | Organization | Findings |
| --- | --- | --- |
| [Recorded controls and device custody](docs/oathx/screenshots/02-OathX-Devices.png) | [Orbit showing how devices relate to their record keepers](docs/oathx/screenshots/03-OathX-Organization.png) | [Recorded gaps and recommended next steps](docs/oathx/screenshots/04-OathX-Findings.png) |

## How it works

- **Inventory and findings.** Device records hold entered security and review information, including explicit unknowns. Shared validation applies to editing and CSV import. An invalid row rejects the full import, and CSV export protects formula-like values.
- **Accountability.** In the authenticated workspace, record keepers, custody records, and Work tickets show who is responsible and what has changed. Admin, Worker, and Viewer roles have distinct permissions.
- **Visualizations.** Home’s coverage ring summarizes the recorded state, and Organization Orbit lets you explore relationships between devices and their record keepers.

React, TypeScript, and Vite build the demo and workspace from shared domain rules and separate data adapters. The demo stores fictional records in the browser. The workspace uses Supabase Auth and PostgreSQL, with permissions and organization boundaries enforced by database policies and checked write functions. GitHub Pages serves static files only.

## Run the public demo locally

Use Node.js 24.12 or later.

```sh
npm ci
npm run dev -- --host 127.0.0.1
```

Open the printed Vite URL, normally [http://127.0.0.1:5173/asset-security-dashboard/demo/](http://127.0.0.1:5173/asset-security-dashboard/demo/). Use a fresh browser profile for a fresh fictional inventory. For the authenticated version, follow the [local workspace guide](docs/oathx/local-workspace.md).

```sh
npm run lint
npm test
npm run build
npm run check:bundles
npm run check:v1-archive
npx playwright install chromium
npm run test:e2e
```

The build assembles `dist/pages` with the frozen v1 capstone at the original address and v2 under `demo/`. The separate workspace build is outside the Pages artifact.

## From Asset Security Dashboard to OathX

The original CyberReady Clinic capstone introduced a browser-only device inventory and deterministic rules for recorded hygiene. OathX extends the same ideas to device history, remediation assignments, custody, and a shared workspace. The original build stays at its established URL so presentation links and the QR code still work. The original source, README, and 73-second demonstration remain available through the [v1 source snapshot](https://github.com/ammaarrehman/asset-security-dashboard/tree/6ef0136d516979e10841fcbee30ae655b951bbba) and [presentation kit](docs/presentation/README.md).

## Credits and licensing

Ammaar Rehman developed OathX as a CyberReady Clinic capstone. The project software and associated documentation are available under the [MIT license](LICENSE). Third-party code and fonts retain their own notices, including Lucide icons, Geist and Geist Mono, and IBM Plex in the historical capstone. [Third-party notices](THIRD-PARTY-NOTICES.txt)
