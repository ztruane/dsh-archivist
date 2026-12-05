## Summary

What changed and why?

## Behavior

What does the user see differently? Include commands, UI paths or configuration keys.

## Compatibility

- [ ] Works with dsh 0.1.x
- [ ] Works with dsh 0.2.x
- [ ] Affects the preset or profile composition
- [ ] Affects storage layout or rebuild behavior
- [ ] Not applicable

## Tests

- [ ] `npm run typecheck`
- [ ] `npm run build`
- [ ] `npm run selftest`
- [ ] `node --check client/client.js`
- [ ] Added or updated a selftest case
- [ ] Manually verified in a running dsh profile

## Documentation

- [ ] `README.md`
- [ ] `README.en.md`
- [ ] Local design note / ADR (not committed)
- [ ] No documentation change needed

## Safety

- [ ] No credentials, tokens, private session logs or personal memory files are included.
- [ ] The model-side surface remains read-only (`memory_search`, `memory_read`, `contract_propose`).
- [ ] Forgetting still never deletes files; `purge` remains the only physical delete path.
- [ ] The workspace remains the only memory scope.
