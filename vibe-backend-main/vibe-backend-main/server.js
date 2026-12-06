import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server } from 'socket.io';
import connectDB from './config/database.js';
import { connectRedis } from './config/redis.js';
import { setupSocketHandlers } from './socket/handlers.js';

// Load environment variables
dotenv.config();

// Initialize Express app
const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 3001;

// Initialize Socket.IO with production-safe config
const io = new Server(httpServer, {
  transports: ['websocket'],
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: false,
  },
  pingTimeout: 20000,    // 20s - client must respond to ping
  pingInterval: 25000,   // 25s - server pings client
  upgradeTimeout: 10000, // 10s max to upgrade connection
  maxHttpBufferSize: 1e6, // 1MB max message size
  allowEIO3: false,      // Disable Engine.IO v3 compat (use v4 only)
});

// Middleware
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: false,
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${req.method} ${req.path}`);
  next();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// API Routes
import roomRoutes from './routes/rooms.js';
import reportRoutes from './routes/report.js';
app.use('/api/rooms', roomRoutes);
app.use('/api/report', reportRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('❌ Error:', err);

  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start server
const startServer = async () => {
  try {
    // Connect to databases
    await connectDB();
    await connectRedis();

    // Setup Socket.IO handlers
    setupSocketHandlers(io);
    console.log('✅ Socket.IO handlers initialized');

    // Start HTTP server (handles both Express and Socket.IO)
    httpServer.listen(PORT, () => {
      console.log(`\n🚀 Server running on http://localhost:${PORT}`);
      console.log(`⚡ Socket.IO enabled`);
      console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`\n🔥 Ready to handle 1M users!\n`);
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// Handle graceful shutdown
process.on('SIGTERM', () => {
  console.log('\n⚠️  SIGTERM received, shutting down gracefully...');
  process.exit(0);
});

// process.on('SIGINT', () => {
//   console.log('\n⚠️  SIGINT received, shutting down gracefully...');
//   process.exit(0);
// });

// Start the server
startServer();

export default app;
