---
description: Deploy a generated visual-explainer HTML page and return a live Vercel URL
---
Share a generated visual-explainer HTML file.

Usage:

```bash
~/.pi/agent/resources/visual-explainer/scripts/share.sh <html-file>
```

If no file path is provided, use the most recently modified HTML file in `~/.agent/diagrams/`.

Requirements:
- The Pi-compatible `vercel-deploy` skill/script must be installed in a standard location.
- Deployments are public to anyone with the URL.

Run the script, then report the live URL and claim URL if present.

Request: $ARGUMENTS
