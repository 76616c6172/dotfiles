# Security audit — stnly/pi-grok v0.6.0

**Date:** 2026-07-09  
**Source:** https://github.com/stnly/pi-grok  
**Pinned:** `v0.6.0` / `921d58668a9774e097108317eda1ece727f671c4`  
**Install method:** Vendored under `~/.pi/agent/extensions/pi-grok` (this tree). Not installed via npm.

## Verdict

**Safe for local use.** No evidence of malware, credential exfiltration, supply-chain payload, or unexpected network destinations. Runtime has **zero** npm dependencies (only pi peer APIs).

## Scope reviewed

| File | Role |
|------|------|
| `index.ts` | Provider registration, sanitizer hook, optional `x_search` tool, `/xai-status` |
| `oauth.ts` | OIDC discovery, PKCE login, loopback callback, token refresh |
| `models.ts` | Hardcoded catalog + live `GET /models` merge |
| `sanitize.ts` | Responses API payload normalization (incl. local image → base64) |
| `x-search-tool.ts` | Optional tool that calls xAI Responses with `x_search` |
| `errors.ts` | Typed errors only |
| `package.json` | No runtime `dependencies` |
| `models.test.ts` | Unit tests only (not loaded as extension) |

## Network destinations

All outbound traffic is limited to xAI infrastructure (or user-overridden base URL):

| Host / path | Purpose |
|-------------|---------|
| `https://auth.x.ai/.well-known/openid-configuration` | OIDC discovery |
| `https://auth.x.ai/oauth2/*` (discovered, origin-validated) | Authorize + token |
| `https://api.x.ai/v1/*` | Chat, models list, x_search |
| `https://cli-chat-proxy.grok.com/v1` | Composer-class models only |
| `http://127.0.0.1:56121/callback` | Local OAuth redirect only |

Discovery responses pin `authorization_endpoint` / `token_endpoint` to HTTPS hosts on `x.ai` / `*.x.ai` / `auth.x.ai` / `accounts.x.ai`. Cached token endpoints are re-validated on refresh.

## Sensitive operations (expected)

| Behavior | Risk | Notes |
|----------|------|-------|
| OAuth tokens in pi `auth.json` | Normal | Same pattern as Codex/Claude OAuth |
| Loopback HTTP server on `:56121` | Low | Bound to `127.0.0.1`, CORS allowlist for xAI origins |
| Reads local image paths into request payload | Low | Only when the model request already contains those paths |
| Bearer token to xAI for model + x_search | Normal | Uses stored OAuth access token |
| Reuses public Grok-CLI `client_id` | Soft ToS | Same approach as OpenCode / Hermes |

## What was **not** found

- No `child_process` / `eval` / dynamic remote code load  
- No telemetry, webhooks, Discord/Telegram, or third-party analytics  
- No obfuscated payloads or unexpected binaries  
- No writes outside OAuth/credential flow managed by pi  
- No runtime npm packages that could ship a postinstall script  

## Local changes after audit

1. **OAuth bind fallback removed** (`oauth.ts`): upstream fell back to a random port if `56121` was busy. That port is part of the Grok-CLI client registration; a random port usually breaks login. We now fail with `CALLBACK_BIND_FAILED` and a clear message.

## How to use

```text
/login xai-oauth
/model xai-oauth/grok-4.5
/xai-status
```

Disable X Search if desired:

```bash
export PI_XAI_X_SEARCH=false
```

## Updating later

Do **not** blindly `pi install npm:…` or auto-update from git without re-audit.

1. Clone the new tag to a temp dir  
2. Diff against this tree  
3. Re-read changed files  
4. Copy over and update `PROVENANCE.txt`
