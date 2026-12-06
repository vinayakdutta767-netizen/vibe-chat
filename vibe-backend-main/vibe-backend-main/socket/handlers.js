import Room from '../models/Room.js';
import Message from '../models/Message.js';
import { checkRateLimit, checkBan, checkMute } from '../middleware/rateLimit.js';

/**
 * Setup Socket.IO event handlers
 */
export const setupSocketHandlers = (io) => {

    io.on('connection', (socket) => {
        const deviceId = socket.handshake.auth.device_id;

        if (!deviceId) {
            console.log('❌ Connection rejected: No device_id');
            socket.disconnect();
            return;
        }

        console.log(`✅ User connected: ${deviceId.substring(0, 8)}...`);

        // Track user's rooms for cleanup on disconnect
        socket.userData = {
            deviceId,
            rooms: new Set()
        };

        /**
         * JOIN_ROOM event
         * User joins a chat room
         */
        socket.on('join_room', async ({ room_id }) => {
            try {
                if (!room_id) {
                    socket.emit('error', { message: 'room_id is required' });
                    return;
                }

                // Verify room exists and is active
                const room = await Room.findById(room_id);

                if (!room) {
                    socket.emit('error', { message: 'Room not found' });
                    return;
                }

                if (!room.isActive()) {
                    socket.emit('error', { message: 'Room has expired' });
                    return;
                }

                // Join the socket room
                socket.join(room_id);
                socket.userData.rooms.add(room_id);

                // Increment active users
                await Room.findByIdAndUpdate(room_id, { $inc: { active_users: 1 } });

                const updatedRoom = await Room.findById(room_id);

                // Notify user they joined
                socket.emit('joined_room', {
                    room_id,
                    active_users: updatedRoom.active_users
                });

                // Broadcast updated user count to everyone in room
                io.to(room_id).emit('user_count_update', {
                    room_id,
                    count: updatedRoom.active_users
                });

                // Send recent messages to the user
                const messages = await Message.getRoomMessages(room_id, 50);
                socket.emit('message_history', {
                    room_id,
                    messages: messages.reverse() // Oldest first
                });

                console.log(`📍 Device ${deviceId.substring(0, 8)}... joined room ${room_id}`);

            } catch (error) {
                console.error('join_room error:', error);
                socket.emit('error', { message: 'Failed to join room' });
            }
        });

        /**
         * LEAVE_ROOM event
         * User leaves a chat room
         */
        socket.on('leave_room', async ({ room_id }) => {
            try {
                if (!room_id) return;

                socket.leave(room_id);
                socket.userData.rooms.delete(room_id);

                // Decrement active users
                const room = await Room.findByIdAndUpdate(
                    room_id,
                    { $inc: { active_users: -1 } },
                    { new: true }
                );

                if (room) {
                    // Ensure active_users doesn't go negative
                    if (room.active_users < 0) {
                        await Room.findByIdAndUpdate(room_id, { active_users: 0 });
                    }

                    // Broadcast updated user count
                    io.to(room_id).emit('user_count_update', {
                        room_id,
                        count: Math.max(0, room.active_users)
                    });
                }

                console.log(`👋 Device ${deviceId.substring(0, 8)}... left room ${room_id}`);

            } catch (error) {
                console.error('leave_room error:', error);
            }
        });

        /**
         * SEND_MESSAGE event
         * User sends a message to a room
         */
        socket.on('send_message', async ({ room_id, text, username, color }) => {
            try {
                if (!room_id || !text || !username || !color) {
                    socket.emit('error', { message: 'room_id, text, username, and color are required' });
                    return;
                }
                if (text.trim().length === 0) {
                    socket.emit('error', { message: 'Message cannot be empty' });
                    return;
                }

                if (text.length > 500) {
                    socket.emit('error', { message: 'Message too long (max 500 characters)' });
                    return;
                }

                // 1. Check if banned
                const banCheck = await checkBan(deviceId);
                if (banCheck.banned) {
                    // Silent block - don't tell them they're banned
                    console.log(`🚫 Banned user ${deviceId.substring(0, 8)}... tried to send message`);
                    return;
                }

                // 2. Check if muted
                const muteCheck = await checkMute(deviceId);
                if (muteCheck.muted) {
                    socket.emit('error', {
                        message: `You are temporarily muted for ${Math.ceil(muteCheck.expiresIn / 60)} minutes`,
                        muted: true,
                        expiresIn: muteCheck.expiresIn
                    });
                    return;
                }

                // 3. Check rate limit
                const rateLimit = await checkRateLimit(deviceId);
                if (!rateLimit.allowed) {
                    socket.emit('error', {
                        message: rateLimit.reason,
                        rateLimited: true,
                        retryAfter: rateLimit.retryAfter
                    });
                    return;
                }

                // 4. Verify room exists and is active
                const room = await Room.findById(room_id);
                if (!room || !room.isActive()) {
                    socket.emit('error', { message: 'Room not found or expired' });
                    return;
                }

                // 5. Create message
                const message = await Message.create({
                    room_id,
                    geohash: room.geohash,
                    device_id: deviceId,
                    username: username.trim(),
                    color: color.trim(),
                    text: text.trim(),
                    expires_at: room.expires_at
                });

                // 6. Broadcast to all users in the room
                io.to(room_id).emit('new_message', {
                    id: message._id,
                    room_id: message.room_id,
                    username: message.username,
                    color: message.color,
                    text: message.text,
                    created_at: message.created_at
                });

                console.log(`💬 Message in room ${room_id}: ${text.substring(0, 30)}...`);

            } catch (error) {
                console.error('send_message error:', error);
                socket.emit('error', { message: 'Failed to send message' });
            }
        });

        /**
         * DISCONNECT event
         * User disconnects from socket
         */
        socket.on('disconnect', async () => {
            try {
                // Decrement active users for all rooms the user was in
                for (const room_id of socket.userData.rooms) {
                    const room = await Room.findByIdAndUpdate(
                        room_id,
                        { $inc: { active_users: -1 } },
                        { new: true }
                    );

                    if (room && room.active_users >= 0) {
                        io.to(room_id).emit('user_count_update', {
                            room_id,
                            count: Math.max(0, room.active_users)
                        });
                    }
                }

                console.log(`👋 User disconnected: ${deviceId.substring(0, 8)}...`);

            } catch (error) {
                console.error('disconnect cleanup error:', error);
            }
        });

    });
};
