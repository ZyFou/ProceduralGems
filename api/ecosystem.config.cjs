module.exports = {
  apps: [
    {
      name: 'procedural-gems-api',
      cwd: __dirname,
      script: 'src/server.js',
      interpreter: 'node',
      // node:sqlite still prints an ExperimentalWarning on Node 22.
      node_args: '--disable-warning=ExperimentalWarning',
      // One process only: SQLite has a single writer and rate limits are in memory.
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      kill_timeout: 10_000,
      time: true,
      env: {
        NODE_ENV: 'development',
      },
      env_production: {
        NODE_ENV: 'production',
      },
    },
  ],
};
