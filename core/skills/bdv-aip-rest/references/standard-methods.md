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
- For a nested collection, the parent **SHOULD** be the only path variable.
  A top-level collection has no parent (for example, `GET /v1/publishers`).
  The collection ID (`books` or `publishers`) **MUST** be a literal.
- There **MUST NOT** be a body. `pageSize` and `pageToken` **MUST** be supported from day one (see `references/list-query.md` (*Pagination*)).
- The response **MUST** include an array of the resources being listed (such as
  `books`), and **SHOULD NOT** include other arrays unless another AIP describes them.
- `nextPageToken` **MUST** be nonempty when more pages exist or the server cannot
  determine the end in time, and **MUST** be absent or empty on the final page.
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
