# Project Isolation and Boundary Register

| Boundary | MGT rule | Verification |
|---|---|---|
| Workspace | `/mnt/data/MGT-DROP-AND-DASH` | Independent root directory |
| Package | `mgt-drop-dash` | package.json identity |
| Git | New local repository | Independent `.git` and initial commit |
| Database | `mgt_drop_dash` | Compose definition and migration guard; runtime blocked |
| DB role | `mgt_app` | Migration runner identity check |
| DB host | Loopback or isolated Compose service only | Migration runner allowlist |
| Web server | `127.0.0.1:4173` | Vite configuration |
| Secrets | Local `.env`, excluded from Git | `.gitignore`; no `.env` packaged |
| Cloud services | None configured | No active cloud integration |

No Topline Supabase project reference or production endpoint is present in active MGT configuration. The Topline archive is not embedded in this repository.
