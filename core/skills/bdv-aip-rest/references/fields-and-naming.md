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
