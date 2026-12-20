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
