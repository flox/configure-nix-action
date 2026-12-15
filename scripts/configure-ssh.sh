#!/usr/bin/env bash

set -euo pipefail

# Ensure ssh-keyscan is available
command -v ssh-keyscan >/dev/null 2>&1 || {
  echo >&2 "Aborting: 'ssh-keyscan' is not installed.";
  exit 1;
}
# Ensure ssh-keygen is available
command -v ssh-keygen >/dev/null 2>&1 || {
  echo >&2 "Aborting: 'ssh-keygen' is not installed.";
  exit 1;
}
# Ensure HOME is set
if [ -z "$HOME" ]; then
  echo >&2 "Aborting: 'HOME' environment variable is not set.";
  exit 1;
fi
# Ensure INPUT_SSH_KEY_FORMAT is set
if [ -z "$INPUT_SSH_KEY_FORMAT" ]; then
  echo >&2 "Aborting: 'INPUT_SSH_KEY_FORMAT' environment variable is not set.";
  exit 1;
fi


echo "Configure ssh to allow builtins.fetchGit and related to work"

# Detect and drop stalled SSH connections to remote builders instead of
# hanging until the job timeout. Builder connections are opened by the
# nix daemon (root), so this must be system-wide client config, not
# $HOME/.ssh/config. Both Linux and macOS ship an
# "Include /etc/ssh/ssh_config.d/*" in /etc/ssh/ssh_config.
sudo mkdir -p /etc/ssh/ssh_config.d
printf "%s\n" \
  'Host *' \
  '  ServerAliveInterval 15' \
  '  ServerAliveCountMax 4' |
  sudo tee /etc/ssh/ssh_config.d/10-keepalive.conf >/dev/null


mkdir -p "$HOME/.ssh"
ssh-keyscan github.com >> "$HOME/.ssh/known_hosts"


if [ -z "$INPUT_SSH_KEY" ]; then
  ssh-keygen -q -N '' -t "$INPUT_SSH_KEY_FORMAT" -f "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT"
else
  touch "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT"
  chmod 600 "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT"
  echo "$INPUT_SSH_KEY" > "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT"
  ssh-keygen -f "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT" -y > "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT.pub"
fi

if [ -n "$INPUT_SSH_AUTH_SOCK" ]; then
  SSH_AUTH_SOCK="$INPUT_SSH_AUTH_SOCK"
fi

# Create the file before the agent starts, so tail -f below always finds it.
# The agent's own redirect runs in the background, and a tail that gets there
# first exits, leaving SSH_AUTH_SOCK unset.
: > .ssh-agent-out
nohup ssh-agent -D > .ssh-agent-out &
eval "$( (tail -f .ssh-agent-out &) | sed '/echo Agent pid/ q')"

# Ensure that the ssh socket has access the the required keys. Notably needed for the nix daemon (see below)
ssh-add "$HOME/.ssh/id_$INPUT_SSH_KEY_FORMAT"
ssh-add -l

echo "SSH_AUTH_SOCK=$SSH_AUTH_SOCK" > "$GITHUB_ENV"

echo "Making the Nix daemon aware of the SSH credentials..."

if [[ "$RUNNER_OS" == "Linux" ]]; then
  sudo mkdir -p /etc/systemd/system/nix-daemon.service.d
  printf "%s\n" \
    '[Service]' \
    "Environment=SSH_AUTH_SOCK=${SSH_AUTH_SOCK}" |
    sudo tee -a /etc/systemd/system/nix-daemon.service.d/ssh-credentials.conf >/dev/null
elif [[ "$RUNNER_OS" == "macOS" ]]; then
  sudo plutil \
    -insert EnvironmentVariables \
    -dictionary \
    /Library/LaunchDaemons/org.nixos.nix-daemon.plist \
    || true # It's okay for this dictionary to already exist
  sudo plutil \
    -replace EnvironmentVariables.SSH_AUTH_SOCK \
    -string "$SSH_AUTH_SOCK" \
    /Library/LaunchDaemons/org.nixos.nix-daemon.plist
fi

# cleanup
rm -f .ssh-agent-out
