# TaskFlow Postman Collection

`taskflow.postman_collection.json` is generated from the OpenAPI spec
(`docs/openapi.json`, itself generated from the `@openapi` JSDoc blocks in
`src/routes/*.ts`) — it is not hand-written, so it can't drift from the
actual API surface. Regenerate it any time a route changes:

```bash
npm run docs:generate
```

## Importing

Postman → Import → select `taskflow.postman_collection.json`. Bruno users:
Bruno can import a Postman v2 collection directly (Import Collection →
Postman Collection).

## Running it

1. Make sure the API is running locally (`npm run dev`, or
   `docker compose up`) — the collection's `baseUrl` variable defaults to
   `http://localhost:3000/api/v1`.
2. Run **Auth → Register a new user**, then **Auth → Login**. Their test
   scripts automatically capture `accessToken`/`refreshToken` into the
   collection's `bearerToken`/`refreshToken` variables — every other
   request already inherits Bearer auth from those variables, so you don't
   need to copy/paste a token anywhere.
3. Everything else (Projects, Tasks, Jobs) chains automatically: creating a
   project captures `projectId`, creating a task captures `taskId`,
   assigning a task captures `notificationJobId` — each used automatically
   by the requests that need them.

You can select the whole collection and hit **Run** (Collection Runner) to
execute it top to bottom in one go; folder order (Auth → Projects → Tasks →
Jobs, with Logout last) and in-folder ordering were chosen deliberately so
this works unattended — e.g. every task mutation happens before the task's
own soft-delete step.

## One real prerequisite: organization membership

This API has **no endpoint to create an organization or add a member to
one** (that's a gap in the underlying app, not something this
documentation effort added). A freshly-registered user has no active
organization, so anything requiring one — creating a project, creating a
task, assigning, etc. — will fail with `403 No active organization on this
session` until that user is added as a member of an organization directly
in the database (there is no API path for it today).

If you're running against a database that already has organizations/members
seeded (e.g. via `prisma studio`, a seed script, or manual SQL), this
collection will just work once you've registered/logged in as a user who
belongs to one.

## The one variable you may need to set by hand: `assigneeId`

The **Assign a task** and **Reassign the task's reporter** requests need
the id of *another* user who's a member of the same organization. Since
there's no endpoint to list or invite org members, this can't be
auto-captured the way `projectId`/`taskId` are. It defaults to a
well-formed placeholder UUID (so requests still pass validation and fail
with a clear "not a member of this organization" error rather than a
generic one) — replace the `assigneeId` collection variable with a real
user id from your seeded data to see these requests fully succeed.

## Variables reference

| Variable | Purpose | Auto-set? |
|---|---|---|
| `baseUrl` | API base URL | No (defaults to `localhost:3000/api/v1`) |
| `bearerToken` | Access token used by every authenticated request | Yes — by Register/Login/Refresh |
| `refreshToken` | For the refresh-token request | Yes — by Register/Login |
| `projectId` | Used by project get/update/delete and task creation | Yes — by Create Project |
| `taskId` | Used by task get/update/status/assign/reassign/delete | Yes — by Create Task |
| `notificationJobId` | Used by `GET /jobs/{id}` | Yes — by Assign Task |
| `assigneeId` | Used by Assign Task and Reassign Reporter | **No — set manually** (see above) |
