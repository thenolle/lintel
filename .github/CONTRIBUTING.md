# Contributing

Thank you for your interest in Lintel.

## Reporting problems and ideas

Open an [issue](https://github.com/thenolle/lintel/issues/new/choose) using the matching form. Questions and open-ended ideas belong in [Discord](https://discord.com/invite/JYDzHfgmrP).

## Pull requests

Lintel is source-available and its [license](../LICENSE) does not permit modification or derivative works. Pull requests are therefore reviewed only for issues a maintainer has accepted and asked you to work on. Unrequested pull requests may be closed without review.

By submitting a contribution you confirm that you wrote it, and you grant the maintainer the right to use it as part of Lintel under its license.

## Working on an accepted issue

```bash
bun install
bun run check
```

- Follow the existing style: no semicolons, single quotes, strict TypeScript.
- Document every public export with TSDoc, including `@param`, `@returns` and an `@example`.
- Add tests for new behavior.
- Sign off your commits with `git commit -s`.
- Write commit messages in the conventional style, for example `fix(math): clamp negative lengths`.
- Rebase your branch onto the latest `main` before submitting the pull request to avoid merge conflicts.
