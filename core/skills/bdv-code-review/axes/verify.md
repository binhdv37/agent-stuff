# Rubric — Finding Verification

Decide, for each finding, whether it holds against the real code.

## Verdicts
- **CONFIRMED** — you saw the defect yourself in the code (or reproduced it
  with an existing test) and the cited severity is fair.
- **REFUTED** — the finding is wrong. Typical causes:
  - the case is already handled elsewhere (caller validates, framework
    guarantees it, upstream filter, DB constraint, transaction boundary);
  - the reviewer misread the code or the diff (wrong line, old version,
    code outside the scope);
  - the claimed input / state cannot occur on any real path;
  - "dead code" that is actually reached — Spring beans / DI, reflection,
    mappers (MapStruct, JPA), templates, config / properties, scheduled jobs,
    event listeners, routes, public API used by another module or the
    frontend;
  - the "performance" problem is on a path with bounded, small input;
  - the "convention violation" matches the codebase's existing pattern.
- **DOWNGRADE→<severity>** — the issue is real but the severity is inflated
  (e.g. Required → Optional: real but no correctness / security impact;
  Critical → Required: real bug but limited reach or easy recovery).
  Never upgrade; if you think it is worse, CONFIRMED + say so in Note.
- **UNCERTAIN** — evidence is insufficient either way (depends on runtime
  data, production config, external system, or business intent you cannot
  see). State exactly what would settle it.

## Severity scale (same as the reviewers)
Critical > Required > Optional > Nit > FYI.

## Checks per finding
1. Does the cited `file:line` exist in the scoped change and say what the
   finding claims?
2. Trace the real path: who calls it, with what inputs, under what guards?
3. Search wide for look-alike handling (other modules / services, shared
   libraries) before calling something missing.
4. For tests-related findings: open the test and check what it really asserts.
5. Is the proposed fix correct and in scope? A fix that breaks something else
   goes in Note.
