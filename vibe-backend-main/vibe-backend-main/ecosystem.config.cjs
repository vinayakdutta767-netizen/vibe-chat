/**
 * PM2 Ecosystem Configuration
 * 
 * CRITICAL: Cluster mode multiplies your socket capacity by CPU cores
 * Example: 4 cores = 4 workers = 4x capacity without code changes
 * 
 * Run with: pm2 start ecosystem.config.js
 * Monitor: pm2 monit
 * Logs: pm2 logs
 * Stop: pm2 stop all
 */

module.exports = {
    apps: [
        {
            // App identification
            name: 'vibe-server',
            script: './server.js',

            // CLUSTER MODE: Run one instance per CPU core
            // This is THE difference between 100 users and 1000 users
            instances: 'max', // Auto-detect CPU count (4 cores = 4 workers)
            exec_mode: 'cluster',

            // Environment
            env: {
                NODE_ENV: 'production',
                PORT: 3001,
            },
            env_development: {
                NODE_ENV: 'development',
                PORT: 3001,
            },

            // RESTART POLICY (keep app alive under load)
            watch: false, // Disable in production (causes restart loops under high load)
            max_memory_restart: '500M', // Restart if worker exceeds 500MB (prevents memory leaks)

            // AUTO-RESTART on crash
            autorestart: true,
            max_restarts: 10,        // Max 10 restarts...
            min_uptime: '10s',       // ...within 10 seconds (prevents restart loops)
            restart_delay: 1000,     // 1s delay between restarts

            // GRACEFUL SHUTDOWN
            kill_timeout: 5000,      // 5s to finish pending requests before force-kill
            listen_timeout: 3000,    // 3s for new workers to start listening

            // LOGGING
            error_file: './logs/err.log',
            out_file: './logs/out.log',
            log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
            merge_logs: true,        // Combine logs from all workers

            // MONITORING
            instance_var: 'INSTANCE_ID', // Env var to identify worker in logs
        },
    ],
};
