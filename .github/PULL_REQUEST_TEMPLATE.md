## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue or false positive/negative)
- [ ] Feature (non-breaking change that adds functionality)
- [ ] Breaking change
- [ ] Documentation / repository templates / release infrastructure
- [ ] Refactor / tests / chores

## Checklist

- [ ] Changes stay offline-first and deterministic (no unintended network access or source code execution)
- [ ] Added or updated Vitest tests in `tests/` (if applicable)
- [ ] Updated `README.md` / docs if CLI flags, config fields, or exports changed
- [ ] Verified cross-platform path handling (POSIX `/` normalization)
- [ ] Ran local checks:
  - [ ] `npm run typecheck`
  - [ ] `npm run build`
  - [ ] `npm test`
  - [ ] `npm pack --dry-run` (if packaging or exports changed)

## Related Issues

<!-- e.g., Closes #12 -->
