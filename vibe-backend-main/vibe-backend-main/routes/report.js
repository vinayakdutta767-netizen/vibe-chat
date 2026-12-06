import { Router } from 'express';
import Message from '../models/Message.js';
import { getRedisClient } from '../config/redis.js';
import { banDevice, muteDevice } from '../middleware/rateLimit.js';
import { isValidDeviceId } from '../utils/deviceId.js';

const router = Router();

/**
 * POST /api/report
 * Report a message for abuse/spam
 */
router.post('/', async (req, res) => {
    try {
        const { message_id, reason } = req.body;
        const reporter_device_id = req.headers['x-device-id'];

        // Validate reporter device ID
        if (!reporter_device_id || !isValidDeviceId(reporter_device_id)) {
            return res.status(400).json({
                error: 'Valid X-Device-ID header is required'
            });
        }

        // Validate message_id
        if (!message_id) {
            return res.status(400).json({ error: 'message_id is required' });
        }

        // Validate reason
        const validReasons = ['spam', 'abuse', 'inappropriate', 'harassment'];
        if (reason && !validReasons.includes(reason)) {
            return res.status(400).json({
                error: 'Invalid reason',
                valid_reasons: validReasons
            });
        }

        // Find the message
        const message = await Message.findById(message_id);
        if (!message) {
            return res.status(404).json({ error: 'Message not found' });
        }

        // Can't report your own messages
        if (message.device_id === reporter_device_id) {
            return res.status(400).json({ error: 'Cannot report your own messages' });
        }

        const redis = getRedisClient();

        // Check if user already reported this message
        const reporterKey = `report:${message_id}:${reporter_device_id}`;
        const alreadyReported = await redis.exists(reporterKey);

        if (alreadyReported) {
            return res.status(400).json({ error: 'You have already reported this message' });
        }

        // Mark that this user reported this message (prevent duplicate reports)
        await redis.setEx(reporterKey, 86400, '1'); // 24 hours

        // Increment report count in Redis
        const reportKey = `report:${message_id}`;
        const reportCount = await redis.incr(reportKey);
        await redis.expire(reportKey, 86400); // 24 hours

        // Update message report count in MongoDB
        await Message.findByIdAndUpdate(message_id, { report_count: reportCount });

        let action = null;

        // Apply thresholds
        if (reportCount >= 10) {
            // 10 reports → Ban device for 24 hours
            await banDevice(message.device_id, 'Multiple reports (10+)');
            action = 'banned_24h';

        } else if (reportCount >= 5) {
            // 5 reports → Mute device for 30 minutes
            await muteDevice(message.device_id);
            action = 'muted_30m';

        } else if (reportCount >= 3) {
            // 3 reports → Hide message
            await Message.findByIdAndUpdate(message_id, { is_hidden: true });
            action = 'hidden';
        }

        console.log(`🚨 Message ${message_id} reported (${reportCount} total) - Action: ${action || 'none'}`);

        res.json({
            message: 'Report submitted successfully',
            report_count: reportCount,
            action,
            thresholds: {
                hide: 3,
                mute: 5,
                ban: 10
            }
        });

    } catch (error) {
        console.error('Report error:', error);

        if (error.name === 'CastError') {
            return res.status(400).json({ error: 'Invalid message ID format' });
        }

        res.status(500).json({ error: 'Failed to submit report' });
    }
});

/**
 * GET /api/report/stats/:message_id
 * Get report statistics for a message (for testing/debugging)
 */
router.get('/stats/:message_id', async (req, res) => {
    try {
        const { message_id } = req.params;

        const message = await Message.findById(message_id).select('report_count is_hidden device_id');
        if (!message) {
            return res.status(404).json({ error: 'Message not found' });
        }

        const redis = getRedisClient();
        const reportKey = `report:${message_id}`;
        const redisCount = await redis.get(reportKey);

        res.json({
            message_id,
            report_count: message.report_count,
            redis_count: parseInt(redisCount || 0),
            is_hidden: message.is_hidden,
            device_id: message.device_id
        });

    } catch (error) {
        console.error('Report stats error:', error);
        res.status(500).json({ error: 'Failed to get report stats' });
    }
});

export default router;
