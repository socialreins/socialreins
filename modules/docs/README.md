# Docs module

Serves SocialReins' documentation (`/docs`, its Markdown copies and `/llms-full.txt`) from your own install.

- **Off (the default):** those addresses on a self-hosted install redirect to the same page on socialreins.com, so links in the app keep working.
- **On:** your install serves its own docs, the ones for the version you run.

Turn it on under Admin, Modules, or set `MODULES=docs` on the API server (with `billing` too if you use it: `MODULES` then decides every module).
A change takes effect within a minute. SocialReins Cloud always serves its docs.

The pages are routes under `app/docs/`; their content is here (`docs.tsx`, `dev-docs.tsx`, `markdown.ts`), and `gate.ts` asks the API server whether the module is on.
