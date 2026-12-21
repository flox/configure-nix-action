const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const cache = require('@actions/cache')
const core = require('@actions/core')

jest.mock('@actions/cache', () => ({ restoreCache: jest.fn() }))
jest.mock('@actions/core')
jest.mock('@actions/exec')
jest.mock('which', () => jest.fn().mockResolvedValue('/nix/bin/nix'))

// `utils` reads the home directory and `GITHUB_WORKFLOW_REF` when it loads, so
// both are set before `main` is required.
const homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'))
jest.spyOn(os, 'homedir').mockReturnValue(homeDir)
process.env.GITHUB_WORKFLOW_REF = 'flox/example/.github/workflows/ci.yml@main'
const { run } = require('./main')

describe('run', () => {
  afterAll(() => {
    fs.rmSync(homeDir, { recursive: true, force: true })
  })

  it('removes a locked repository that the cache restore extracted', async () => {
    const repository = path.join(homeDir, '.cache', 'nix', 'gitv3', 'abc')
    cache.restoreCache.mockImplementation(async () => {
      execFileSync('git', ['init', '--quiet', '--bare', repository])
      fs.writeFileSync(path.join(repository, 'shallow.lock'), '')
      return 'nix-cache-key'
    })

    await run()

    expect(fs.existsSync(repository)).toBe(false)
    expect(core.info).toHaveBeenCalledWith(
      `Removed ${repository}, which contained shallow.lock`
    )
  })
})
