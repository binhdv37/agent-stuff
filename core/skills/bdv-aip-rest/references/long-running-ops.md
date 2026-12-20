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
