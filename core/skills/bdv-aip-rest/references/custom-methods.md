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
