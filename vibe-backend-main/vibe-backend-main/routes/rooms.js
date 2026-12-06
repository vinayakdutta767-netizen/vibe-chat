import { Router } from 'express';
import Room from '../models/Room.js';
import { encodeGeohash, getNeighbors } from '../utils/geohash.js';
import { isValidDeviceId } from '../utils/deviceId.js';
import { getRedisClient } from '../config/redis.js';
import { checkRoomCreationLimit } from '../middleware/rateLimit.js';

const router = Router();

// Cache TTL: 20 seconds (balance between freshness and DB load)
const ROOM_CACHE_TTL = 20;

/**
 * GET /api/rooms?lat=X&lon=Y
 * Get nearby rooms based on user location
 * PERFORMANCE: Cluster-based Redis caching with 20s TTL
 * Cache key represents the FULL query (center + 8 neighbors)
 */
router.get('/', async (req, res) => {
  try {
    const { lat, lon } = req.query;

    // Validate inputs
    if (!lat || !lon) {
      return res.status(400).json({
        error: 'Latitude and longitude are required',
        example: '/api/rooms?lat=37.7749&lon=-122.4194'
      });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (isNaN(latitude) || isNaN(longitude)) {
      return res.status(400).json({ error: 'Invalid latitude or longitude format' });
    }

    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
      return res.status(400).json({ error: 'Latitude/longitude out of valid range' });
    }

    // Encode to geohash (precision 6 = ~1.2km cell)
    const geohash = encodeGeohash(latitude, longitude, 6);
    const device_id = req.headers['x-device-id'];

    // ROBUST LOCATION: Search current cell + 8 neighbors (~10km coverage)
    const searchHashes = getNeighbors(geohash);

    // CRITICAL: Build deterministic cluster key from ALL search hashes
    // This ensures cache key represents the FULL query, not just user location
    const sortedHashes = searchHashes.slice().sort();
    const clusterKey = sortedHashes.join(':');

    // REDIS CACHE: Check cache with cluster key
    const redis = getRedisClient();
    const cacheKey = `rooms:cluster:${clusterKey}`;

    let cachedData = null;
    try {
      cachedData = await redis.get(cacheKey);
    } catch (cacheError) {
      console.warn('⚠️ Redis cache read failed:', cacheError.message);
      // Continue to DB query if cache fails
    }

    let rooms;

    if (cachedData) {
      // CACHE HIT: Parse and use cached rooms
      rooms = JSON.parse(cachedData);
    } else {
      // CACHE MISS: Query DB and cache result
      // Find active rooms in geohash neighborhood
      rooms = await Room.find({
        geohash: { $in: searchHashes },
        expires_at: { $gt: new Date() }
      })
        .sort({ active_users: -1, created_at: -1 })
        .limit(50)
        .select('-__v')
        .lean();

      // Cache the result with cluster key (fire-and-forget, don't await)
      redis.setEx(cacheKey, ROOM_CACHE_TTL, JSON.stringify(rooms))
        .catch(err => console.warn('⚠️ Redis cache write failed:', err.message));
    }

    // ALWAYS include user's own active rooms (regardless of location)
    if (device_id && isValidDeviceId(device_id)) {
      const myRooms = await Room.find({
        created_by_device: device_id,
        expires_at: { $gt: new Date() }
      })
        .select('-__v')
        .lean();

      // Merge and deduplicate
      const roomMap = new Map();
      [...rooms, ...myRooms].forEach(room => {
        roomMap.set(room._id.toString(), room);
      });
      rooms = Array.from(roomMap.values());

      // Re-sort: user's rooms first, then by activity
      rooms.sort((a, b) => {
        const aIsMine = a.created_by_device === device_id;
        const bIsMine = b.created_by_device === device_id;
        if (aIsMine !== bIsMine) return aIsMine ? -1 : 1;

        if (b.active_users !== a.active_users) {
          return b.active_users - a.active_users;
        }
        return b.created_at - a.created_at;
      });
    }

    res.json({
      geohash,
      location: { latitude, longitude },
      count: rooms.length,
      rooms: rooms.map(room => ({
        id: room._id,
        title: room.title,
        description: room.description,
        tags: room.tags,
        active_users: room.active_users,
        expires_at: room.expires_at,
        created_at: room.created_at,
        // CRITICAL: Recalculate time_remaining FRESH (not from cache)
        // Cache may have stale time_remaining values
        time_remaining: Math.max(0, Math.floor((new Date(room.expires_at).getTime() - Date.now()) / 1000)),
        is_mine: device_id && room.created_by_device === device_id
      }))
    });

  } catch (error) {
    console.error('Error fetching rooms:', error);
    res.status(500).json({ error: 'Failed to fetch rooms', details: error.message, stack: error.stack });
  }
});

