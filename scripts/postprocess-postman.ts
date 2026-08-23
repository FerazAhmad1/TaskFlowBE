import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// openapi-to-postmanv2 produces a structurally-correct collection (URLs,
// methods, bodies, auth scheme) but doesn't wire requests together. This
// script adds what's needed for "import and run without manual edits":
//  - auth (register/login/refresh) auto-captures its token into a
//    collection variable, which every other request already inherits via
//    the collection-level bearer auth the converter set up.
//  - create-project / create-task / assign auto-capture the ids they
//    produce into variables that later requests (get/update/assign/jobs)
//    already reference, so the whole collection can be run top-to-bottom.
//
// One real limitation this can't paper over: this API has no endpoint to
// create an organization or add a member to one, so a freshly registered
// user has no active organization until one is seeded directly in the
// database. That's documented in postman/README.md, not hidden here.

const collectionPath = path.join(__dirname, "../postman/taskflow.postman_collection.json");

interface PostmanItem {
  name: string;
  item?: PostmanItem[];
  request?: {
    url?: { variable?: Array<{ key: string; value: string }> };
    body?: { raw?: string };
    auth?: unknown;
  };
  event?: Array<{ listen: string; script: { type: string; exec: string[] } }>;
}

interface PostmanCollection {
  variable?: Array<{ key: string; value: string; description?: string }>;
  item: PostmanItem[];
}

const collection: PostmanCollection = JSON.parse(readFileSync(collectionPath, "utf-8"));

function walk(items: PostmanItem[]): PostmanItem[] {
  return items.flatMap((it) => (it.item ? walk(it.item) : [it]));
}

const byName = new Map(walk(collection.item).map((it) => [it.name, it]));

function addTestScript(item: PostmanItem | undefined, lines: string[]): void {
  if (!item) return;
  item.event ??= [];
  item.event.push({ listen: "test", script: { type: "text/javascript", exec: lines } });
}

// verifyTaskInActiveOrg (src/middlewares/task-authorization.ts) 404s on a
// soft-deleted task, so within a folder, any request that deletes a
// resource other requests still depend on must run last.
function moveToEnd(folderName: string, itemName: string): void {
  const folder = collection.item.find((it) => it.name === folderName);
  if (!folder?.item) return;
  const index = folder.item.findIndex((it) => it.name === itemName);
  if (index === -1) return;
  const [moved] = folder.item.splice(index, 1);
  folder.item.push(moved!);
}

// Logout sets logoutTimestamp on the user, which authenticate.ts uses to
// invalidate every token issued before that moment (see
// src/middlewares/authenticate.ts). Left inside the Auth folder, it runs
// right after Login/Refresh and kills the bearerToken before
// Projects/Tasks/Jobs ever use it. Pull it out to the very end of the whole
// collection instead — a top-level request, not inside any folder.
function moveToTopLevelEnd(folderName: string, itemName: string): void {
  const folder = collection.item.find((it) => it.name === folderName);
  if (!folder?.item) return;
  const index = folder.item.findIndex((it) => it.name === itemName);
  if (index === -1) return;
  const [moved] = folder.item.splice(index, 1);
  collection.item.push(moved!);
}

function setNoAuth(item: PostmanItem | undefined): void {
  if (!item?.request) return;
  item.request.auth = { type: "noauth" };
}

function replaceBody(item: PostmanItem | undefined, from: string, to: string): void {
  const raw = item?.request?.body?.raw;
  if (raw === undefined) return;
  item!.request!.body!.raw = raw.replace(from, to);
}

function setPathVariable(item: PostmanItem | undefined, key: string, value: string): void {
  const vars = item?.request?.url?.variable;
  if (!vars) return;
  const match = vars.find((v) => v.key === key);
  if (match) match.value = value;
}

const captureTokens = [
  "if ([200, 201].includes(pm.response.code)) {",
  "  const body = pm.response.json();",
  "  if (body.accessToken) pm.collectionVariables.set('bearerToken', body.accessToken);",
  "  if (body.refreshToken) pm.collectionVariables.set('refreshToken', body.refreshToken);",
  "}",
];

// --- Auth: no auth required, auto-capture tokens ---
for (const name of [
  "Register a new user",
  "Log in and receive an access/refresh token pair",
  "Exchange a refresh token for a new token pair",
]) {
  setNoAuth(byName.get(name));
  addTestScript(byName.get(name), captureTokens);
}
replaceBody(byName.get("Exchange a refresh token for a new token pair"), '"string"', '"{{refreshToken}}"');

