module.exports = {
  apps: [
    {
      name: 'sievox-backend',
      cwd: '/var/www/sievox/backend',
      script: 'server.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'staging',
        PORT: '3101',
        MONGODB_URI: "mongodb://localhost:27017/buct_feedback",
        JWT_SECRET: "SIE_BUCT_SECURE_KEY_2026 # 请替换为一串随机长字符",
        JWT_EXPIRE: "7d",
        CORS_ORIGIN: 'https://sievox.cn'
      }
    }
  ]
};
