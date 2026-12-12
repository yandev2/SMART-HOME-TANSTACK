#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Smart Home SaaS — Atomic Release Deployment Script (current / releases / shared)
# Usage:
#   DEPLOY_PATH=/var/www/smart-home-ai \
#   RELEASE_NAME=20261213_001000_abcdef1 \
#   TARBALL_PATH=/tmp/smart-home-release.tar.gz \
#   PROCESS_MANAGER=pm2 \
#   KEEP_RELEASES=5 \
#   bash deploy-release.sh
# ==============================================================================

DEPLOY_PATH="${DEPLOY_PATH:?DEPLOY_PATH is required (e.g. /var/www/smart-home-ai)}"
RELEASE_NAME="${RELEASE_NAME:?RELEASE_NAME is required}"
TARBALL_PATH="${TARBALL_PATH:?TARBALL_PATH is required}"
PROCESS_MANAGER="${PROCESS_MANAGER:-pm2}"
KEEP_RELEASES="${KEEP_RELEASES:-5}"
API_PORT="${API_PORT:-4100}"
WEB_PORT="${WEB_PORT:-3200}"
HEALTH_TIMEOUT_SEC="${HEALTH_TIMEOUT_SEC:-30}"

RELEASES_DIR="${DEPLOY_PATH}/releases"
SHARED_DIR="${DEPLOY_PATH}/shared"
CURRENT_LINK="${DEPLOY_PATH}/current"
RELEASE_DIR="${RELEASES_DIR}/${RELEASE_NAME}"

log() {
  printf '[%s] [deploy] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"
}

fail() {
  printf '[%s] [deploy:ERROR] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
  exit 1
}

reload_services() {
  if [[ "${PROCESS_MANAGER}" == "pm2" ]]; then
    log "Reloading services via PM2..."
    DEPLOY_PATH="${DEPLOY_PATH}" pm2 startOrReload "${CURRENT_LINK}/deploy/ecosystem.config.cjs" --update-env
    pm2 save
  elif [[ "${PROCESS_MANAGER}" == "systemd" ]]; then
    log "Restarting services via systemd..."
    sudo systemctl restart smart-home-api smart-home-web smart-home-worker
  else
    fail "Unsupported PROCESS_MANAGER='${PROCESS_MANAGER}'. Use 'pm2' or 'systemd'."
  fi
}

wait_for_health() {
  local api_url="http://127.0.0.1:${API_PORT}/health/ready"
  local web_url="http://127.0.0.1:${WEB_PORT}/health/live"
  local elapsed=0

  log "Verifying health endpoints (${api_url} & ${web_url})..."
  while (( elapsed < HEALTH_TIMEOUT_SEC )); do
    if curl -fsS --max-time 3 "${api_url}" >/dev/null 2>&1 && \
       curl -fsS --max-time 3 "${web_url}" >/dev/null 2>&1; then
      log "Health checks PASSED (${elapsed}s)."
      return 0
    fi
    sleep 2
    elapsed=$((elapsed + 2))
  done

  log "Health checks FAILED! Diagnostic details:"
  log "--- API (${api_url}) ---"
  curl -i -sS --max-time 3 "${api_url}" || true
  log "--- WEB (${web_url}) ---"
  curl -i -sS --max-time 3 "${web_url}" || true
  log "--- Last 20 lines of api-error.log ---"
  tail -n 20 "${SHARED_DIR}/logs/api-error.log" 2>/dev/null || true
  log "--- Last 20 lines of web-error.log ---"
  tail -n 20 "${SHARED_DIR}/logs/web-error.log" 2>/dev/null || true

  return 1
}

atomic_switch_current() {
  local target_dir="$1"
  local tmp_link="${DEPLOY_PATH}/.current_tmp_${RANDOM}"
  ln -sfn "${target_dir}" "${tmp_link}"
  mv -Tf "${tmp_link}" "${CURRENT_LINK}"
}

# 1. Prepare directory skeleton
mkdir -p "${RELEASES_DIR}" "${SHARED_DIR}/storage" "${SHARED_DIR}/logs"

if [[ ! -f "${SHARED_DIR}/.env" ]]; then
  fail "Missing ${SHARED_DIR}/.env! Provision production environment variables before deploying."
