# Run the fictional authenticated workspace locally

Use Node.js 24.12 or later, a local Docker engine, and Supabase CLI 2.122.0. Start from a fresh checkout and use fictional records exclusively. Check that the Docker network and Supabase project named `asset-security-dashboard-v2-local` and `asset-security-dashboard-v2`, respectively, are yours to use and that ports 5173 and 55420–55424 are free. If those defaults are already in use, run the walkthrough in a separate local environment. The launch helper expects the default loopback hostname and ports.

From the repository root, run:

```sh
npm ci
docker network create --driver bridge \
  --opt com.docker.network.bridge.host_binding_ipv4=127.0.0.1 \
  asset-security-dashboard-v2-local
export SUPABASE_TELEMETRY_DISABLED=1
npm run db:start
npm run dev:workspace:local
```

Open the [workspace](http://127.0.0.1:5173/) or [local Mailpit inbox](http://127.0.0.1:55424/). Keep the `127.0.0.1` hostname for email links. The launch helper obtains the local publishable key from Supabase. Use the shared fictional passphrase in [the seed](../../supabase/seed.sql).

| Fictional organization | Admin | Worker | Viewer |
| --- | --- | --- | --- |
| Avery Literacy | `admin-a@example.test` | `worker-a@example.test` | `viewer-a@example.test` |
| Birch Food Project | `admin-b@example.test` | `worker-b@example.test` | `viewer-b@example.test` |

Use `admin-a-peer@example.test` to switch between Avery Admin and Birch Viewer in one session. In Avery, open a device record as Admin, review its finding and linked Work, and explore the Orbit map. Then use a separate browser profile to try the assigned Worker’s view and updates. Admins can invite a new fictional `@example.test` address and complete setup through the local mail inbox.

Stop the dev server with Ctrl+C. Run `supabase stop` from your demo checkout to stop its services and save its local database state. The browser-only Pages demo runs independently of this stack.