/**
 * POST /api/rooms
 * Create a new room
 * PERFORMANCE: Rate limiting happens FIRST (before DB queries)
 */
router.post('/', async (req, res) => {
  try {
    const { title, description, tags, lat, lon, expires_in_hours } = req.body;
    const device_id = req.headers['x-device-id'];

    // 1. Validate device ID (cheap check first)
    if (!device_id || !isValidDeviceId(device_id)) {
      return res.status(400).json({
        error: 'Valid X-Device-ID header is required',
        format: 'UUID v4 (e.g., 550e8400-e29b-41d4-a716-446655440000)'
      });
    }

    // 2. CRITICAL: Check rate limit BEFORE DB queries
    const rateLimitCheck = await checkRoomCreationLimit(device_id);
    if (!rateLimitCheck.allowed) {
      return res.status(429).json({
        error: rateLimitCheck.reason,
        retryAfter: rateLimitCheck.retryAfter
      });
    }

    // 3. Validate required fields
    if (!title || !lat || !lon || !expires_in_hours) {
      return res.status(400).json({
        error: 'Missing required fields',
        required: ['title', 'lat', 'lon', 'expires_in_hours']
      });
    }

    // Validate title
    if (title.length < 3 || title.length > 50) {
      return res.status(400).json({ error: 'Title must be between 3 and 50 characters' });
    }

    // Validate description
    if (description && description.length > 200) {
      return res.status(400).json({ error: 'Description must be 200 characters or less' });
    }

    // Validate tags
    if (tags && (!Array.isArray(tags) || tags.length > 5)) {
      return res.status(400).json({ error: 'Tags must be an array with maximum 5 items' });
    }

    if (tags && tags.some(tag => tag.length < 2 || tag.length > 20)) {
      return res.status(400).json({ error: 'Each tag must be between 2 and 20 characters' });
    }

    // Validate expiry
    const expiryHours = parseFloat(expires_in_hours);
    if (isNaN(expiryHours) || expiryHours < 1 || expiryHours > 12) {
      return res.status(400).json({ error: 'expires_in_hours must be between 1 and 12' });
    }

    // Check if device already has 2 active rooms (limit)
    const activeRoomCount = await Room.countActiveForDevice(device_id);
    if (activeRoomCount >= 2) {
      return res.status(429).json({
        error: 'Maximum 2 active rooms per device',
        current_active: activeRoomCount
      });
    }

    // Encode location to geohash
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);
    const geohash = encodeGeohash(latitude, longitude, 6);

    // Calculate expiry time
    const expires_at = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    // Create room
    const room = await Room.create({
      geohash,
      title: title.trim(),
      description: description ? description.trim() : '',
      tags: tags || [],
      expires_at,
      created_by_device: device_id,
      active_users: 0,
    });

    // CRITICAL: Invalidate ALL cluster caches after room creation
    // This prevents write-after-invalidate race conditions
    // New room will appear instantly on next request (cache miss -> DB query)
    try {
      const redis = getRedisClient();

      // Delete all cluster cache keys (fire-and-forget)
      // Pattern: rooms:cluster:*
      // This is safe because room creation rate << read rate
      redis.keys('rooms:cluster:*')
        .then(keys => {
          if (keys.length > 0) {
            return redis.del(keys);
          }
        })
        .then(() => console.log(`🗑️  All cluster caches invalidated after room creation`))
        .catch(err => console.warn('⚠️  Cache invalidation failed:', err.message));
    } catch (cacheError) {
      console.warn('⚠️  Cache invalidation error:', cacheError.message);
    }

    res.status(201).json({
      message: 'Room created successfully',
      room: {
        id: room._id,
        title: room.title,
        description: room.description,
        tags: room.tags,
        geohash: room.geohash,
        active_users: room.active_users,
        expires_at: room.expires_at,
        created_at: room.created_at,
      }
    });

  } catch (error) {
    console.error('Error creating room:', error);
    res.status(500).json({ error: 'Failed to create room' });
  }
});

/**
 * GET /api/rooms/:id
 * Get room details by ID
 */
router.get('/:id', async (req, res) => {
  try {
    const room = await Room.findById(req.params.id).select('-__v').lean();

    if (!room) {
      return res.status(404).json({ error: 'Room not found' });
    }

    // Check if expired
    if (room.expires_at < new Date()) {
      return res.status(410).json({ error: 'Room has expired' });
    }

    res.json({
      id: room._id,
      title: room.title,
      description: room.description,
      tags: room.tags,
      geohash: room.geohash,
      active_users: room.active_users,
      expires_at: room.expires_at,
      created_at: room.created_at,
      time_remaining: Math.max(0, Math.floor((room.expires_at - Date.now()) / 1000))
    });

  } catch (error) {
    console.error('Error fetching room:', error);

    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid room ID format' });
    }

    res.status(500).json({ error: 'Failed to fetch room' });
  }
});

export default router;
