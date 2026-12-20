# bdv-aip-rest — REST API standards (Google AIP)

Use these standards when the user explicitly requests this workflow or names the
skill. Apply the relevant rules to the API task and material the user provides.
For review, cite the applicable AIP for each finding and describe the required or
recommended behavior. If essential API details are missing, identify the gap
before assessing compliance.

- `MUST` / `MUST NOT`: hard requirement. `SHOULD` / `SHOULD NOT`: strong default; deviate
  only with a stated reason. `MAY`: optional.
- Each rule carries its AIP number so it can be cited (`AIP-134`).
- The rule digest below covers the essentials. For rationale, full HTTP/JSON examples,
  and common pitfalls on a topic, read the matching file in `references/`. All
  `references/…` paths are relative to this skill's directory.
- Based on Google's [API Improvement Proposals](https://google.aip.dev/), distilled as of 2026-12-03.
  Use the bundled references first. When the task calls for current or out-of-scope
  guidance, check the relevant upstream AIP if browsing is permitted and available.
  If it is unavailable, state which guidance could not be verified.
- **Out of scope:** concepts used here but defined in other AIPs — etags (154), soft delete
  and `showDeleted` (164), field behavior such as output-only/immutable (203), resource
  `state` enums (216), and batch methods like `:batchGet` (231–235).

## Reference files

| File | Topics | AIPs |
|---|---|---|
| `references/resources-and-names.md` | Resource-oriented design, resource names, HTTP verb/path/body mapping | 121, 122, 127 |
| `references/standard-methods.md` | Get, List, Create, Update, Delete | 131–135 |
| `references/custom-methods.md` | `:verb` methods, stateless methods | 136 |
| `references/fields-and-naming.md` | Standard field names, naming conventions | 148, 190 |
| `references/long-running-ops.md` | Operations, polling, LRO errors | 151 |
| `references/idempotency.md` | `requestId`, retries | 155 |
| `references/list-query.md` | Pagination, filter grammar, ordering, field masks | 158, 160, 132, 161 |
| `references/compat-versioning.md` | Breaking vs. compatible changes, major versions, alpha/beta | 180, 185 |
| `references/errors.md` | Error body, ErrorInfo, code → HTTP status | 193 |

Every topic in those files has: **TL;DR rules · Why · HTTP + JSON example · Common pitfalls.**

## Wire conventions & example domain

Examples use a Bookstore API at `https://bookstore.example.com/v1`:
`publishers/{publisher}` (top-level) own `publishers/{publisher}/books/{book}`.

| Topic | Convention |
|---|---|
| JSON fields & query params | `lowerCamelCase` (`createTime`, `pageSize`, `updateMask`) |
| Collection IDs | plural `camelCase` (`books`, `bookReviews`) |
| Timestamps | RFC 3339 UTC strings |
| Enums | `UPPER_SNAKE_CASE` strings |
| Success status | `200 OK` for all standard methods (Create returns the resource, Delete returns `{}`) |
| Error body | `{"error": {"code": <http>, "message", "status": "<CODE>", "details": [...]}}` |

## Rule digest

**Resources & names (AIP-121, 122)**
- Model the API as resources (nouns) + standard methods; prefer standard over custom methods. (121)
- Every resource MUST support Get, and List unless singleton; one JSON schema across all methods. (121)
- When a management-plane operation completes, resource existence and user-settable values MUST be settled.
  Output-only values unrelated to resource state SHOULD also be settled. (121)
- The protocol MUST be stateless and the hierarchy MUST be acyclic. (121)
- Every resource MUST have `name` = relative resource name (`publishers/penguin/books/dune`); URL = `/v1/` + name. (122)
- Collections MUST be plural `camelCase` American English; IDs SHOULD be lowercase DNS-safe (RFC-1034). (122)
- Responses MUST use canonical names; MUST NOT expose self-links or tuple IDs; `name` MUST NOT mean anything else. (122)
- References to other resources SHOULD hold the other resource's name (`"book": "publishers/p/books/b"`). (122)

