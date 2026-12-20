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
