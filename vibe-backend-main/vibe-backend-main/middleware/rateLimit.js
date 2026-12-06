import { getRedisClient } from '../config/redis.js';

/**
 * CRITICAL: Rate limiting happens BEFORE DB queries
 * This prevents DB load from spam/attacks
 */

/**
 * Rate limit middleware for messages
 * - 1 message per 2 seconds
 * - 30 messages per 10 minutes
 */
export const checkRateLimit = async (deviceId) => {
    const redis = getRedisClient();

    try {
        // Check 2-second rate limit (1 message per 2 seconds)
        const msgKey = `msg:${deviceId}`;
        const msgCount = await redis.incr(msgKey);

        if (msgCount === 1) {
            await redis.expire(msgKey, 2); // 2 seconds
        }

        if (msgCount > 1) {
            return {
                allowed: false,
                reason: 'Rate limit: 1 message per 2 seconds',
                retryAfter: 2
            };
        }

        // Check 10-minute rate limit (30 messages per 10 minutes)
        const msg10mKey = `msg10m:${deviceId}`;
        const msg10mCount = await redis.incr(msg10mKey);

        if (msg10mCount === 1) {
            await redis.expire(msg10mKey, 600); // 10 minutes
        }

        if (msg10mCount > 30) {
            return {
                allowed: false,
                reason: 'Rate limit: Maximum 30 messages per 10 minutes',
                retryAfter: 600
            };
        }

        return {
            allowed: true,
            remaining: {
                perSecond: 1 - msgCount,
                per10Min: 30 - msg10mCount
            }
        };

    } catch (error) {
        console.error('Rate limit check error:', error);
        // On error, allow the message (fail open)
        return { allowed: true };
    }
};

/**
 * Rate limit for room creation
 * - 1 room per 60 seconds
 * - 5 rooms per hour
 * 
 * SEPARATE from message limits (different resource cost)
 */
export const checkRoomCreationLimit = async (deviceId) => {
    const redis = getRedisClient();

    try {
        // Check 60-second rate limit (1 room per minute)
        const room60sKey = `room:${deviceId}`;
        const room60sCount = await redis.incr(room60sKey);

        if (room60sCount === 1) {
            await redis.expire(room60sKey, 60); // 60 seconds
        }

        if (room60sCount > 1) {
            return {
                allowed: false,
                reason: 'Rate limit: 1 room per minute',
                retryAfter: 60
            };
        }

        // Check 1-hour rate limit (5 rooms per hour)
        const room1hKey = `room1h:${deviceId}`;
        const room1hCount = await redis.incr(room1hKey);

        if (room1hCount === 1) {
            await redis.expire(room1hKey, 3600); // 1 hour
        }

        if (room1hCount > 5) {
            return {
                allowed: false,
                reason: 'Rate limit: Maximum 5 rooms per hour',
                retryAfter: 3600
            };
        }

        return {
            allowed: true,
            remaining: {
                perMinute: 1 - room60sCount,
                perHour: 5 - room1hCount
            }
        };

    } catch (error) {
        console.error('Room creation rate limit check error:', error);
        // On error, allow the creation (fail open)
        return { allowed: true };
    }
};

/**
 * Check if device is banned
 */
export const checkBan = async (deviceId) => {
    const redis = getRedisClient();

    try {
        const banKey = `ban:${deviceId}`;
        const banReason = await redis.get(banKey);

        if (banReason) {
            const ttl = await redis.ttl(banKey);
            return {
                banned: true,
                reason: banReason,
                expiresIn: ttl
            };
        }

        return { banned: false };

    } catch (error) {
        console.error('Ban check error:', error);
        return { banned: false };
    }
};

/**
 * Check if device is muted
 */
export const checkMute = async (deviceId) => {
    const redis = getRedisClient();

    try {
        const muteKey = `mute:${deviceId}`;
        const exists = await redis.exists(muteKey);

        if (exists) {
            const ttl = await redis.ttl(muteKey);
            return {
                muted: true,
                expiresIn: ttl
            };
        }

        return { muted: false };

    } catch (error) {
        console.error('Mute check error:', error);
        return { muted: false };
    }
};

/**
 * Ban a device for 24 hours
 */
export const banDevice = async (deviceId, reason = 'Multiple violations') => {
    const redis = getRedisClient();

    try {
        const banKey = `ban:${deviceId}`;
        await redis.setEx(banKey, 86400, reason); // 24 hours
        console.log(`🚫 Banned device ${deviceId} for 24h: ${reason}`);
        return true;
    } catch (error) {
        console.error('Ban device error:', error);
        return false;
    }
};

/**
 * Mute a device for 30 minutes
 */
export const muteDevice = async (deviceId) => {
    const redis = getRedisClient();

    try {
        const muteKey = `mute:${deviceId}`;
        await redis.setEx(muteKey, 1800, 'Muted for reports'); // 30 minutes
        console.log(`🔇 Muted device ${deviceId} for 30 minutes`);
        return true;
    } catch (error) {
        console.error('Mute device error:', error);
        return false;
    }
};
