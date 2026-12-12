#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Smart Home SaaS — Instant Atomic Rollback Script
# Usage:
#   bash rollback.sh /var/www/smart-home-ai [TARGET_RELEASE_NAME] [pm2|systemd]
# ==============================================================================

DEPLOY_PATH="${1:-${DEPLOY_PATH:-/var/www/smart-home-ai}}"
TARGET_RELEASE_NAME="${2:-}"
PROCESS_MANAGER="${3:-${PROCESS_MANAGER:-pm2}}"
API_PORT="${API_PORT:-4100}"
WEB_PORT="${WEB_PORT:-3200}"

RELEASES_DIR="${DEPLOY_PATH}/releases"
SHARED_DIR="${DEPLOY_PATH}/shared"
CURRENT_LINK="${DEPLOY_PATH}/current"

if [[ -f "${SHARED_DIR}/.env" ]]; then
  ENV_API_PORT="$(grep -E '^API_PORT=' "${SHARED_DIR}/.env" | tail -n1 | cut -d'=' -f2- | tr -d '"\r ' || true)"
  ENV_WEB_PORT="$(grep -E '^WEB_PORT=' "${SHARED_DIR}/.env" | tail -n1 | cut -d'=' -f2- | tr -d '"\r ' || true)"
  API_PORT="${ENV_API_PORT:-${API_PORT}}"
  WEB_PORT="${ENV_WEB_PORT:-${WEB_PORT}}"
fi

log() {
  printf '[%s] [rollback] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

fail() {
  printf '[%s] [rollback:ERROR] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
  exit 1
}

CURRENT_TARGET=""
if [[ -L "${CURRENT_LINK}" ]]; then
  CURRENT_TARGET="$(readlink -f "${CURRENT_LINK}" || true)"
fi

if [[ -z "${TARGET_RELEASE_NAME}" ]]; then
  mapfile -t RELEASES < <(find "${RELEASES_DIR}" -mindepth 1 -maxdepth 1 -type d | sort -r)
  TARGET_DIR=""
  for dir in "${RELEASES[@]}"; do
    if [[ "$(readlink -f "${dir}")" != "${CURRENT_TARGET}" ]]; then
      TARGET_DIR="${dir}"
      break
    fi
  done
  if [[ -z "${TARGET_DIR}" ]]; then
    fail "No previous release found in ${RELEASES_DIR} to roll back to."
  fi
else
  TARGET_DIR="${RELEASES_DIR}/${TARGET_RELEASE_NAME}"
  if [[ ! -d "${TARGET_DIR}" ]]; then
    fail "Specified rollback release does not exist: ${TARGET_DIR}"
  fi
fi

log "Rolling back ${CURRENT_LINK} from '${CURRENT_TARGET:-none}' to '${TARGET_DIR}'..."
TMP_LINK="${DEPLOY_PATH}/.current_rollback_${RANDOM}"
ln -sfn "${TARGET_DIR}" "${TMP_LINK}"
mv -Tf "${TMP_LINK}" "${CURRENT_LINK}"

if [[ "${PROCESS_MANAGER}" == "pm2" ]]; then
  DEPLOY_PATH="${DEPLOY_PATH}" pm2 startOrReload "${CURRENT_LINK}/deploy/ecosystem.config.cjs" --update-env
  pm2 save
elif [[ "${PROCESS_MANAGER}" == "systemd" ]]; then
  sudo systemctl restart smart-home-api smart-home-web smart-home-worker
else
  fail "Unsupported PROCESS_MANAGER='${PROCESS_MANAGER}'. Use 'pm2' or 'systemd'."
fi

if curl -fsS --max-time 5 "http://127.0.0.1:${API_PORT}/health/ready" >/dev/null 2>&1 && \
   curl -fsS --max-time 5 "http://127.0.0.1:${WEB_PORT}/health/live" >/dev/null 2>&1; then
  log "Rollback to ${TARGET_DIR} succeeded and passed health checks."
else
  fail "Rollback switched symlink, but health checks did not pass!"
fi

