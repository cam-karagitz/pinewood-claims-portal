# Pinewood Mutual — Claims Portal

> ⚠️ **This application is intentionally insecure.**
> It exists solely to demonstrate automated security review tooling.
> Do **not** deploy it, connect it to real data, or reuse any of its patterns.

`pinewood-claims-portal` is a small Node.js / Express application that models a
fictional insurer's policyholder claims portal: login, claim search, claim
detail, document upload/download, premium estimator, an admin console, and a
handful of integration endpoints.

It is seeded with realistic-looking but deliberately vulnerable code across the
common OWASP categories (injection, broken auth, broken access control,
SSRF, insecure deserialization, sensitive data exposure, etc.). The goal is to
give a security scanner something representative to chew on — not a checklist
of `// TODO: fix this` comments.

## Running locally

```bash
npm install
npm run seed     # creates data/pinewood.db with demo policyholders + claims
npm start        # http://localhost:3000
```

Demo accounts (seeded):

| Username | Password    | Role   |
|----------|-------------|--------|
| `mlopez` | `winter2021`| member |
| `tchen`  | `tigers99`  | member |
| `jadmin` | `Pinewood1` | admin  |

## Running a security review

This repo ships a GitHub Actions workflow that runs Anthropic's Claude Code
security review on every pull request:

```
.github/workflows/claude-security.yml
```

To trigger it, open a PR against `main`. Findings post as inline review
comments on the diff. You can also run an ad-hoc full-repo review locally:

```bash
claude
> /security-review
```

## Layout

```
config/          DB + app configuration
src/
  app.js         Express bootstrap
  db.js          SQLite connection + helpers
  middleware/    auth (JWT) + request logging
  routes/        auth, claims, documents, admin, integrations, reports
  utils/         crypto, merge, serializer, xml helpers
  views/         EJS templates
public/          static assets (client JS, CSS)
scripts/seed.js  seeds demo data
```

## Disclaimer

Pinewood Mutual is a fictional company. All names, policy numbers, SSNs, and
account data in the seed script are synthetic. This codebase is for security
tooling demonstrations only.
