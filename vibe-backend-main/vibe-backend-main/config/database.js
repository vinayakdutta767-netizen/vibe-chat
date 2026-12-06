import mongoose from 'mongoose';

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI, {
      // CONNECTION POOLING (NON-NEGOTIABLE for production)
      // Pools 10-50 connections ready to serve requests instantly
      maxPoolSize: 50,           // Max connections (handle 50 concurrent DB ops)
      minPoolSize: 10,           // Min connections (always-ready pool)

      // TIMEOUT SETTINGS (prevent hung connections under load)
      serverSelectionTimeoutMS: 5000,  // 5s to find a server
      socketTimeoutMS: 45000,          // 45s for slow queries
      connectTimeoutMS: 10000,         // 10s to establish connection

      // PERFORMANCE TUNING
      maxIdleTimeMS: 60000,      // Close idle connections after 60s
      waitQueueTimeoutMS: 10000, // 10s max wait for connection from pool

      // RELIABILITY
      retryWrites: true,         // Auto-retry failed writes
      retryReads: true,          // Auto-retry failed reads
      w: 'majority',             // Wait for majority acknowledgment

      // MONITORING
      heartbeatFrequencyMS: 10000, // Check server health every 10s
    });

    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
    console.log(`📊 Connection Pool: min=${10}, max=${50}`);

    // Handle connection events
    mongoose.connection.on('error', (err) => {
      console.error('❌ MongoDB connection error:', err);
    });

    mongoose.connection.on('disconnected', () => {
      console.log('⚠️  MongoDB disconnected');
    });

    return conn;
  } catch (error) {
    console.error('❌ MongoDB connection failed:', error.message);
    process.exit(1);
  }
};

export default connectDB;