**HTTP mapping (AIP-127)**
- Get/List → `GET`, Create → `POST`, Update → `PATCH`, Delete → `DELETE`; custom → `GET`/`POST`; SHOULD NOT use `PUT`.
- Path MUST contain the whole resource name. `GET`/`DELETE` MUST NOT have a body; options go in the query string.
- Create/Update body MUST be the resource; custom-method body SHOULD be the whole request.

**Standard methods (AIP-131–135)**
- Get: `GET /v1/{name}` → bare resource, no wrapper. (131)
- List: `GET /v1/{parent}/books` → `{"books": [...], "nextPageToken": "…"}`; pagination MUST exist from v1; never a bare array. (132)
- Create: `POST /v1/{parent}/books?bookId=…` + resource body → full resource; body `name` ignored; duplicate → `409 ALREADY_EXISTS`. (133)
- Update: `PATCH /v1/{name}?updateMask=…` + resource body → full resource. (134)
  - `updateMask` omitted = update fields present in body; empty SHOULD be a no-op; `*` MUST be supported = full replace.
  - State fields MUST NOT be set via Update (use a custom method); output-only fields ignored.
  - `etag` mismatch → `409 ABORTED` (etag: AIP-154); missing resource MUST → `404` unless `allowMissing=true` (upsert).
- Delete: `DELETE /v1/{name}` → `{}` (or soft-deleted resource / Operation). (135)
  - Missing resource MUST → `404` unless `allowMissing=true` (then a no-op).
  - Children present MUST → `400 FAILED_PRECONDITION` unless `force=true`.
- Permission MUST be checked before existence: `403` even if it doesn't exist. (131, 135, 193)

**Custom methods (AIP-136)**
- Only when CRUD can't express it (state transitions, actions, computations).
- `POST /v1/{name}:verbNoun` (`:archive`); `GET` only for side-effect-free reads.
- Names: verb + noun, `camelCase`, MUST NOT contain prepositions or `Async`, SHOULD NOT reuse standard verbs.
- Stateless: verb + noun after `:` at the scope (`/v1/publishers/p:validateIsbn`).

**Fields & naming (AIP-148, 190)**
- Standard names: `name`, `parent`, `uid` (UUID4), `displayName` (mutable, non-unique label), `title`,
  `givenName`/`familyName` (not first/last), `createTime`, `updateTime`, `deleteTime`, `expireTime`,
  `purgeTime`, `annotations`. Use them only for their defined meaning. (148) `etag` is standard too (154).
- Correct American English; same name for the same concept; no prepositions; avoid vague names (`info`, `instance`). (190)

**Long-running operations (AIP-151)**
- Slow methods SHOULD return an Operation `{"name": "operations/…", "metadata", "done", "response" | "error"}`.
- MUST expose the shared operations collection (`GET /v1/operations/{id}`, list, `:cancel`, delete); no per-feature job APIs.
- `response` MUST be the normal return type; start-up errors → immediate HTTP error; runtime errors → `operation.error`.
- Parallel operation not allowed → `409 ABORTED`.

**Idempotency (AIP-155)**
- Mutations MAY accept optional `requestId` (UUID4); if given it MUST guarantee idempotency; a duplicate SHOULD return the original response.
- `requestId` MUST be on the request, MUST NOT be stored on the resource. Prefer user-specified IDs and etags.

**Pagination (AIP-158)**
- `pageSize` optional: 0/unset → default, over max SHOULD → coerce down, negative MUST → `400 INVALID_ARGUMENT`.
- Empty/absent `nextPageToken` is the only end signal. Continue with a nonempty token, even after an empty page.
- Tokens MUST be opaque, URL-safe, not user-parseable (plain base64 is not enough), and MUST NOT grant access.
- The server MUST honor a changed `pageSize`. Changing other params between pages SHOULD → `400`. `skip` counts items. `totalSize` MAY be an estimate.

