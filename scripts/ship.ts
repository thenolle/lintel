/**
 * Pushes the current branch, opens a pull request, waits for CI, then
 * squash-merges it and returns to an updated master.
 *
 * Usage: bun run ship "feat(scope): summary" [--admin] [--no-checks]
 *
 * --admin      merge even if branch protection asks for something you cannot give, such as a review
 * --no-checks  do not wait for CI, for repositories without any
 */
import { $ } from 'bun'

const args = process.argv.slice(2)
const admin = args.includes('--admin')
const waitForChecks = !args.includes('--no-checks')
const title = args.find((arg) => !arg.startsWith('--'))

if (!title) {
  console.error('Usage: bun run ship "<pull request title>" [--admin] [--no-checks]')
  process.exit(1)
}

const branch = (await $`git branch --show-current`.text()).trim()
if (branch === '' || branch === 'master') {
  console.error('Run this from a feature branch, not from master.')
  process.exit(1)
}

await $`git push -u origin ${branch}`

const existing = (await $`gh pr list --head ${branch} --json number --jq length`.text()).trim()
if (existing === '0') {
  const subjects = (await $`git log master..HEAD --format=%s`.text()).trim().split('\n')
  const body = subjects.map((subject) => `- ${subject}`).join('\n')
  await $`gh pr create --base master --head ${branch} --title ${title} --body ${body}`
}

if (waitForChecks) {
  // CI takes a few seconds to appear after the pull request opens
  await Bun.sleep(15_000)
  await $`gh pr checks ${branch} --watch`
  // a final look stops the merge if a late check, such as code scanning, failed or is still running
  await $`gh pr checks ${branch}`
}

const flags = admin ? ['--admin'] : []
await $`gh pr merge ${branch} --squash --delete-branch ${flags}`
await $`git switch master`
await $`git pull --ff-only`
console.log(`Merged ${branch}`)
