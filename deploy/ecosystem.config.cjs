/* global module, process, require */
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require('node:path');

const deployPath = process.env.DEPLOY_PATH || '/var/www/smart-home-ai';
const currentDir = path.join(deployPath, 'current');
const logsDir = path.join(deployPath, 'shared', 'logs');

/**
 * PM2 Production Process Manager configuration for Smart Home SaaS.
 * Uses the `current/` symlink as `cwd` so atomic symlink switches work seamlessly
 * with `pm2 startOrReload deploy/ecosystem.config.cjs --update-env`.
 */
module.exports = {
  apps: [
    {
      name: 'smart-home-api',
      cwd: currentDir,
      script: 'apps/api/dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      exp_backoff_restart_delay: 500,
      max_memory_restart: '512M',
      kill_timeout: 10000,
      listen_timeout: 10000,
      merge_logs: true,
      out_file: path.join(logsDir, 'api-out.log'),
      error_file: path.join(logsDir, 'api-error.log'),
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'smart-home-web',
      cwd: currentDir,
      script: 'apps/web/server.mjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      exp_backoff_restart_delay: 500,
      max_memory_restart: '512M',
      kill_timeout: 10000,
      listen_timeout: 10000,
      merge_logs: true,
      out_file: path.join(logsDir, 'web-out.log'),
      error_file: path.join(logsDir, 'web-error.log'),
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'smart-home-worker',
      cwd: currentDir,
      script: 'apps/worker/dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      exp_backoff_restart_delay: 1000,
      max_memory_restart: '512M',
      kill_timeout: 20000,
      merge_logs: true,
      out_file: path.join(logsDir, 'worker-out.log'),
      error_file: path.join(logsDir, 'worker-error.log'),
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
