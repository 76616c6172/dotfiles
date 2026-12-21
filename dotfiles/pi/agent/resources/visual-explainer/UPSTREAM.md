# visual-explainer vendored assets

Vendored from <https://github.com/nicobailon/visual-explainer> at commit `8f1d0e3`.

These files are intentionally **not** installed under `~/.pi/agent/skills` and the upstream package is intentionally not listed in `settings.json`. The local `/viz` extension lazy-loads these resources on demand in a forked Pi session so visual-explainer instructions are not added to every Pi session context.

Local changes:
- `/viz` is implemented as an extension command that forks the current session into a Ghostty split/window.
- The skill, command templates, references, and HTML templates are simplified into a quiet nox-oscura technical-post style with system fonts, centered prose, left-rail TOC, and C4-ish diagrams instead of UML.

License: MIT; see `LICENSE`.
