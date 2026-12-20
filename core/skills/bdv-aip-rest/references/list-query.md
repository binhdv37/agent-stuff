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
- Response: `nextPageToken`. The server **MUST** provide it if more results remain
  or it cannot determine in time whether the collection has ended. An empty or
  missing token is the only end-of-list signal.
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
- **Readable cursors** (`pageToken=offset:40` or base64 of `{"offset":40}`). Clients will parse and fake them, and the format is then frozen forever. Use an opaque server-side cursor ID or an encrypted token. Signing alone leaves a readable payload readable.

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
