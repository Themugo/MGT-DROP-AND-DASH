# MGT Project Structure

```text
MGT-DROP-AND-DASH/
  database/
    bootstrap/       # local PostgreSQL bootstrap only
    migrations/      # MGT-owned ordered SQL migrations
    seeds/           # reserved for synthetic development data
  docs/mgt-reconstruction/phase-00/
  infrastructure/    # reserved for MGT-only infrastructure
  public/
  scripts/           # isolation, foundation and migration checks
  src/
    lib/             # MGT-local generic utilities
  tests/             # reserved for automated application tests
  .env.example
  .gitignore
  docker-compose.yml
  package.json
  README.md
  vite.config.ts
```

No donor project directory or donor archive is nested in the MGT repository.
