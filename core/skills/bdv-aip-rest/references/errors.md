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
