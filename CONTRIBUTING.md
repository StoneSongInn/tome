# Contributing

Tome is a personal project, but changes are welcome. Please read [LEGAL.md](LEGAL.md) first: what may and may not go into this repository matters as much as the code.

## Branches

| Branch | What it is | How changes get in |
|---|---|---|
| `main` | Released. Every push publishes the wiki; a `v*` tag publishes `tome.html` (with the SRD rules data) and `tome-no-rules.html` as a release. | Pull requests from `develop` only. |
| `develop` | The next release. | Pull requests from feature branches. |
| anything else | Your work. | Push it and open a pull request into `develop`. |

Nobody pushes to `main` or `develop` directly: both take changes only through pull requests, and can't be force-pushed or deleted. Repository admins can bypass these rules when they must, for example to merge a pull request that's waiting on a review.

## Checks

GitHub Actions runs these (`.github/workflows/ci.yml`), through the organization's [shared workflows](https://github.com/StoneSongInn/workflows). Each runs a `make` target, so you can run the same thing locally. A pull request can merge only when `CI passed` does, which needs all the checks that ran.

| Check | What it does | Runs for |
|---|---|---|
| `standards` | the organization's standards: pinned actions, shared files, links in the docs, the pull request's title, and that pull requests into `main` come from `develop` | every pull request |
| `lint` | `make lint`: `node --check` on every script, ESLint (`eslint.config.js`), ruff on the browser tests (`ruff.toml`) | every pull request |
| `unit tests` | `make test-js build`: the data loader against every rule of the data format, history, fuzzy matching; then the build | every pull request |
| `security` | zizmor audits the workflows; pip-audit checks the browser tests' pinned packages; CodeQL and dependency review | every pull request |
| `browser tests` | `make ci-browser release`: the whole sheet in Chromium (Playwright), on the built `tome.html`; then the files a release publishes | pull requests into `main` |
| `wiki build` | `make wiki`: builds the wiki from the docs, checking every link | pull requests into `main` |

Title pull requests as [Conventional Commits](https://www.conventionalcommits.org/): `feat(dice): add exploding dice`. A release into `main` is `chore(release): 1.2.0`.

Dependabot (`.github/dependabot.yml`) opens pull requests into `develop` to keep the pinned actions and test packages current.

## Before you push

```sh
make lint            # ESLint too, if npx is installed (CI always runs it)
make test            # unit tests, then the browser tests
make build           # dist/tome.html
```

Linting and the browser tests need [uv](https://docs.astral.sh/uv/); the browser tests also need Chromium. See [Development](docs/wiki/Development.md).

## Rules data in releases

`release-rules.json` names the version of [srd-data](https://github.com/StoneSongInn/srd-data) that releases include, and its SHA-256. To move to a newer one, change its `version`, `url` and `sha256` together and run `make release`: it downloads the file, checks the hash and makes a character of every class with it. The tests keep using `tests/data/srd-5.2.1.jsonl`, so they work offline.

## What goes in the repository

- **No rules content beyond the SRD.** The only rules content in the repository is from the SRD 5.2.1: the test data in `tests/data/` (CC-BY-4.0, with its attribution) and the few tables and summaries in the code ([LEGAL.md](LEGAL.md)). Releases also include SRD data from [srd-data](https://github.com/StoneSongInn/srd-data); nothing else may be built into them. Don't add names, text or examples from any other book, even in tests, comments or commit messages. Use invented names ("Starfall Chant", "Mira Thornfield") for examples that aren't in the SRD.
- **No campaign settings.** No setting-specific names (deities, places, characters) anywhere.
- **No personal data.** Keep your own rules files in `rules/` and your sheets out of the repository; both are ignored.
- **Commit with your GitHub no-reply address** (Settings → Emails → "Keep my email addresses private") so your email isn't published in the history.

## Writing

- User-facing text is plain and specific: say what happens, not what the code does.
- Every control and value on the sheet has a tooltip (`data-help`); the browser tests check this.
