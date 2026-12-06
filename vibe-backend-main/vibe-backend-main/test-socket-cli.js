import { io } from 'socket.io-client';

const ROOM_ID = '697057575cc727419810ab29'; // Test room
const DEVICE_ID = '550e8400-e29b-41d4-a716-446655440077';

console.log('🔌 Connecting to Socket.IO server...\n');

const socket = io('http://localhost:3001', {
    auth: { device_id: DEVICE_ID }
});

socket.on('connect', () => {
    console.log('✅ Connected to server');
    console.log(`📱 Device ID: ${DEVICE_ID}\n`);

    // Join the test room
    console.log(`📍 Joining room: ${ROOM_ID}`);
    socket.emit('join_room', { room_id: ROOM_ID });
});

socket.on('joined_room', (data) => {
    console.log(`✅ Joined room successfully`);
    console.log(`👥 Active users: ${data.active_users}\n`);

    // Send a test message after 1 second
    setTimeout(() => {
        console.log('💬 Sending test message...');
        socket.emit('send_message', {
            room_id: ROOM_ID,
            text: 'Hello from Node.js test script! 🚀'
        });
    }, 1000);

    // Try to send another message immediately (should be rate limited)
    setTimeout(() => {
        console.log('💬 Sending second message (should be rate limited)...');
        socket.emit('send_message', {
            room_id: ROOM_ID,
            text: 'This should be blocked by rate limit'
        });
    }, 1500);

    // Send third message after 3 seconds (should work)
    setTimeout(() => {
        console.log('💬 Sending third message (after rate limit expires)...');
        socket.emit('send_message', {
            room_id: ROOM_ID,
            text: 'Rate limit expired, this should work ✅'
        });
    }, 4000);
});

socket.on('user_count_update', (data) => {
    console.log(`👥 User count updated: ${data.count}`);
});

socket.on('message_history', (data) => {
    console.log(`\n📚 Loaded ${data.messages.length} previous messages:`);
    data.messages.forEach(msg => {
        console.log(`  [${new Date(msg.created_at).toLocaleTimeString()}] ${msg.username}: ${msg.text}`);
    });
    console.log('');
});

socket.on('new_message', (message) => {
    const isMe = message.username.includes(DEVICE_ID.substring(0, 6));
    const prefix = isMe ? '📤' : '📥';
    console.log(`${prefix} ${message.username}: ${message.text}`);
});

socket.on('error', (data) => {
    console.error(`❌ Error: ${data.message}`);
    if (data.rateLimited) {
        console.log(`⏱️  Retry after ${data.retryAfter} seconds`);
    }
});

socket.on('disconnect', () => {
    console.log('\n👋 Disconnected from server');
});

// Keep script running for 10 seconds to see messages
setTimeout(() => {
    console.log('\n✅ Test complete. Disconnecting...');
    socket.disconnect();
    process.exit(0);
}, 10000);

console.log('⏳ Running test for 10 seconds...\n');