fi

# Read API_PORT & WEB_PORT from shared/.env if present
ENV_API_PORT="$(grep -E '^API_PORT=' "${SHARED_DIR}/.env" | tail -n1 | cut -d'=' -f2- | tr -d '"\r ' || true)"
ENV_WEB_PORT="$(grep -E '^WEB_PORT=' "${SHARED_DIR}/.env" | tail -n1 | cut -d'=' -f2- | tr -d '"\r ' || true)"
API_PORT="${ENV_API_PORT:-${API_PORT}}"
WEB_PORT="${ENV_WEB_PORT:-${WEB_PORT}}"

if [[ ! -f "${TARBALL_PATH}" ]]; then
  fail "Release tarball not found at ${TARBALL_PATH}"
fi

# Record previous active release for instant rollback if needed
PREVIOUS_RELEASE=""
if [[ -L "${CURRENT_LINK}" ]]; then
  PREVIOUS_RELEASE="$(readlink -f "${CURRENT_LINK}" || true)"
  log "Previous active release: ${PREVIOUS_RELEASE}"
fi

# 2. Extract release tarball into releases/<RELEASE_NAME>
log "Extracting release into ${RELEASE_DIR}..."
rm -rf "${RELEASE_DIR}"
mkdir -p "${RELEASE_DIR}"
tar -xzf "${TARBALL_PATH}" -C "${RELEASE_DIR}"
rm -f "${TARBALL_PATH}"

# 3. Symlink shared persistent assets (.env & local storage)
log "Linking shared/.env and shared/storage..."
ln -sfn "${SHARED_DIR}/.env" "${RELEASE_DIR}/.env"
ln -sfn "${SHARED_DIR}/storage" "${RELEASE_DIR}/storage"

# 4. Install production dependencies if not pre-bundled in tarball
if [[ ! -d "${RELEASE_DIR}/node_modules" ]]; then
  log "Installing production dependencies via pnpm --prod --frozen-lockfile..."
  (
    cd "${RELEASE_DIR}"
    pnpm install --prod --frozen-lockfile
  )
fi

# 5. Execute idempotent PostgreSQL migrations BEFORE switching current symlink
log "Running database migrations from ${RELEASE_DIR}..."
(
  cd "${RELEASE_DIR}"
  node packages/db/dist/migrate.js
)

# 6. Atomic symlink switch (`current` -> new release)
log "Switching ${CURRENT_LINK} -> ${RELEASE_DIR} atomically..."
atomic_switch_current "${RELEASE_DIR}"

# 7. Reload application processes (API, Web SSR, Worker)
reload_services

# 8. Post-switch health verification with automatic rollback on failure
if ! wait_for_health; then
  log "Health check FAILED after switching to ${RELEASE_NAME}!"
  if [[ -n "${PREVIOUS_RELEASE}" && -d "${PREVIOUS_RELEASE}" ]]; then
    log "Initiating AUTOMATIC ROLLBACK to ${PREVIOUS_RELEASE}..."
    atomic_switch_current "${PREVIOUS_RELEASE}"
    reload_services
    if wait_for_health; then
      log "Automatic rollback succeeded. Previous release is healthy."
    else
      log "CRITICAL: Automatic rollback health check also failed! Immediate manual intervention required."
    fi
  fi
  fail "Deployment of ${RELEASE_NAME} aborted due to failed health checks."
fi

# 9. Prune old releases (keep newest KEEP_RELEASES)
log "Pruning old releases (keeping latest ${KEEP_RELEASES})..."
mapfile -t ALL_RELEASES < <(find "${RELEASES_DIR}" -mindepth 1 -maxdepth 1 -type d | sort -r)
if (( ${#ALL_RELEASES[@]} > KEEP_RELEASES )); then
  for old_dir in "${ALL_RELEASES[@]:KEEP_RELEASES}"; do
    if [[ "${old_dir}" != "${RELEASE_DIR}" ]]; then
      log "Removing old release: ${old_dir}"
      rm -rf "${old_dir}"
    fi
  done
fi

log "Deployment of ${RELEASE_NAME} completed cleanly."

