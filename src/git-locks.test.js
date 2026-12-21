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

  it('removes only the locked repository', () => {
    const locked = path.join(cacheDir, 'gitv3', 'locked')
    initBareRepository(locked)
    fs.writeFileSync(path.join(locked, 'shallow.lock'), '')
    const clean = path.join(cacheDir, 'gitv3', 'clean')
    initBareRepository(clean)
    const fetcherCache = path.join(cacheDir, 'fetcher-cache-v4.sqlite')
    fs.writeFileSync(fetcherCache, '')

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([
      { repository: locked, locks: ['shallow.lock'] }
    ])
    expect(fs.existsSync(locked)).toBe(false)
    expect(fs.existsSync(clean)).toBe(true)
    expect(fs.existsSync(fetcherCache)).toBe(true)
  })

  it('leaves a directory whose name ends in .lock', () => {
    const repository = path.join(cacheDir, 'gitv3', 'ghi')
    initBareRepository(repository)
    fs.mkdirSync(path.join(repository, 'refs', 'heads', 'feature.lock'))

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([])
    expect(fs.existsSync(repository)).toBe(true)
  })

  it('does not follow a symbolic link to a locked repository outside the cache', () => {
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-cache-'))
    try {
      const repository = path.join(outside, 'repository')
      initBareRepository(repository)
      fs.writeFileSync(path.join(repository, 'shallow.lock'), '')
      fs.symlinkSync(outside, path.join(cacheDir, 'link'))

      expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([])
      expect(fs.existsSync(repository)).toBe(true)
    } finally {
      fs.rmSync(outside, { recursive: true, force: true })
    }
  })

  it('finishes when symbolic links form a loop', () => {
    fs.mkdirSync(path.join(cacheDir, 'a'))
    fs.mkdirSync(path.join(cacheDir, 'b'))
    fs.symlinkSync(path.join(cacheDir, 'b'), path.join(cacheDir, 'a', 'to-b'))
    fs.symlinkSync(path.join(cacheDir, 'a'), path.join(cacheDir, 'b', 'to-a'))

    expect(removeGitRepositoriesWithLocks(cacheDir)).toEqual([])
  })

  it('returns an empty list when the cache directory does not exist', () => {
    expect(
      removeGitRepositoriesWithLocks(path.join(cacheDir, 'missing'))
    ).toEqual([])
  })
})
