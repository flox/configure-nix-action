const cache = require('@actions/cache')
const core = require('@actions/core')
const exec = require('@actions/exec')
const gitLocks = require('./git-locks')
const utils = require('./utils')
const which = require('which')

export async function run() {
  const nix = await which('nix', { nothrow: true })
  if (nix === null) {
    core.setFailed(
      'Nix is not installed. Please install Nix before configuring it.'
    )
  }

  core.startGroup('Configure Git')
  utils.exportVariableFromInput('git-user')
  utils.exportVariableFromInput('git-email')
  await exec.exec('bash', ['-c', utils.SCRIPTS.configureGit])
  core.endGroup()

  const githubAccessToken = utils.exportVariableFromInput('github-access-token')
  if (githubAccessToken) {
    core.startGroup('Configure Github')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configureGithub])
    core.endGroup()
  }

  const sshKeyFormat = utils.exportVariableFromInput('ssh-key-format')
  utils.exportVariableFromInput('ssh-key')
  utils.exportVariableFromInput('ssh-auth-sock')
  if (sshKeyFormat) {
    core.startGroup('Configure SSH')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configureSsh], {
      detached: true
    })
    core.endGroup()
  }

  const substituter = utils.exportVariableFromInput('substituter')
  const substituterKey = utils.exportVariableFromInput('substituter-key')
  utils.exportVariableFromInput('substituter-options')
  if (substituter && substituterKey) {
    core.startGroup('Configure Substituter')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configureSubstituter])
    core.endGroup()
    core.startGroup('Configure Post Build Hook')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configurePostBuildHook])
    core.endGroup()
  }

  const remoteBuilders = utils.exportVariableFromInput('remote-builders')
  if (remoteBuilders !== null && remoteBuilders !== '') {
    core.startGroup('Configure Builders')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configureBuilders])
    core.endGroup()
  }

  const awsAccessKeyId = utils.exportVariableFromInput('aws-access-key-id')
  const awsSecretAccessKey = utils.exportVariableFromInput(
    'aws-secret-access-key'
  )
  if (awsAccessKeyId && awsSecretAccessKey) {
    core.startGroup('Configure AWS')
    await exec.exec('bash', ['-c', utils.SCRIPTS.configureAWS])
    core.endGroup()
  }

  core.startGroup('Restart Nix Daemon')
  await exec.exec('bash', ['-c', utils.SCRIPTS.restartNixDaemon])
  core.endGroup()

  core.startGroup('Checking Nix Version')
  await exec.exec('nix', ['--version'])
  await exec.exec('nix', [
    'store',
    'ping',
    '--extra-experimental-features',
    'nix-command'
  ])
  core.endGroup()

  core.startGroup('Record Nix Store Paths')
  await exec.exec('bash', ['-c', utils.SCRIPTS.recordNixStorePaths])
  core.endGroup()

  core.startGroup('Restore Nix Cache')
  const cacheKey = await cache.restoreCache(
    utils.GH_CACHE_PATHS.slice(),
    utils.GH_CACHE_KEY,
    utils.GH_CACHE_RESTORE_KEYS.slice()
  )
  if (cacheKey) {
    core.info(`Restored the cache saved under key ${cacheKey}`)
  }
  core.endGroup()

  // The cleanup runs whether or not a cache was restored: a restore that fails
  // partway through extraction does not return a key, but the extracted files
  // stay on disk.
  core.startGroup('Remove Git Repositories Left Locked in Nix Cache')
  try {
    const removed = gitLocks.removeGitRepositoriesWithLocks(utils.NIX_CACHE_DIR)
    for (const { repository, locks } of removed) {
      core.info(`Removed ${repository}, which contained ${locks.join(', ')}`)
    }
    if (removed.length === 0) {
      core.info(`No git lock files found under ${utils.NIX_CACHE_DIR}`)
    }
  } catch (error) {
    core.warning(
      `Could not remove git repositories with lock files: ${error.message}`
    )
  }
  core.endGroup()
}
