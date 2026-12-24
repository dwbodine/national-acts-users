#!/usr/bin/env bash
# Run in the existing production Compose directory, under the deployment user.
set -Eeuo pipefail
: "${USERS_IMAGE:?Set USERS_IMAGE to an immutable ECR digest}"
[[ "$USERS_IMAGE" =~ ^804363746695\.dkr\.ecr\.us-east-1\.amazonaws\.com/nationalactsvip/nationalactsusers@sha256:[a-f0-9]{64}$ ]] || {
  echo 'Invalid Users image digest' >&2; exit 1;
}
test -f docker-compose.yml
umask 077
mkdir -p .releases
# Share the API release lock when both services use the same Compose directory.
exec 9>.releases/deploy.lock
flock -n 9 || { echo 'Another release/rollback is running' >&2; exit 1; }

deployment_docker_config="$(mktemp -d)"
export DOCKER_CONFIG="$deployment_docker_config"
trap 'rm -f -- "$deployment_docker_config/config.json"; rmdir -- "$deployment_docker_config" 2>/dev/null || true' EXIT
registry_auth="$(aws ecr get-authorization-token --region us-east-1 --registry-ids 804363746695 --query 'authorizationData[0].authorizationToken' --output text)"
printf '{"auths":{"804363746695.dkr.ecr.us-east-1.amazonaws.com":{"auth":"%s"}}}\n' "$registry_auth" > "$DOCKER_CONFIG/config.json"
unset registry_auth

release_dir=".releases/users-$(date -u +%Y%m%dT%H%M%SZ)-${USERS_IMAGE##*:}"
mkdir "$release_dir"
override="$release_dir/compose.yml"
printf 'services:\n  nationalactsusers:\n    image: "%s"\n' "$USERS_IMAGE" > "$override"
compose() { docker compose -f docker-compose.yml -f "$override" "$@"; }
# Resolve the current image before replacement, for manual rollback.
container_id="$(compose ps -q nationalactsusers)"
if [[ -n "$container_id" ]]; then
  old_image="$(docker inspect --format '{{.Image}}' "$container_id")"
  printf 'services:\n  nationalactsusers:\n    image: "%s"\n' "$old_image" > "$release_dir/previous-compose.yml"
fi
printf '%s\n' "$USERS_IMAGE" > "$release_dir/image"
printf 'pulling\n' > "$release_dir/status"
compose pull nationalactsusers
printf 'deploying\n' > "$release_dir/status"
compose up -d --no-deps --no-build nationalactsusers

# Exercise HTTP in the new container without depending on curl or a host port.
for attempt in $(seq 1 30); do
  if compose exec -T nationalactsusers node -e '
    fetch("http://127.0.0.1:3000/", {signal: AbortSignal.timeout(5000)})
      .then(response => { if (!response.ok) process.exit(1); })
      .catch(() => process.exit(1));
  '; then
    cp "$override" .releases/users-compose.yml.tmp
    mv .releases/users-compose.yml.tmp .releases/users-compose.yml
    printf 'successful\n' > "$release_dir/status"
    echo "Users release successful: $USERS_IMAGE"
    exit 0
  fi
  sleep 2
done
printf 'readiness-failed\n' > "$release_dir/status"
echo "Users readiness failed. Inspect $release_dir; previous-compose.yml is available if a previous container existed." >&2
exit 1
