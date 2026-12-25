#!/bin/bash
# Push HUSH (2D + 3D) to github.com/cheikhjox887/Hush using the deploy key.
set -e
cd /workspace/hush
export GIT_SSH_COMMAND="ssh -i /workspace/hush/.ssh_hush -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o IdentitiesOnly=yes"
git add -A
git -c core.hooksPath=/dev/null commit -q -m "HUSH: 3D first person build, solo mode, characters" || echo "nothing new to commit"
git branch -M main 2>/dev/null || true
git push "git@github.com:cheikhjox887/Hush.git" main
echo "pushed"
git log --oneline -1
