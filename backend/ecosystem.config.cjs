module.exports = {
  apps: [
    {
      name: "arc-ip-portal-api",
      cwd: __dirname,
      script: "src/server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      restart_delay: 3000,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
        PORT: "8200"
      }
    }
  ]
};
