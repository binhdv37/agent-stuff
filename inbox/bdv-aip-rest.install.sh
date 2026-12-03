#!/bin/sh
# bdv-aip-rest — self-extracting bundle of the Claude Code skill 'bdv-aip-rest'.
#
# Usage:  sh bdv-aip-rest.install.sh [--force]
#   Extracts into ./bdv-aip-rest/ next to this file. Refuses to overwrite an
#   existing ./bdv-aip-rest/ unless --force is given. Writes nothing else.
#   Afterwards it verifies every file against the SHA-256 list below.
#
# Files:
#   bdv-aip-rest/SKILL.md
#   bdv-aip-rest/references/compat-versioning.md
#   bdv-aip-rest/references/custom-methods.md
#   bdv-aip-rest/references/errors.md
#   bdv-aip-rest/references/fields-and-naming.md
#   bdv-aip-rest/references/idempotency.md
#   bdv-aip-rest/references/list-query.md
#   bdv-aip-rest/references/long-running-ops.md
#   bdv-aip-rest/references/resources-and-names.md
#   bdv-aip-rest/references/standard-methods.md
#
# Plain POSIX sh; works with dash (Ubuntu) and bash/zsh (macOS).
# Each file is a quoted heredoc: its content is written verbatim, nothing is executed.

set -eu
cd "$(dirname "$0")"
DEST="bdv-aip-rest"
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    *) echo "Unknown option: $arg (only --force is supported)" >&2; exit 2 ;;
  esac
done
if [ -e "$DEST" ] && [ "$FORCE" -ne 1 ]; then
  echo "$(pwd)/$DEST already exists. Re-run with --force to overwrite." >&2
  exit 1
fi

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d" " -f1
  else shasum -a 256 "$1" | cut -d" " -f1; fi
}

mkdir -p "$DEST" "$DEST/references"

# ----- SKILL.md -----
cat > "$DEST/SKILL.md" <<'BDV_AIP_REST_EOF'
---
name: bdv-aip-rest
description: HTTP/REST + JSON API design standards distilled from Google's API Improvement Proposals (AIP-121–193) — resource names, standard and custom methods, pagination, filtering, field masks, long-running operations, idempotency, compatibility, versioning, and errors. Reference content only; apply it to whatever task the user asks (design, review, refactor, document).
argument-hint: "<task, e.g. design an API for X / review openapi.yaml>"
disable-model-invocation: true
---

# bdv-aip-rest — REST API standards (Google AIP)

This skill is a **body of standards**, not a procedure. Apply it to whatever the
user asked for alongside the invocation — designing an API, reviewing a spec or
handler code, writing docs, answering a question — in whatever form fits that task.

- `MUST` / `MUST NOT`: hard requirement. `SHOULD` / `SHOULD NOT`: strong default; deviate
  only with a stated reason. `MAY`: optional.
- Each rule carries its AIP number so it can be cited (`AIP-134`).
- The rule digest below covers the essentials. For rationale, full HTTP/JSON examples,
  and common pitfalls on a topic, read the matching file in `references/`. All
  `references/…` paths are relative to this skill's directory.
- Distilled from aip.dev as of 2026-12-03. AIPs evolve; re-check against the source when in doubt.
- **Out of scope:** concepts used here but defined in other AIPs — etags (154), soft delete
  and `showDeleted` (164), field behavior such as output-only/immutable (203), resource
  `state` enums (216), batch methods like `:batchGet` (231–235). Consult those AIPs directly.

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
- Writes MUST be strongly consistent; protocol MUST be stateless; hierarchy MUST be acyclic. (121)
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
- List: `GET /v1/{parent}/books` → `{"books": [...], "nextPageToken"}`; pagination MUST exist from v1; never a bare array. (132)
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
- `pageSize` optional: 0/unset → default, over max → coerce down, negative → `400 INVALID_ARGUMENT`.
- Empty/absent `nextPageToken` is the ONLY end signal; short pages are allowed mid-stream.
- Tokens MUST be opaque, URL-safe, not user-parseable (plain base64 is not enough), and MUST NOT grant access.
- Changing other params between pages SHOULD → `400`. `skip` counts items. `totalSize` MAY be an estimate.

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
| List | `GET /v1/publishers/{p}/books?filter=&orderBy=&pageSize=&pageToken=` | `{"books": [...], "nextPageToken"}` |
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
BDV_AIP_REST_EOF

# ----- references/compat-versioning.md -----
cat > "$DEST/references/compat-versioning.md" <<'BDV_AIP_REST_EOF'
# Backwards compatibility & versioning

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

Contents: Backwards compatibility — AIP-180 · Versioning — AIP-185

---

## Backwards compatibility — AIP-180

### TL;DR Rules
Within a major version (`v1`), existing clients **MUST** keep working, at the
source, wire, and **semantic** levels.

**Allowed (additive)**
- New resources, methods, optional request fields, response fields, and enum values. New request fields **MUST** default to the old behaviour when omitted.
- New enum values: take care with enums clients *receive*, and document that new values may appear.

**Breaking (MUST NOT within a version)**
- Removing or renaming a field, method, path, query parameter, or enum value. Add the new one and keep the old one.
- Adding a **required** request field or parameter.
- Changing a field's type (e.g. `"rating": 5` → `"rating": "5"`), or moving it in or out of a one-of-several group.
- Changing a resource's `name` or the set of valid names (ID format, length, charset).
- Changing a value's format (IPv4 → IPv6, timestamp precision, ID algorithm), even for output-only fields.
- Changing default values, or whether defaults are serialized.
- Adding pagination to a method that didn't have it.
- Changing the result or metadata type of a long-running operation.
- Other behaviour changes that reasonable clients depend on, even if undocumented.
- **SHOULD** avoid raising max string lengths for inputs (downstream storage may break).

### Why
Clients upgrade slowly or never. In Google's model `v1` changes in place with no
minor versions, so the only safe changes are those an old client cannot notice.

### HTTP + JSON Example
**Compatible.** Add an optional `language` field. Old clients ignore it in
responses and the server defaults it on create:

```http
POST /v1/publishers/penguin/books?bookId=dune
{"title": "Dune", "author": "Frank Herbert"}
```
```json
{"name": "publishers/penguin/books/dune", "title": "Dune", "author": "Frank Herbert", "language": "en"}
```

**Breaking.** Rename `author` → `authors` (array) in `v1`:
```json
// before                                  // after — old clients now read author = undefined
{"author": "Frank Herbert"}                {"authors": ["Frank Herbert"]}
```
Compatible alternative: add `authors` alongside `author`, keep both populated,
and mark `author` deprecated until `v2`.

### Common Pitfalls
- **"It's only an output field, so changing its format is fine."** Clients parse output fields too. Format changes need a new version.
- **Tightening validation** (e.g. `bookId` max length from 63 to 32) in place. Requests that used to succeed now fail. That is a breaking change.

---

## Versioning — AIP-185