**Filtering & ordering (AIP-160, 132)**
- One `filter` string: `AND`, `OR` (**OR binds tighter than AND**), `NOT`/`-`, `= != < > <= >=`, `:` (has, MUST), `.` traversal, `*` wildcard.
- Field on the left; literals: enum names, `true`/`false`, RFC 3339, durations `20s`. Invalid filter SHOULD → `400` (any relaxation MUST be documented).
- `orderBy`: `"rating desc, title"`; ascending by default.

**Field masks (AIP-161)**
- Comma-separated paths relative to the resource (`title,author.country`), never prefixed with the wrapper.
- Repeated fields only as a whole (`tags.0` → `400`); output-only paths ignored on write; read/write consistent.

**Compatibility & versioning (AIP-180, 185)**
- Within `v1`, MUST NOT: remove/rename anything, add required inputs, change types, change resource names or ID format,
  change value formats or defaults, add pagination later, change LRO types, or tighten validation.
- Allowed: new optional fields, response fields, methods, resources, enum values (document that new values can appear).
- Major version in path (`/v1/`); MUST NOT expose minor/patch; pre-release `v1alpha` / `v1beta` (superset of stable).
- Versions MUST NOT depend on each other and MUST coexist during a well-communicated deprecation period.

**Errors (AIP-193)**
- MUST use canonical codes with their HTTP status (full table in `references/errors.md`); never `200` with an error body.
  Most used: `INVALID_ARGUMENT`/`FAILED_PRECONDITION` 400, `UNAUTHENTICATED` 401, `PERMISSION_DENIED` 403,
  `NOT_FOUND` 404, `ABORTED`/`ALREADY_EXISTS` 409, `RESOURCE_EXHAUSTED` 429, `INTERNAL` 500, `UNAVAILABLE` 503.
- Every error MUST include `ErrorInfo {reason, domain, metadata}`: `reason` UPPER_SNAKE ≤ 63 chars, stable;
  `domain` = service name; every dynamic value in `message` MUST also be in `metadata`.
- Same `(reason, domain)` = same error, always. Messages: English, brief, actionable, no secrets, stable once relied on.
- Each detail type at most once (`BadRequest`, `LocalizedMessage`, `Help`…). SHOULD NOT return partial errors.

## Quick tables

**Endpoints (Bookstore)**

| Action | Request | Response |
|---|---|---|
| List | `GET /v1/publishers/{p}/books?filter=&orderBy=&pageSize=&pageToken=` | `{"books": [...], "nextPageToken": "…"}` |
| Get | `GET /v1/publishers/{p}/books/{b}` | Book |
| Create | `POST /v1/publishers/{p}/books?bookId={b}[&requestId=]` + Book | Book (or Operation) |
| Update | `PATCH /v1/publishers/{p}/books/{b}?updateMask=…` + Book (with `etag`) | Book |
| Delete | `DELETE /v1/publishers/{p}/books/{b}[?etag=&allowMissing=true&force=true]` | `{}` |
| Custom | `POST /v1/publishers/{p}/books/{b}:archive` + request | Book |
| LRO | `POST /v1/publishers/{p}:importBooks` → poll `GET /v1/operations/{op}` | Operation |

**Standard request parameters**

| Param | Where | Used by | Meaning |
|---|---|---|---|
| `{resource}Id` | query | Create | Client-chosen ID |
| `updateMask` | query | Update | Fields to change; `*` = replace all |
| `etag` | body (Update) / query (Delete) | Update, Delete, custom | Optimistic concurrency |
| `allowMissing` | query | Update, Delete | Upsert / delete-if-exists |
| `force` | query | Delete | Cascade to children |
| `requestId` | query or body | mutations | Idempotency key |
| `pageSize`, `pageToken` | query | List | Pagination |
| `filter`, `orderBy` | query | List | AIP-160 filter, sort |
| `showDeleted` | query | List | Include soft-deleted |
