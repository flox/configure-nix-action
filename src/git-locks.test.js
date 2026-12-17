const { execFileSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { removeGitRepositoriesWithLocks } = require('./git-locks')

function initBareRepository(dir) {
  execFileSync('git', ['init', '--quiet', '--bare', dir])
}

describe('removeGitRepositoriesWithLocks', () => {
  let cacheDir

  beforeEach(() => {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nix-cache-'))
  })

  afterEach(() => {
    fs.rmSync(cacheDir, { recursive: true, force: true })
  })

  it('removes a repository that contains a git lock file', () => {
    const repository = path.join(cacheDir, 'gitv3', 'abc-shallow')
    initBareRepository(repository)
    fs.writeFileSync(path.join(repository, 'shallow.lock'), '')

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([
      { repository, locks: ['shallow.lock'] }
    ])
    expect(fs.existsSync(repository)).toBe(false)
  })

  it('finds a lock file in a subdirectory of a repository', () => {
    const repository = path.join(cacheDir, 'tarball-cache-v2')
    initBareRepository(repository)
    fs.writeFileSync(path.join(repository, 'refs', 'heads', 'main.lock'), '')

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([
      { repository, locks: [path.join('refs', 'heads', 'main.lock')] }
    ])
    expect(fs.existsSync(repository)).toBe(false)
  })

  it('leaves repositories without lock files and locks outside repositories', () => {
    const repository = path.join(cacheDir, 'gitv3', 'def')
    initBareRepository(repository)
    const nixLock = path.join(cacheDir, 'gitv3', 'def.lock')
    fs.writeFileSync(nixLock, '')
    const fetcherCache = path.join(cacheDir, 'fetcher-cache-v4.sqlite')
    fs.writeFileSync(fetcherCache, '')

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([])
    expect(fs.existsSync(repository)).toBe(true)
    expect(fs.existsSync(nixLock)).toBe(true)
    expect(fs.existsSync(fetcherCache)).toBe(true)
  })

  it('returns an empty list when the cache directory does not exist', () => {
    expect(
      removeGitRepositoriesWithLocks(path.join(cacheDir, 'missing'))
    ).toEqual([])
  })
})