### TL;DR Rules
- Every API **MUST** have a **major version** as the first path segment: `/v1/...`.
- APIs **MUST NOT** expose minor or patch versions (`/v1.2/`, `/v1.4.2/`). Compatible changes ship in place in `v1`.
- Pre-release stability **MUST** be appended: `v1alpha`, `v1beta` (channel-based, recommended). The stable channel has no suffix. Beta ⊇ stable, alpha ⊇ beta in functionality.
- Release-based alternative: `v1alpha5`, `v1beta2`. Older pre-releases **SHOULD** be shut down once the feature is stable.
- A new major version **MUST NOT** depend on the previous one. Multiple major versions **MUST** be able to run side by side during migration.
- An old version **MUST** go through a reasonable, well-communicated deprecation period before shutdown.
- Features **MUST NOT** arrive already deprecated (deprecated alpha features don't graduate to beta).
- Resource names don't include the version, so `publishers/penguin` is the same resource in `v1` and `v2`.

### Why
A single major version in the path shows clearly when a breaking change happens,
while everything else improves in place without forcing migrations. Pre-release
channels let you iterate in public without breaking stable clients.

### HTTP + JSON Example
```http
GET /v1/publishers/penguin/books/dune          stable
GET /v1beta/publishers/penguin/books/dune      beta: may include extra fields, e.g. "audiobookUri"
GET /v2/publishers/penguin/books/dune          next major: breaking redesign
```
```json
// v1beta response: superset of v1
{
  "name": "publishers/penguin/books/dune",
  "title": "Dune",
  "audiobookUri": "https://cdn.bookstore.example.com/audio/dune.m4b"
}
```

> AIP-185 also describes **interface-based versioning**, where clients pin a dated
> version through a header or query parameter (stable versions look like
> `2025-09-04`, previews like `2025-03-01-preview`). Use it only if you need
> per-client pinning. Path-based `v1` is the common default.

### Common Pitfalls
- **Semver in the URL** (`/v1.3/`). Clients then have to change URLs for compatible changes. Keep `/v1/` and only bump for breaking changes.
- **`v2` built on top of `v1`** (v2 handlers calling v1 endpoints, or sharing v1 response types). Then v1 can never be removed. Keep v2 independent, sharing only the underlying data.
BDV_AIP_REST_EOF

# ----- references/custom-methods.md -----
cat > "$DEST/references/custom-methods.md" <<'BDV_AIP_REST_EOF'
# Custom methods

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

---

## Custom methods — AIP-136

### TL;DR Rules
- Use custom methods **only** when the action cannot be expressed as a standard method (state transitions, actions with side effects, computations).
- URI form: `POST /v1/{name}:verb`. A `:` **MUST** separate the resource from the verb. The verb **MUST** be `camelCase` (`:archive`, `:batchGet`, `:translateText`).
- HTTP verb **MUST** be `GET` (read-only retrieval) or `POST` (side effects or mutations). `POST` **MAY** be used for reads when the input is too large for a URL.
- Names **SHOULD** be verb + noun. They **MUST NOT** contain prepositions (`For`, `With`, `By`). They **SHOULD NOT** reuse standard verbs (`get`, `list`, `create`, `update`, `delete`). They **MUST NOT** contain `Async`.
- The `POST` body **SHOULD** be the whole request object.
- Methods **MUST** act on a resource if they can. Otherwise on a collection (`.../books:verb`). Stateless methods put the verb and noun after `:` at the scope (`/v1/publishers/penguin:validateIsbn`, not `.../isbns:validate`). Stateless methods that are billed **MUST** use `POST`.
- When operating on one resource, the response **MAY** be the resource itself.

### Why
The `:verb` suffix makes it obvious that this is an action and not a sub-collection
(`/books/dune/archive` would look like a resource named `archive`). Limiting
verbs to `GET`/`POST` keeps HTTP semantics honest: `GET` must have no side effects.

### HTTP + JSON Example
Archive a book (a state transition):

```http
POST /v1/publishers/penguin/books/dune:archive
Content-Type: application/json

{"etag": "W/\"0a1b2c\""}
```
```http
HTTP/1.1 200 OK

{
  "name": "publishers/penguin/books/dune",
  "title": "Dune",
  "state": "ARCHIVED",
  "etag": "W/\"7d6c5b\"",
  "updateTime": "2026-12-03T11:00:00Z"
}
```

Stateless validation in the scope of a publisher:
```http
POST /v1/publishers/penguin:validateIsbn
Content-Type: application/json

{"isbn": "978-0441172719"}
```
```http
HTTP/1.1 200 OK

{"valid": true, "normalizedIsbn": "9780441172719"}
```

### Common Pitfalls
- **Custom methods for simple field edits** (`POST .../books/dune:setRating`). If the field is user-settable, use `PATCH ...?updateMask=rating`.
- **Slash-style actions or prepositions** (`POST .../books/dune/archive`, `:archiveForUser`, `GET .../books:listByAuthor`). Use `:archive`, and for "by author" use `GET .../books?filter=author="..."`.
BDV_AIP_REST_EOF

# ----- references/errors.md -----
cat > "$DEST/references/errors.md" <<'BDV_AIP_REST_EOF'
# Errors

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

---

## Errors — AIP-193

### TL;DR Rules
- Errors **MUST** use the canonical error codes, mapped to HTTP status (see table below). Never return `200` with an error body.
- The JSON body **MUST** follow this shape:
  ```json
  {"error": {"code": <http status>, "message": "...", "status": "<CANONICAL_CODE>", "details": [ ... ]}}
  ```
- Every error **MUST** include an **ErrorInfo** detail with:
  - `reason`: `UPPER_SNAKE_CASE`, ≤ 63 chars, matching `[A-Z][A-Z0-9_]+[A-Z0-9]`. A stable, machine-readable identifier.
  - `domain`: a globally unique value, usually the service name (`bookstore.example.com`).
  - `metadata`: keys ≤ 64 chars matching `[a-z][a-zA-Z0-9-_]+` (e.g. `lowerCamelCase`), holding the dynamic values. Every variable value in `message` **MUST** also be in `metadata`. Once a key has been returned it **MUST** keep being returned.
- The same `(reason, domain)` **MUST** always mean the same error. Different errors **MUST NOT** share a pair.
- `message` **SHOULD** be English, brief, actionable, and written for someone who doesn't know your API. It **MUST NOT** leak sensitive data. Once clients may depend on it, it **MUST** stay stable. Add details instead of rewording.
- Each detail type **MUST** appear at most once (one `BadRequest`, one `LocalizedMessage`, …). Use `LocalizedMessage` for user-facing text and `Help` (links, plain text, absolute URLs) for docs.
- Permission **MUST** be checked before existence: `403` even if the resource doesn't exist. Missing parent with access → `404`.
- APIs **SHOULD NOT** return partial errors. If partial failure is needed, use a long-running operation and report the failures in its metadata.

**Canonical code → HTTP status**

| `status` | HTTP | Use when |
|---|---|---|
| `INVALID_ARGUMENT` | 400 | Malformed input, bad filter, negative `pageSize` |
| `FAILED_PRECONDITION` | 400 | System not in the required state (delete parent with children) |
| `OUT_OF_RANGE` | 400 | Value valid but past a limit (e.g. reading past end) |
| `UNAUTHENTICATED` | 401 | Missing or invalid credentials |
| `PERMISSION_DENIED` | 403 | Authenticated but not allowed |
| `NOT_FOUND` | 404 | Resource doesn't exist (and caller may know that) |
| `ABORTED` | 409 | Concurrency conflict: etag mismatch, parallel operation |
| `ALREADY_EXISTS` | 409 | Create with an existing ID |
| `RESOURCE_EXHAUSTED` | 429 | Quota or rate limit |
| `CANCELLED` | 499 | Client cancelled |
| `INTERNAL` | 500 | Server bug |
| `UNKNOWN` | 500 | Unknown server error (e.g. an error from another address space) |
| `DATA_LOSS` | 500 | Unrecoverable data loss or corruption |
| `UNIMPLEMENTED` | 501 | Method not supported |
| `UNAVAILABLE` | 503 | Transient. Safe to retry with backoff |
| `DEADLINE_EXCEEDED` | 504 | Server-side timeout |

### Why
HTTP status alone is too coarse: `400` covers dozens of situations. A stable
`reason` + `domain` lets clients branch reliably, while `message` and
`LocalizedMessage` stay free for humans. Requiring dynamic values in `metadata`
stops clients from parsing message strings with regexes.

### HTTP + JSON Example
Creating a book with an invalid ISBN:

```http
POST /v1/publishers/penguin/books?bookId=dune
Content-Type: application/json

{"title": "Dune", "isbn": "123"}
```
```http
HTTP/1.1 400 Bad Request
Content-Type: application/json

{
  "error": {
    "code": 400,
    "message": "ISBN \"123\" is not a valid ISBN-13. Provide a 13-digit ISBN, e.g. 978-0441172719.",
    "status": "INVALID_ARGUMENT",
    "details": [
      {
        "@type": "type.googleapis.com/google.rpc.ErrorInfo",
        "reason": "INVALID_ISBN",
        "domain": "bookstore.example.com",
        "metadata": {
          "isbn": "123",
          "book": "publishers/penguin/books/dune"
        }
      },
      {
        "@type": "type.googleapis.com/google.rpc.BadRequest",
        "fieldViolations": [
          {"field": "isbn", "description": "Must be 13 digits (hyphens allowed)."}
        ]
      },
      {
        "@type": "type.googleapis.com/google.rpc.Help",
        "links": [
          {"description": "ISBN format requirements", "url": "https://bookstore.example.com/docs/errors#INVALID_ISBN"}
        ]
      }
    ]
  }
}
```
(The `@type` strings identify the standard detail payloads. Keep them as written
so generic clients and libraries can recognise them.)

### Common Pitfalls
- **Clients matching on `message` text**, or servers putting dynamic values only in `message`. Branch on `reason` + `domain`, and put every variable in `metadata`.
- **`500` for client mistakes, or `400` for everything.** A wrong code breaks retry logic: clients retry `503`/`429` and must not retry `400`. Choose from the table above.
BDV_AIP_REST_EOF

# ----- references/fields-and-naming.md -----
cat > "$DEST/references/fields-and-naming.md" <<'BDV_AIP_REST_EOF'
# Standard fields & naming

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

---

## Standard fields & naming — AIP-148, AIP-190

### TL;DR Rules
**Standard fields (AIP-148).** Use these names, with these meanings only:

| Field | Type (JSON) | Rule |
|---|---|---|
| `name` | string | **MUST** exist on every resource. Its resource name. **SHOULD** be the first field. |
| `parent` | string | Name of the parent collection owner (request parameter for List and Create). |
| `uid` | string (UUID4) | Optional system-generated unique ID. If present **MUST** be a UUID4. |
| `displayName` | string | Mutable, user-settable label. **SHOULD NOT** need to be unique. |
| `title` | string | The official name of an entity (e.g. a book's title). |
| `givenName` / `familyName` | string | **MUST** be used instead of `firstName` / `lastName`. |
| `createTime` | RFC 3339 | Output-only. When the resource was created. |
| `updateTime` | RFC 3339 | Output-only. **MUST** change on every user-made change. |
| `deleteTime` | RFC 3339 | Output-only. Set when soft-deleted, empty otherwise. |
| `expireTime` | RFC 3339 | Resource **MUST NOT** expire before this time. |
| `purgeTime` | RFC 3339 | Soft-deleted resource **MUST NOT** be purged before this time. |
| `etag` | string | Optimistic-concurrency token. Defined in AIP-154, not AIP-148; usage in `references/standard-methods.md` (*Update*, *Delete*). |
| `annotations` | map<string,string> | Free-form client metadata. Keys **SHOULD** be dot-namespaced (`acme.com/owner`). |

**Naming (AIP-190).**
- Names **SHOULD** be correct American English (`color`, not `colour`; `license`, not `licence`). Commonly accepted short forms **MAY** be used (`API`).
- JSON fields: `lowerCamelCase`. Collections: plural `camelCase`. Custom verbs: `camelCase` verb + noun. Enum values: `UPPER_SNAKE_CASE`.
- Use familiar terms (`delete`, not `erase`). Use the **same name for the same concept** everywhere, and different names for different concepts.
- Avoid overly general names (`instance`, `info`, `service`) that leave readers asking "of what?".
- Names **SHOULD NOT** contain prepositions (`booksForAuthor`, `listWithFilter`).
- Names that clash with programming-language keywords (`class`, `import`, `default`) **MAY** be used, but sparingly.

### Why
Shared names mean shared tooling. Every client already knows `createTime` is
output-only and sortable, and `etag` enables conditional writes. Consistent
naming makes a large API feel like one product instead of many teams' guesses.

### HTTP + JSON Example
```http
GET /v1/publishers/penguin
```
```json
{
  "name": "publishers/penguin",
  "uid": "b6d3a2f0-0b1e-4e4c-9b55-6a4c2d0e7f11",
  "displayName": "Penguin Books",
  "annotations": {"bookstore.example.com/region": "emea"},
  "etag": "W/\"55aa01\"",
  "createTime": "2026-01-10T08:00:00Z",
  "updateTime": "2026-03-02T14:21:07Z"
}
```

### Common Pitfalls
- **Inventing synonyms**: `createdAt`, `created_on`, `lastModified`, `title` for a non-unique label. Use `createTime`, `updateTime`, `displayName`.
- **Using `name` for a human label** (`"name": "Penguin Books"`). `name` is always the resource name. The label is `displayName`.
BDV_AIP_REST_EOF

# ----- references/idempotency.md -----
cat > "$DEST/references/idempotency.md" <<'BDV_AIP_REST_EOF'
# Idempotency & retries

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

---

## Idempotency & retries — AIP-155

### TL;DR Rules
- Mutating requests **MAY** accept an optional `requestId` (as a query parameter, or in the body for custom methods).
- If provided, `requestId` **MUST** guarantee idempotency: a duplicate request **SHOULD** return the response of the original successful request, not perform the work again.
- `requestId` **MUST** be a field of the request, **MUST NOT** be a field on the resource itself, and **SHOULD** be optional.
- Request IDs **SHOULD** accept UUIDs (UUID4 recommended) and **MAY** accept only UUIDs. The format and the retention window **MUST** be documented.
- If the original response can no longer be reproduced (e.g. the resource has since changed), the server **MAY** return the current state instead.
- Prefer user-specified IDs on Create (`references/standard-methods.md` (*Create*)) and etags on Update (`references/standard-methods.md` (*Update*)). They give idempotency and safety without extra machinery.

### Why
Networks fail after the server commits but before the client hears back. Without
a request ID, a retried `POST` creates a duplicate book or charges twice. With
one, retries are always safe.

### HTTP + JSON Example
```http
POST /v1/publishers/penguin/books?requestId=5b2f8c8e-3a40-4c1e-9e4a-2b7d0d1f9a63
Content-Type: application/json

{"title": "The Hobbit", "author": "J.R.R. Tolkien"}
```
```http
HTTP/1.1 200 OK

{"name": "publishers/penguin/books/b-80123", "title": "The Hobbit", "createTime": "2026-12-03T13:00:00Z", ...}
```

The client times out and retries with the **same** `requestId`:
```http
POST /v1/publishers/penguin/books?requestId=5b2f8c8e-3a40-4c1e-9e4a-2b7d0d1f9a63
```
```http
HTTP/1.1 200 OK

{"name": "publishers/penguin/books/b-80123", ...}      ← same book, no duplicate
```

### Common Pitfalls
- **Generating a new `requestId` per retry attempt.** Generate it once per logical operation and reuse it on every retry.
- **Putting `requestId` on the resource** (`{"title": ..., "requestId": ...}` persisted on the book). It is per-request transport metadata, not resource data.
BDV_AIP_REST_EOF

# ----- references/list-query.md -----
cat > "$DEST/references/list-query.md" <<'BDV_AIP_REST_EOF'
# Pagination, filtering, ordering & field masks

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

Contents: Pagination — AIP-158 · Filtering & ordering — AIP-160, AIP-132 · Field masks & partial updates — AIP-161

---

## Pagination — AIP-158

### TL;DR Rules
- Collection methods **MUST** be paginated **from the first release**. Adding pagination later is breaking.
- Request: `pageSize` (optional int) and `pageToken` (optional string). Neither may be required.
  - `pageSize` unset or `0` → server default (**SHOULD** be documented), not an error.
  - `pageSize` above the max → **SHOULD** be lowered to the max.
  - `pageSize` negative → **MUST** return `400 INVALID_ARGUMENT`.
  - The server **MAY** return fewer items than asked, even zero, while still returning `nextPageToken`. A short page does not mean the end.
- Response: `nextPageToken`. If it is empty or missing, that is the last page. **This is the only end-of-list signal.**
- If other parameters (`filter`, `orderBy`, …) change between pages, the server **SHOULD** return `400 INVALID_ARGUMENT`. A changed `pageSize` **MUST** be honoured.
- Page tokens **MUST** be opaque and URL-safe, and **MUST NOT** be user-parseable. Base64 of plain JSON is not opaque enough.
- Page tokens **MUST NOT** grant access. Authorization runs on every page.
- Tokens **MAY** expire (≈3 days is typical).
- `skip` **MAY** be offered. It counts **items**, not pages.
- `totalSize` **MAY** be returned, and **MAY** be an estimate.

### Why
Cursor tokens let the server change its storage or indexing without breaking
clients, and they stay stable when data changes between pages. Offsets that
clients compute do neither. Opaque tokens prevent clients from depending on
internal details.

### HTTP + JSON Example
```http
GET /v1/publishers/penguin/books?pageSize=2&orderBy=title
```
```json
{
  "books": [
    {"name": "publishers/penguin/books/anna-karenina", "title": "Anna Karenina"},
    {"name": "publishers/penguin/books/beloved", "title": "Beloved"}
  ],
  "nextPageToken": "Q2dzSUFSRDNiOThhS2c"
}
```

Next page (same `orderBy`, new token):
```http
GET /v1/publishers/penguin/books?pageSize=2&orderBy=title&pageToken=Q2dzSUFSRDNiOThhS2c
```

Last page: no `nextPageToken`:
```json
{
  "books": [{"name": "publishers/penguin/books/war-and-peace", "title": "War and Peace"}]
}
```

### Common Pitfalls
- **Stopping when `books.length < pageSize`.** Servers may return short or even empty pages mid-stream. Loop until `nextPageToken` is empty.
- **Readable cursors** (`pageToken=offset:40` or base64 of `{"offset":40}`). Clients will parse and fake them, and the format is then frozen forever. Encrypt or sign tokens.

---

## Filtering & ordering — AIP-160, AIP-132

### TL;DR Rules
**Filtering (AIP-160)**
- List methods **MAY** accept one string `filter` parameter that uses the AIP-160 syntax.
- Logical operators **SHOULD** be `AND`, `OR`. Note: **`OR` binds tighter than `AND`**, so `a AND b OR c` = `a AND (b OR c)`. Docs **SHOULD** show explicit parentheses.
- Negation **SHOULD** be supported. If it is, both `NOT a` and `-a` **MUST** work.
- Comparisons **SHOULD** be `=`, `!=`, `<`, `>`, `<=`, `>=` for strings, numbers, timestamps, and durations. They **SHOULD NOT** apply to booleans or enums (just `=`/`!=`). The field **MUST** be on the left.
- The has operator `:` **MUST** be supported: `tags:"classic"` (array contains), `annotations:owner` (map has key), `isbn:*` (field present).
- `.` traverses nested fields (`author.country = "FR"`). It **MUST NOT** index into arrays (`tags.0` is invalid).
- String `=` **SHOULD** support `*` wildcards (`title = "Harry*"`).
- Literal types: enums as their name (case-sensitive), booleans `true`/`false`, timestamps RFC 3339, durations like `20s`.
- Invalid filters (unknown field, wrong type, bad enum value) **SHOULD** return `400 INVALID_ARGUMENT`. Any relaxation **MUST** be documented.
- Extra functions use `fn(args)` syntax and **MUST** be documented.

**Ordering (AIP-132)**
- Sorting **SHOULD** use one `orderBy` string: a comma-separated field list, each optionally followed by ` desc` (`"rating desc, title"`).
- Default direction is ascending. Natural ordering applies (numbers numerically, strings lexically). Anything else **MUST** be documented.

### Why
A single shared grammar beats dozens of ad-hoc parameters (`?author=`, `?minRating=`,
`?genreIn=`). It covers combinations naturally, clients learn it once, and new
filterable fields don't need new parameters.

### HTTP + JSON Example
Readable form (it must be URL-encoded on the wire):

```
GET /v1/publishers/penguin/books
    ?filter=genre = "FICTION" AND rating >= 4 AND createTime > "2026-01-01T00:00:00Z"
    &orderBy=rating desc, title
    &pageSize=10
```

Encoded:
```http
GET /v1/publishers/penguin/books?filter=genre%20%3D%20%22FICTION%22%20AND%20rating%20%3E%3D%204%20AND%20createTime%20%3E%20%222026-01-01T00%3A00%3A00Z%22&orderBy=rating%20desc%2C%20title&pageSize=10
```
```http
HTTP/1.1 200 OK

{
  "books": [
    {"name": "publishers/penguin/books/les-miserables", "title": "Les Misérables", "rating": 5, "genre": "FICTION"},
    {"name": "publishers/penguin/books/dune", "title": "Dune", "rating": 4, "genre": "FICTION"}
  ]
}
```

Bad filter:
```http
GET /v1/publishers/penguin/books?filter=colour%20%3D%20%22red%22
```
```http
HTTP/1.1 400 Bad Request

{"error": {"code": 400, "status": "INVALID_ARGUMENT",
  "message": "Invalid filter: field \"colour\" does not exist on Book."}}
```

### Common Pitfalls
- **Assuming SQL precedence.** `genre = "FICTION" AND rating = 5 OR rating = 4` means `genre = "FICTION" AND (rating = 5 OR rating = 4)`, which is the reverse of SQL. Always use parentheses in docs and client code.
- **Silently ignoring unknown fields or bad values.** A typo then returns *everything*, which can be expensive and misleading. Return `400` with a clear message.

---

## Field masks & partial updates — AIP-161

### TL;DR Rules
- A field mask is a comma-separated list of field paths, **relative to the resource** (`title,rating`, not `book.title`).
- Nested fields use `.` (`author.country`). A mask **MUST** allow selecting either a whole field or individual sub-fields.
- Array fields **MUST** be addressable only as a whole (`tags`). Indexing (`tags.0`) **MUST** return `400 INVALID_ARGUMENT`.
- Output-only fields in a mask (`createTime`) **MUST** be ignored on write, so the same mask can be used for reading and writing.
- Read/write consistency **MUST** hold: writing data and then reading with the same mask returns the same data, and writing back what you read with the same mask is a no-op.
- On write, a mask path that cannot exist **SHOULD** return `400 INVALID_ARGUMENT`. On read it **MAY** be ignored.
- Map entries **MAY** be addressed as `annotations.key` (use backticks for keys with special characters).
- `*` = all fields (full replacement on update, see `references/standard-methods.md` (*Update*)).

### Why
JSON alone can't tell "leave unchanged" apart from "clear this field". The mask
says which fields the client means to change, so new fields added to the resource
later are never touched by old clients.

### HTTP + JSON Example
Clear the `isbn` and set a nested field, leaving everything else alone:

```http
PATCH /v1/publishers/penguin/books/dune?updateMask=isbn,author.country
Content-Type: application/json

{
  "author": {"country": "US"}
}
```
```http
HTTP/1.1 200 OK

{
  "name": "publishers/penguin/books/dune",
  "title": "Dune",
  "author": {"displayName": "Frank Herbert", "country": "US"},
  "rating": 4,
  "updateTime": "2026-12-03T14:10:00Z"
}
```
`isbn` is in the mask but not in the body, so it is cleared (and, being empty, is omitted from the JSON response). `author.displayName`
is not in the mask, so it is kept even though the body's `author` object left it out.

### Common Pitfalls
- **Prefixing paths with the request wrapper** (`updateMask=book.title`). Paths are relative to the resource: `updateMask=title`.
- **Using `*` from clients by default.** `*` wipes any field the client doesn't know about, which brings back the `PUT` problem. Send explicit masks.
BDV_AIP_REST_EOF

# ----- references/long-running-ops.md -----
cat > "$DEST/references/long-running-ops.md" <<'BDV_AIP_REST_EOF'
# Long-running operations

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

---

## Long-running operations — AIP-151

### TL;DR Rules
- Methods that may take a long time **SHOULD** return an **Operation** immediately instead of the final result.
- APIs that return operations **MUST** expose the standard operations collection (`GET /v1/operations/{id}`, `GET /v1/operations`, `POST /v1/operations/{id}:cancel`, `DELETE /v1/operations/{id}`). Do not invent your own job/task resource for this.
- The operation's eventual `response` **MUST** be the type the method would normally return (a Create returns the `Book`). `metadata` carries progress. Both types **MUST** be documented. Changing either later is a breaking change.
- Errors that prevent the operation from **starting** **MUST** be returned as a normal HTTP error. Errors **during** execution **MUST** go in the operation's `error` field.
- While a create or delete is in progress, the resource **SHOULD** still appear in Get and List, with a `state` showing it isn't usable yet (`CREATING`, `DELETING`).
- If a resource cannot run operations in parallel, a second operation **MUST** fail with `409 ABORTED`.
- Operations **MAY** expire after they finish (≈30 days is a good default).
- Method names **MUST NOT** say `Async`. The operation response makes that clear.

### Why
HTTP connections are a bad place to wait for minutes-long work. A first-class,
pollable operation resource gives every slow method the same status, cancel, and
error behaviour, so clients write the polling loop once.

### HTTP + JSON Example
Start a bulk import:

```http
POST /v1/publishers/penguin:importBooks
Content-Type: application/json

{"sourceUri": "gs://penguin-catalog/2026-12.csv"}
```
```http
HTTP/1.1 200 OK

{
  "name": "operations/import-7f3a91",
  "metadata": {
    "@type": "bookstore.example.com/ImportBooksMetadata",
    "createTime": "2026-12-03T12:00:00Z",
    "processedCount": 0
  },
  "done": false
}
```

Poll:
```http
GET /v1/operations/import-7f3a91
```
```http
HTTP/1.1 200 OK

{
  "name": "operations/import-7f3a91",
  "metadata": {
    "@type": "bookstore.example.com/ImportBooksMetadata",
    "createTime": "2026-12-03T12:00:00Z",
    "endTime": "2026-12-03T12:03:41Z",
    "processedCount": 1200
  },
  "done": true,
  "response": {
    "@type": "bookstore.example.com/ImportBooksResponse",
    "importedCount": 1187,
    "skippedCount": 13
  }
}
```

If it failed during execution, `done` is `true` and `error` replaces `response`:
```json
{
  "name": "operations/import-7f3a91",
  "done": true,
  "error": {"code": 400, "status": "INVALID_ARGUMENT", "message": "Row 42: ISBN \"abc\" is not a valid ISBN-13."}
}
```

### Common Pitfalls
- **Returning `202 Accepted` with a custom `{"jobId": ...}`** and a separate per-feature status endpoint. Use one operations collection for the whole API.
- **Returning `200` + `done: true` + `error` for validation failures that were known up front** (bad `sourceUri` format). Those **MUST** be immediate HTTP errors. Only runtime failures go in `operation.error`.
BDV_AIP_REST_EOF

# ----- references/resources-and-names.md -----
cat > "$DEST/references/resources-and-names.md" <<'BDV_AIP_REST_EOF'
# Resources, names & HTTP mapping

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

Contents: Resource-oriented design — AIP-121 · Resource names — AIP-122 · Mapping methods to HTTP — AIP-127

---

## Resource-oriented design — AIP-121

### TL;DR Rules
- An API **SHOULD** be modelled as a hierarchy of **resources** (nouns) acted on by a small set of **methods** (verbs).
- Every resource **MUST** support **Get**. Every resource **MUST** support **List** unless it is a singleton.
- Resources **SHOULD** also support Create, Update, and Delete unless there is a reason not to.
- The resource's JSON shape **MUST** be the same across all methods (the object you `GET` is the object you `POST`/`PATCH`).
- APIs **SHOULD** prefer standard methods over custom methods.
- Writes **MUST** be **strongly consistent**: once Create/Update/Delete returns, a following Get **MUST** show the new state (or `404` after delete).
- The protocol **MUST** be **stateless**: each request carries everything needed. No server-side session.
- The parent-child graph **MUST** be acyclic. A resource has exactly one canonical parent.

### Why
A small, predictable vocabulary (5 standard verbs × N nouns) lets clients, SDKs,
and humans reason about every resource the same way. Strong consistency and
statelessness mean clients never need special code for "maybe it isn't there yet"
or "which server holds my session".

### HTTP + JSON Example
The whole surface follows from two nouns:

```
GET    /v1/publishers                         List publishers
GET    /v1/publishers/penguin                 Get a publisher
GET    /v1/publishers/penguin/books           List books of a publisher
POST   /v1/publishers/penguin/books           Create a book
GET    /v1/publishers/penguin/books/dune      Get a book
PATCH  /v1/publishers/penguin/books/dune      Update a book
DELETE /v1/publishers/penguin/books/dune      Delete a book
POST   /v1/publishers/penguin/books/dune:archive   Custom method (rare)
```

Strong consistency in practice:

```http
POST /v1/publishers/penguin/books?bookId=dune
Content-Type: application/json

{"title": "Dune", "author": "Frank Herbert"}
```
```http
HTTP/1.1 200 OK

{"name": "publishers/penguin/books/dune", "title": "Dune", "author": "Frank Herbert", "state": "ACTIVE", ...}
```
```http
GET /v1/publishers/penguin/books/dune      → 200 OK, never a 404 at this point
```

### Common Pitfalls
- **RPC-style endpoints** (`POST /v1/getBooksByAuthor`, `POST /v1/updateBookTitle`). Model a resource and use `GET .../books?filter=...` or `PATCH`. Keep custom methods for operations that really cannot fit CRUD.
- **Different shapes per method**, e.g. create takes `{"bookTitle": ...}` but get returns `{"title": ...}`. Use one resource schema everywhere.

---

## Resource names — AIP-122

### TL;DR Rules
- Every resource **MUST** have a `name` field holding its **resource name**: a relative path such as `publishers/penguin/books/dune`.
- Resource names **MUST** be unique within the API, and **SHOULD** alternate `collection/id/collection/id`.
- Segments **MUST** be separated by `/`. Non-terminal segments **MUST NOT** contain `/`.
- Collection identifiers **MUST** be plural, `camelCase`, concise American English, and start with a lower-case letter (`books`, `bookReviews`; not `Books`, `book_reviews`, `bookz`).
- Resource IDs **SHOULD** use only DNS-safe characters and **SHOULD NOT** contain upper-case letters. User-specified IDs **SHOULD** follow RFC-1034: `[a-z]([a-z0-9-]{0,61}[a-z0-9])?`. The allowed format **MUST** be documented.
- Nested collections **SHOULD** drop a redundant prefix: `users/x/events`, not `users/x/userEvents`.
- Responses **MUST** always use the canonical name, even if aliases (like `-` or `me`) are accepted on input.
- **MUST NOT** expose self-links, tuples, or other alternative identifiers. ID fields **SHOULD** be strings.
- The field name `name` **MUST NOT** be used for anything else. A field that refers to another resource **SHOULD** hold that resource's name (`"publisher": "publishers/penguin"`). Use an `Id` suffix only if it holds a bare ID.

### Why
A full path name says *what* the resource is and *where* it lives, and it maps
directly onto the URL. Clients can build URLs, route requests, and check permissions
without extra lookups. Opaque integer IDs need context that a path name carries
with it.

### HTTP + JSON Example
The resource name is the URL path after the version:

```
name:  publishers/penguin/books/les-miserables
URL:   https://bookstore.example.com/v1/publishers/penguin/books/les-miserables
```

A review resource that references a book by name:

```http
GET /v1/publishers/penguin/books/les-miserables/reviews/r-42
```
```json
{
  "name": "publishers/penguin/books/les-miserables/reviews/r-42",
  "book": "publishers/penguin/books/les-miserables",
  "reviewer": "users/vhugo",
  "rating": 5,
  "text": "Long, but worth it."
}
```

### Common Pitfalls
- **Putting the version or host in `name`** (`"name": "https://.../v1/publishers/penguin"`). The name is version-independent and relative. The client adds the base URL.
- **Exposing only a numeric `id`** (`{"id": 4512, "publisherId": 17}`). Clients then cannot build a URL without knowing the hierarchy. Always return `name`. A separate `uid` (UUID) is allowed in addition to it.

---

## Mapping methods to HTTP — AIP-127

### TL;DR Rules
- Every method **MUST** have a concrete HTTP verb and URI.
- Standard methods **MUST** use their prescribed verbs: Get/List → `GET`, Create → `POST`, Update → `PATCH`, Delete → `DELETE`.
- Custom methods **SHOULD** use `GET` or `POST`. APIs **SHOULD NOT** use `PUT`.
- The URI **MUST** contain the **entire** resource name (`/v1/publishers/penguin/books/dune`), not just the final ID.
- `GET` and `DELETE` requests **MUST NOT** have a body. Everything else goes in query parameters.
- Create and Update **MUST** send the resource itself as the body. Custom methods **SHOULD** send the whole request object as the body.
- A value that is in the URL path **MUST NOT** also be the body.
- Arbitrary IDs match `[^/]+`. Do not invent path variables that span multiple segments unless the ID truly contains `/`.

### Why
A fixed verb/path mapping lets generic HTTP tooling (proxies, caches, gateways,
curl) handle the API correctly. `GET` is safe and cacheable, `DELETE` and
`PATCH` have known semantics, and bodies show up where they are expected.

### HTTP + JSON Example

| Method | HTTP | Path | Body |
|---|---|---|---|
| GetBook | `GET` | `/v1/{name=publishers/*/books/*}` | none |
| ListBooks | `GET` | `/v1/{parent=publishers/*}/books` | none |
| CreateBook | `POST` | `/v1/{parent=publishers/*}/books` | the `Book` |
| UpdateBook | `PATCH` | `/v1/{book.name=publishers/*/books/*}` | the `Book` |
| DeleteBook | `DELETE` | `/v1/{name=publishers/*/books/*}` | none |
| ArchiveBook | `POST` | `/v1/{name=publishers/*/books/*}:archive` | whole request |

(`{name=...}` is template notation for "this whole path is the resource name". On
the wire it is just `/v1/publishers/penguin/books/dune`.)

```http
GET /v1/publishers/penguin/books?pageSize=20&orderBy=title
```
Not:
```http
GET /v1/publishers/penguin/books
Content-Type: application/json

{"pageSize": 20}      ← GET bodies are ignored by many proxies and clients
```

### Common Pitfalls
- **Using `PUT` for updates.** Full replacement silently deletes fields that older clients do not know about (see `references/standard-methods.md` (*Update*)). Use `PATCH`.
- **Sending a body with `DELETE`** (e.g. `{"force": true}`). Many intermediaries strip it. Use `DELETE ...?force=true`.
BDV_AIP_REST_EOF

# ----- references/standard-methods.md -----
cat > "$DEST/references/standard-methods.md" <<'BDV_AIP_REST_EOF'
# Standard methods (Get, List, Create, Update, Delete)

Part of the `bdv-aip-rest` skill. Rules from Google AIPs, translated to HTTP/JSON. Examples use the Bookstore domain described in `SKILL.md`. `MUST`/`SHOULD`/`MAY` carry their RFC-2119 meaning.

Contents: Get — AIP-131 · List — AIP-132 · Create — AIP-133 · Update — AIP-134 · Delete — AIP-135

---

## Get — AIP-131

### TL;DR Rules
- Resources **MUST** provide Get, using `GET /v1/{name}`.
- The response **MUST** be the resource itself, with no `{"book": {...}}` wrapper. It **SHOULD** be fully populated.
- The resource name **SHOULD** be the only path variable. Other parameters go in the query string.
- There **MUST NOT** be a request body. The request **MUST NOT** have other required parameters.
- If the caller lacks permission, return `403 PERMISSION_DENIED` **whether or not the resource exists**. Check permission **before** existence. If the caller has permission and it does not exist, return `404 NOT_FOUND`.

### Why
Returning the bare resource keeps Get, Create, and Update responses identical,
so clients deserialize one type. Checking permission first stops attackers from
probing which resources exist.

### HTTP + JSON Example
```http
GET /v1/publishers/penguin/books/les-miserables
Accept: application/json
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "name": "publishers/penguin/books/les-miserables",
  "title": "Les Misérables",
  "author": "Victor Hugo",
  "genre": "FICTION",
  "rating": 5,
  "state": "ACTIVE",
  "etag": "W/\"a1b2c3\"",
  "createTime": "2026-01-12T09:30:00Z",
  "updateTime": "2026-02-01T16:45:12Z"
}
```

Missing book, caller has access to `publishers/penguin`:
```http
HTTP/1.1 404 Not Found

{"error": {"code": 404, "status": "NOT_FOUND",
  "message": "Book \"publishers/penguin/books/does-not-exist\" not found."}}
```

### Common Pitfalls
- **Wrapping the response** (`{"data": {"book": {...}}, "meta": {...}}`). Return the resource object directly. Metadata belongs in headers or fields on the resource.
- **Returning `404` to unauthorized callers for resources that exist but `403` for ones that don't** (or the reverse). The difference reveals which resources exist. Run the permission check first and return `403` consistently.

---

## List — AIP-132

### TL;DR Rules
- Resources **MUST** provide List (except singletons), using `GET /v1/{parent}/books`.
- The parent **SHOULD** be the only path variable. The collection ID (`books`) **MUST** be a literal.
- There **MUST NOT** be a body. `pageSize` and `pageToken` **MUST** be supported from day one (see `references/list-query.md` (*Pagination*)).
- The response **MUST** have exactly one array of resources, named after the collection (`books`), and **SHOULD NOT** have any other arrays.
- `nextPageToken` **MUST** be present when more pages exist and **MUST** be absent (or empty) on the last page.
- `totalSize` **MAY** be returned. It **MAY** be an estimate, which **SHOULD** be documented. With a filter it **SHOULD** count the filtered results.
- Optional `filter` (`references/list-query.md` (*Filtering & ordering*)) and `orderBy` are the standard ways to narrow and sort. Soft-deleted items **SHOULD NOT** appear unless `showDeleted=true`.
- List results **SHOULD** be the same for every caller with List permission on the collection. Don't silently hide items per caller.

### Why
One standard collection shape means clients write paging and iteration code once.
Including pagination from the start matters because adding it later is a breaking
change: old clients would see only the first page and treat it as everything.

### HTTP + JSON Example
```http
GET /v1/publishers/penguin/books?pageSize=2
```
```http
HTTP/1.1 200 OK

{
  "books": [
    {"name": "publishers/penguin/books/dune", "title": "Dune", "author": "Frank Herbert", "genre": "FICTION"},
    {"name": "publishers/penguin/books/les-miserables", "title": "Les Misérables", "author": "Victor Hugo", "genre": "FICTION"}
  ],
  "nextPageToken": "CiAKGjBpNDd2Nmp2Zml2cXRwYjBpOXA",
  "totalSize": 137
}
```

Listing across all publishers with the `-` wildcard (if supported):
```http
GET /v1/publishers/-/books?filter=author%20%3D%20%22Victor%20Hugo%22
```
Each returned book still carries its canonical name, e.g. `publishers/penguin/books/les-miserables`.

### Common Pitfalls
- **Returning a bare JSON array** (`[{...}, {...}]`). A top-level array has nowhere to put `nextPageToken` and cannot be extended without breaking clients. Always return an object.
- **Returning everything with no pagination** "because there are only 50 books". When there are 50,000, adding pagination will break every client.

---

## Create — AIP-133

### TL;DR Rules
- Use `POST /v1/{parent}/books`. The body **MUST** be the resource. Other options go in query parameters.
- The response **MUST** be the created resource, fully populated, including server-set fields (`name`, `createTime`, `uid`, …).
- **User-specified IDs:** management-plane APIs **MUST** (data-plane **SHOULD**) accept a `{resource}Id` query parameter (`?bookId=dune`). The allowed format **SHOULD** be documented.
- If `bookId` is used, the `name` field in the body **MUST** be ignored.
- Duplicate ID → `409 ALREADY_EXISTS`. If the caller cannot read the existing resource, return `403 PERMISSION_DENIED` instead.
- The request **MUST NOT** have other required parameters besides `parent`, the body, and (if required) the ID.
- Slow creates **SHOULD** return a long-running operation (`references/long-running-ops.md` (*Long-running operations*)).
- The create **MUST** be strongly consistent: an immediate Get returns the resource.

### Why
Client-chosen IDs make creates **naturally idempotent and declarative**: a retry
with `bookId=dune` cannot create a second Dune. It also lets tools like Terraform
know the resource name before it exists.

### HTTP + JSON Example
```http
POST /v1/publishers/penguin/books?bookId=dune
Content-Type: application/json

{
  "title": "Dune",
  "author": "Frank Herbert",
  "isbn": "978-0441172719",
  "genre": "FICTION"
}
```
```http
HTTP/1.1 200 OK

{
  "name": "publishers/penguin/books/dune",
  "uid": "1c9e7b30-5f0d-4a55-a7e8-3f9a2f6b8e10",
  "title": "Dune",
  "author": "Frank Herbert",
  "isbn": "978-0441172719",
  "genre": "FICTION",
  "rating": 0,
  "state": "ACTIVE",
  "etag": "W/\"9f8e7d\"",
  "createTime": "2026-12-03T10:00:00Z",
  "updateTime": "2026-12-03T10:00:00Z"
}
```

Second attempt with the same ID:
```http
HTTP/1.1 409 Conflict

{"error": {"code": 409, "status": "ALREADY_EXISTS",
  "message": "Book \"publishers/penguin/books/dune\" already exists."}}
```

### Common Pitfalls
- **Putting the ID in the body** (`{"name": "publishers/penguin/books/dune", ...}`) or **in the path** (`POST /v1/publishers/penguin/books/dune`). The AIP way is `POST .../books?bookId=dune`. `name` in the body is output-only on create.
- **Returning only the new ID** (`{"id": "dune"}`). Return the whole resource so the client does not need an extra Get to see server defaults.

---

## Update — AIP-134

### TL;DR Rules
- Use `PATCH /v1/{book.name}`. The body **MUST** be the resource. **SHOULD** support partial updates. `PUT` is strongly discouraged.
- If partial update is supported, an `updateMask` query parameter **MUST** exist and **MUST** be optional:
  - **Omitted** → update every field that is **present (non-empty)** in the body.
  - **Present but empty** → **SHOULD** be a no-op that returns the resource unchanged.
  - **`*`** → **MUST** be supported, meaning full replacement (fields missing from the body are cleared).
- The response **MUST** be the full updated resource.
- Update **SHOULD NOT** trigger side effects. State transitions (e.g. `state: ARCHIVED`) **MUST NOT** be set through Update. Use a custom method.
- Optimistic concurrency: resources **SHOULD** carry an `etag`. If the request sends one, the update **MUST** succeed only if it matches, otherwise `409 ABORTED`.
- Missing resource → `404 NOT_FOUND`, unless `allowMissing=true` is supported (upsert: create if missing).
- Output-only fields sent in the body (`createTime`, `uid`) **MUST** be ignored.

### Why
`PATCH` + field mask lets old clients update a resource without destroying fields
added after they were written. With `PUT`, a v1 client that doesn't know about
`rating` would wipe it on every save. Etags stop two editors from silently
overwriting each other.

### HTTP + JSON Example
Change only the rating, guarded by an etag:

```http
PATCH /v1/publishers/penguin/books/dune?updateMask=rating
Content-Type: application/json

{
  "rating": 4,
  "etag": "W/\"9f8e7d\""
}
```
```http
HTTP/1.1 200 OK

{
  "name": "publishers/penguin/books/dune",
  "title": "Dune",
  "author": "Frank Herbert",
  "genre": "FICTION",
  "rating": 4,
  "state": "ACTIVE",
  "etag": "W/\"0a1b2c\"",
  "createTime": "2026-12-03T10:00:00Z",
  "updateTime": "2026-12-03T10:05:31Z"
}
```

Someone else edited it first:
```http
HTTP/1.1 409 Conflict

{"error": {"code": 409, "status": "ABORTED",
  "message": "The etag does not match the current version of book \"publishers/penguin/books/dune\". Re-read the book and retry."}}
```

### Common Pitfalls
- **Treating "missing in JSON" as "set to null/zero"** when there is no mask. Without `updateMask`, only fields present in the body change. To clear a field, name it in the mask and leave it out of the body (or send it empty).
- **Changing state through PATCH** (`{"state": "ARCHIVED"}`). State is output-only. Expose `POST .../books/dune:archive` so the transition can have its own validation, permissions, and side effects.

---

## Delete — AIP-135

### TL;DR Rules
- Use `DELETE /v1/{name}`. There **MUST NOT** be a body. Options (`force`, `etag`, `allowMissing`) go in the query string.
- The response **SHOULD** be empty (`{}`). For soft delete it **SHOULD** be the resource with `deleteTime` set. Slow deletes **MAY** return an operation.
- Delete **SHOULD** succeed only if the resource existed. If the caller has permission and the resource does not exist, it **MUST** return `404 NOT_FOUND`, unless `allowMissing=true` is supported, which makes a missing resource a no-op success.
- If children exist, Delete **MUST** fail with `400 FAILED_PRECONDITION`, unless the API supports `force=true` (cascading delete). Singleton children don't block deletion.
- Protected delete: if an `etag` is sent and does not match → `409 ABORTED`.
- Permission **MUST** be checked before existence (`403` before `404`).
- Must be strongly consistent: a Get right after a successful delete returns `404` (or the soft-deleted resource).

### Why
Deleting a parent should never silently destroy children, so cascading is an
explicit opt-in. `allowMissing` gives declarative tools an idempotent "make sure
it's gone" call without turning `404` into success for every client.

### HTTP + JSON Example
Delete a book:
```http
DELETE /v1/publishers/penguin/books/dune
```
```http
HTTP/1.1 200 OK

{}
```

Delete a publisher that still has books:
```http
DELETE /v1/publishers/penguin
```
```http
HTTP/1.1 400 Bad Request

{"error": {"code": 400, "status": "FAILED_PRECONDITION",
  "message": "Publisher \"publishers/penguin\" still has 137 books. Delete them first or retry with force=true."}}
```

Explicit cascade:
```http
DELETE /v1/publishers/penguin?force=true      → 200 OK {}
```

### Common Pitfalls
- **Silent cascading.** Deleting `publishers/penguin` and quietly destroying 137 books is data loss. Require `force=true`.
- **Treating `404` on retry as an error.** A client that retries a delete after a timeout may get `404` because the first attempt worked. Either handle `404` as "already gone" for retries, or offer `allowMissing=true`.
BDV_AIP_REST_EOF

# ----- verify -----
FAIL=0
while read -r sum file; do
  [ "$(sha256 "$DEST/$file")" = "$sum" ] || { echo "MISMATCH: $DEST/$file" >&2; FAIL=1; }
done <<'BDV_AIP_REST_SUMS'
30a77a981d8189aae41970d56beb9c5d1a8dc17535e8de8990fad7676c14ee20 SKILL.md
c8fc170ec90ce3abfbf6d04acdef85c40b47ceca790413e58a3db493220ba614 references/compat-versioning.md
a2ea7023c2e19bafde400e93725055f09ede2f19ab869e7fd1fc1a5f315317be references/custom-methods.md
b4d99c26c75f25f441b06488d96f513ae1268439e5d84ff8bc6f9261a8ccf189 references/errors.md
9e36c12b7766a8b26a1d71e48e64375b6a23c221d2b25da3d0dac2eaf92fa28c references/fields-and-naming.md
0966bac836ecb2b65eac23535744d4773e5b119dc5079a12bef0aee0305c7562 references/idempotency.md
ebff2ef174cd0f48bf941e35b98f0a605c3735b9a66298bb891c4601bd0e7756 references/list-query.md
6c989e30899390d8f058bcac70f35176b188100d0e0b9d8e5d926597fac084d7 references/long-running-ops.md
a9531c25d0d3744b186d9b01656ff3ac5dc419728f730935d60082de41f5447f references/resources-and-names.md
f0989e16968fd12aa066b408105d619748d7a04750820e51d60f7fad9c30c529 references/standard-methods.md
BDV_AIP_REST_SUMS
if [ "$FAIL" -ne 0 ]; then echo "Extraction finished with checksum errors." >&2; exit 1; fi
echo "OK: extracted 10 files into $(pwd)/$DEST"
