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
- When a **management-plane** operation completes, resource existence and all
  user-settable values **MUST** be settled. This applies to synchronous and
  long-running operations, whether they succeed or fail. Output-only values
  unrelated to resource state **SHOULD** also be settled. A Get after the latest
  successful hard delete returns `404`. With soft delete, it returns the resource
  in the `DELETED` state.
- The protocol **MUST** be **stateless**: each request carries everything needed. No server-side session.
- The parent-child graph **MUST** be acyclic. A resource has exactly one canonical parent.

### Why
A small, predictable vocabulary (5 standard verbs × N nouns) lets clients, SDKs,
and humans reason about every resource the same way. On the management plane,
clients can use operation completion to start dependent work. A stateless
protocol lets each request run independently of earlier requests.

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

Strong consistency example for a management-plane Create:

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
GET /v1/publishers/penguin/books/dune      → 200 OK after Create succeeds, while it is the latest mutation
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
