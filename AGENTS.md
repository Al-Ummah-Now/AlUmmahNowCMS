# AGENTS.md

Agent guidance for `AlUmmahNowCMS`. Read `CLAUDE.md`, `README.md`, `ARCHITECTURE.md`, and `CONTRIBUTING.md` before changing code.

## Pull requests and release notes

- Every PR touching product code must include in its body either:
  - `Release note: <plain English>` and `Release note (ar): <plain Arabic>`
  - or `Release note: none` for internal-only changes (Dependabot counts as `none`).
- `.github/workflows/release-note-check.yml` enforces these lines on PR open, edit, and push.
- Arabic release notes must contain no Latin letters, ASCII digits, middle dot `«·»`, or `«فيديو»`; use `«مرئي/مرئيات»`, proper Arabic plurals, and `«منشور»` for Live.