// --- Projects: capture id, chain into task creation ---
const createProject = byName.get("Create a project in the caller's active organization (admin only)");
addTestScript(createProject, [
  "if (pm.response.code === 201) {",
  "  pm.collectionVariables.set('projectId', pm.response.json().id);",
  "}",
]);
for (const name of [
  "Get a project by id",
  "Update a project (admin only)",
  "Soft-delete a project (admin only)",
]) {
  setPathVariable(byName.get(name), "id", "{{projectId}}");
}

// --- Tasks: use the captured projectId, capture taskId ---
{
  const createTask = byName.get("Create a task in a project");
  const raw = createTask?.request?.body?.raw;
  if (raw) {
    createTask!.request!.body!.raw = raw.replace(/"projectId":\s*"[^"]*"/, '"projectId": "{{projectId}}"');
  }
  addTestScript(createTask, [
    "if (pm.response.code === 201) {",
    "  pm.collectionVariables.set('taskId', pm.response.json().id);",
    "}",
  ]);
}
for (const name of [
  "Get a task by id",
  "Update task details (reporter or org admin)",
  "Update task status/due date (reporter, org admin, or assignee)",
  "Assign a task to an organization member",
  "Reassign the task's reporter (reporter or org admin)",
  "Soft-delete a task (reporter or org admin)",
]) {
  setPathVariable(byName.get(name), "id", "{{taskId}}");
}

// --- Assign: use a variable for the assignee (see postman/README.md — no
// endpoint exists in this API to add an org member, so this id must be
// supplied manually), capture the resulting notification job id ---
{
  const assign = byName.get("Assign a task to an organization member");
  const raw = assign?.request?.body?.raw;
  if (raw) {
    assign!.request!.body!.raw = raw.replace(/"assigneeId":\s*"[^"]*"/, '"assigneeId": "{{assigneeId}}"');
  }
  addTestScript(assign, [
    "if (pm.response.code === 200) {",
    "  const jobId = pm.response.json().notificationJobId;",
    "  if (jobId) pm.collectionVariables.set('notificationJobId', jobId);",
    "}",
  ]);
}
// --- Reassign reporter: reuses the same test assignee variable (this API
// has no endpoint to list/create other org members to pick a "real" one) ---
{
  const reassign = byName.get("Reassign the task's reporter (reporter or org admin)");
  const raw = reassign?.request?.body?.raw;
  if (raw) {
    reassign!.request!.body!.raw = raw.replace(/"reporterId":\s*"[^"]*"/, '"reporterId": "{{assigneeId}}"');
  }
}

setPathVariable(
  byName.get("Get the status of a background notification job (e.g. an assignment email)"),
  "id",
  "{{notificationJobId}}",
);

// Top-level folder order must match the actual dependency chain for a
// sequential run (Postman Collection Runner / newman) to work unattended:
// Auth establishes bearerToken first, then Projects/Tasks/Jobs consume it
// and each other's captured ids in turn.
const folderOrder = ["Auth", "Projects", "Tasks", "Jobs"];
collection.item.sort((a, b) => folderOrder.indexOf(a.name) - folderOrder.indexOf(b.name));

// Soft-delete-task runs before Update status/Assign/Reassign otherwise
// (converter orders by path, not by safe execution order) — those would
// 404 against an already-deleted task in a top-to-bottom run.
moveToEnd("Tasks", "Soft-delete a task (reporter or org admin)");
moveToTopLevelEnd("Auth", "Log out the current user (invalidates existing access tokens)");

collection.variable = [
  { key: "baseUrl", value: "http://localhost:3000/api/v1" },
  { key: "bearerToken", value: "" },
  { key: "refreshToken", value: "" },
  { key: "projectId", value: "" },
  { key: "taskId", value: "" },
  { key: "notificationJobId", value: "" },
  {
    key: "assigneeId",
    value: "550e8400-e29b-41d4-a716-446655440000",
    description:
      "Placeholder — replace with a real user id who is a member of your active " +
      "organization (see postman/README.md). The placeholder is a well-formed " +
      "UUID so the request still passes validation and fails with a clear " +
      "'not a member of this organization' error rather than a generic one.",
  },
];

writeFileSync(collectionPath, JSON.stringify(collection, null, 2) + "\n");
console.log(`Post-processed ${collectionPath}`);
