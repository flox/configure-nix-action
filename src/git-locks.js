const fs = require('fs')
const path = require('path')

// Nix stores each git fetcher cache (`gitv3/<hash>`) and its tarball cache as a
// bare git repository under its cache directory.
function isBareGitRepository(dir) {
  return (
    fs.existsSync(path.join(dir, 'HEAD')) &&
    fs
      .statSync(path.join(dir, 'objects'), { throwIfNoEntry: false })
      ?.isDirectory() === true
  )
}

// Returns the nearest directory above `file`, and below `root`, that is a bare
// git repository, or `undefined` when there is none.
function enclosingRepository(file, root) {
  for (
    let dir = path.dirname(file);
    dir.startsWith(root + path.sep);
    dir = path.dirname(dir)
  ) {
    if (isBareGitRepository(dir)) {
      return dir
    }
  }
}

// Returns the path of every regular file named `*.lock` under `root`. Symbolic
// links are not followed, so every path returned is inside `root`, and a link
// that points back up the tree cannot make the walk loop.
function findLockFiles(root) {
  const locks = []
  const directories = [root]
  while (directories.length > 0) {
    const directory = directories.pop()
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        directories.push(entryPath)
      } else if (entry.isFile() && entry.name.endsWith('.lock')) {
        locks.push(entryPath)
      }
    }
  }
  return locks
}

// Deletes every git repository under `cacheDir` that contains a git lock file,
// and returns each deleted repository with the lock files found in it.
//
// A lock file means git was writing to the repository when the cache was
// saved, so the saved copy may be inconsistent, and deleting only the lock
// would leave that copy in place. Nix creates a deleted repository again when
// it next fetches from that repository.
//
// Lock files outside a git repository are left alone. Nix's own fetch locks are
// files beside the repositories, locked with `flock`, and that lock ends when
// the Nix process exits, so a leftover file does not block a later fetch.
function removeGitRepositoriesWithLocks(cacheDir) {
  const root = path.resolve(cacheDir)
  if (!fs.existsSync(root)) {
    return []
  }

  const locksByRepository = new Map()
  for (const lock of findLockFiles(root)) {
    const repository = enclosingRepository(lock, root)
    if (repository) {
      const locks = locksByRepository.get(repository) ?? []
      locks.push(path.relative(repository, lock))
      locksByRepository.set(repository, locks)
    }
  }

  const removed = []
  for (const [repository, locks] of locksByRepository) {
    fs.rmSync(repository, { recursive: true, force: true })
    removed.push({ repository, locks })
  }
  return removed
}

module.exports = { removeGitRepositoriesWithLocks }
