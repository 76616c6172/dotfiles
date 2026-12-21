# /viz — on-demand visual-explainer

Present your work as a well-written single-page HTML technical post using the visual-explainer context.

Use the local visual-explainer resources for this request only. Do not assume visual-explainer is globally active outside this `/viz` invocation.

## Mandatory lazy-load step

Before doing the requested work:

1. Read `~/.pi/agent/resources/visual-explainer/SKILL.md` completely.
2. Select and read the closest command template from `~/.pi/agent/resources/visual-explainer/commands/`:
   - general diagram or unspecified request → `generate-web-diagram.md`
   - implementation plan / feature spec → `generate-visual-plan.md`
   - slide deck or `--slides` → `generate-slides.md`
   - diff / branch / PR / code review → `diff-review.md`
   - review a plan file against the codebase → `plan-review.md`
   - project recap / mental model refresh → `project-recap.md`
   - verify/correct a generated page or document → `fact-check.md`
   - deploy/share an HTML page → `share-page.md`
3. Read the minimal style references and any relevant template from:
   - `~/.pi/agent/resources/visual-explainer/references/`
   - `~/.pi/agent/resources/visual-explainer/templates/`

Apply the selected command template to the request below. The page should be a restrained technical article: centered prose, left-rail TOC when useful, no cute UI, no decorative dashboard elements, and diagrams/graphs only when they clarify the explanation. Render diagrams inline, big/full-width, and centered in the page flow; force Mermaid SVGs to fill the diagram block, and do not wrap diagrams in outer boxes, toolbars, zoom buttons, pan/drag viewports, or open controls. Use the request text as the template argument string and derive positional arguments from it when needed. If sharing/deploying a page, run `~/.pi/agent/resources/visual-explainer/scripts/share.sh <html-file>` rather than an installed-skill path.

## Request

$ARGUMENTS
