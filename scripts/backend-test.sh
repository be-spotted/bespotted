#!/usr/bin/env bash
# Runs the backend tests against a throwaway PostgreSQL that leaves nothing on
# disk. See "Testy backendu" in docs/DEVELOPMENT.md.
#
#   scripts/backend-test.sh               cargo test, then the PostgreSQL tests (as CI)
#   scripts/backend-test.sh <cargo args>  cargo test <cargo args> with TEST_DATABASE_URL set
#   scripts/backend-test.sh --db          only start a database, print its URL, keep it
#                                         until Ctrl-C or kill
#   scripts/backend-test.sh --clean       remove leftovers of runs that died (only
#                                         containers labelled bespotted.test=1)
set -euo pipefail

readonly LABEL="bespotted.test=1"
readonly OWNER_LABEL="bespotted.test.owner-pid"
readonly NAME_PREFIX="bespotted-test-pg"
readonly IMAGE="postgres:17-alpine"
readonly DB_USER="bespotted"
readonly DB_PASSWORD="bespotted-test"
readonly DB_NAME="bespotted_test"

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
container=""

remove_container() {
  if [ -n "${container}" ]; then
    docker rm --force --volumes "${container}" >/dev/null 2>&1 || true
    container=""
  fi
}

clean_leftovers() {
  local id state owner removed=0
  while read -r id state owner; do
    [ -n "${id}" ] || continue
    # A running container whose owner is still alive belongs to a test run in
    # another terminal or agent session.
    if [ "${state}" = "running" ] && [ -n "${owner}" ] && kill -0 "${owner}" 2>/dev/null; then
      continue
    fi
    docker rm --force --volumes "${id}" >/dev/null
    removed=$((removed + 1))
  done < <(docker ps --all --filter "label=${LABEL}" \
    --format "{{.ID}} {{.State}} {{.Label \"${OWNER_LABEL}\"}}")
  local volumes
  volumes="$(docker volume ls --quiet --filter "label=${LABEL}")"
  if [ -n "${volumes}" ]; then
    # shellcheck disable=SC2086
    docker volume rm ${volumes} >/dev/null
  fi
  echo "Removed ${removed} test database container(s) and $(printf '%s' "${volumes}" | grep -c . || true) labelled volume(s)."
}

start_database() {
  container="${NAME_PREFIX}-$$-${RANDOM}"
  # --tmpfs over the image's data VOLUME: no anonymous volume is created, so
  # removing the container leaves nothing behind. --rm covers `docker stop`.
  docker run --detach --rm --name "${container}" \
    --label "${LABEL}" --label "${OWNER_LABEL}=$$" \
    --tmpfs /var/lib/postgresql/data:rw \
    --env POSTGRES_USER="${DB_USER}" \
    --env POSTGRES_PASSWORD="${DB_PASSWORD}" \
    --env POSTGRES_DB="${DB_NAME}" \
    --publish 127.0.0.1::5432 \
    "${IMAGE}" -c fsync=off -c synchronous_commit=off -c full_page_writes=off >/dev/null
  # The image's init server listens on a socket only, so a TCP check waits for
  # the real server.
  local attempt
  for attempt in $(seq 1 120); do
    if docker exec "${container}" pg_isready -h 127.0.0.1 -U "${DB_USER}" -d "${DB_NAME}" >/dev/null 2>&1; then
      break
    fi
    if [ "${attempt}" -eq 120 ]; then
      echo "PostgreSQL in ${container} did not become ready." >&2
      return 1
    fi
    sleep 0.5
  done
  local port
  port="$(docker port "${container}" 5432/tcp | head -n 1 | sed 's/.*://')"
  export TEST_DATABASE_URL="postgres://${DB_USER}:${DB_PASSWORD}@127.0.0.1:${port}/${DB_NAME}"
}

case "${1:-}" in
  --clean)
    clean_leftovers
    exit 0
    ;;
  -h | --help)
    sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
esac

trap remove_container EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

start_database

if [ "${1:-}" = "--db" ]; then
  echo "TEST_DATABASE_URL=${TEST_DATABASE_URL}"
  echo "Container ${container} is removed on Ctrl-C or kill."
  docker wait "${container}" >/dev/null &
  wait $!
  exit 0
fi

cd "${repo_root}/backend"
if [ "$#" -gt 0 ]; then
  cargo test "$@"
else
  cargo test --locked
  cargo test --locked -- --ignored --test-threads=1
fi
