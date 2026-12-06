import { io } from 'socket.io-client';
import { randomUUID } from 'crypto';

const API_URL = 'http://localhost:3001';
const DEVICE_ID = randomUUID();

console.log('🧪 Starting Integration Tests\n');
console.log('='.repeat(60));

let testsPassed = 0;
let testsFailed = 0;

const log = (emoji, message) => console.log(`${emoji} ${message}`);
const pass = (test) => {
    testsPassed++;
    log('✅', `PASS: ${test}`);
};
const fail = (test, error) => {
    testsFailed++;
    log('❌', `FAIL: ${test} - ${error}`);
};

// Test 1: Create a room
async function testCreateRoom() {
    try {
        const response = await fetch(`${API_URL}/api/rooms`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Device-ID': DEVICE_ID
            },
            body: JSON.stringify({
                title: 'Integration Test Room',
                description: 'Auto-generated test room',
                tags: ['test', 'integration'],
                lat: 57.648,
                lon: 10.410,
                expires_in_hours: 1
            })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(`HTTP ${response.status}: ${JSON.stringify(errorData)}`);
        }

        const data = await response.json();

        if (!data.room || !data.room.id) throw new Error(`Invalid room data: ${JSON.stringify(data)}`);

        pass('Create room via API');
        return data.room.id;
    } catch (error) {
        fail('Create room via API', error.message);
        return null;
    }
}

// Test 2: Get room details
async function testGetRoom(roomId) {
    try {
        const response = await fetch(`${API_URL}/api/rooms/${roomId}`);

        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const room = await response.json();

        if (room.id !== roomId) throw new Error(`Room ID mismatch: expected ${roomId}, got ${room.id}`);
        if (!room.expires_at) throw new Error('Missing expires_at');

        pass('Get room details via API');
        return room;
    } catch (error) {
        fail('Get room details via API', error.message);
        return null;
    }
}

// Test 3-8: Socket.IO tests
async function testSocketIO(roomId) {
    return new Promise((resolve) => {
        const socket = io(API_URL, {
            auth: { device_id: DEVICE_ID }
        });

        const tests = {
            connect: false,
            joinRoom: false,
            messageHistory: false,
            sendMessage: false,
            receiveMessage: false,
            userCount: false
        };

        let messageTimeout;

        socket.on('connect', () => {
            tests.connect = true;
            pass('Socket.IO connection');

            socket.emit('join_room', { room_id: roomId });
        });

        socket.on('joined_room', (data) => {
            if (data.room_id === roomId) {
                tests.joinRoom = true;
                pass('Join room event');
            } else {
                fail('Join room event', 'Room ID mismatch');
            }
        });

        socket.on('message_history', (data) => {
            if (Array.isArray(data.messages)) {
                tests.messageHistory = true;
                pass('Message history event');

                // Send test message
                setTimeout(() => {
                    socket.emit('send_message', {
                        room_id: roomId,
                        text: 'Integration test message',
                        username: 'TestUser',
                        color: '#FF5733'
                    });
                }, 100);
            } else {
                fail('Message history event', 'Invalid messages array');
            }
        });

        socket.on('new_message', (message) => {
            clearTimeout(messageTimeout);

            // Verify message structure
            if (!message.id || !message.text || !message.created_at) {
                fail('Receive message event', 'Missing required fields');
            } else if (message.text === 'Integration test message') {
                tests.sendMessage = true;
                tests.receiveMessage = true;
                pass('Send message event');
                pass('Receive message with correct fields (text, created_at)');

                // Verify date parsing
                const date = new Date(message.created_at);
                if (isNaN(date.getTime())) {
                    fail('Message timestamp parsing', 'Invalid Date');
                } else {
                    pass('Message timestamp parsing (not "Invalid Date")');
                }
            }

            // Cleanup and resolve after a short delay
            setTimeout(() => {
                socket.disconnect();
                resolve(tests);
            }, 500);
        });

        socket.on('user_count_update', (data) => {
            if (typeof data.count === 'number') {
                tests.userCount = true;
                pass('User count update event');
            }
        });

        socket.on('error', (data) => {
            if (data.rateLimited) {
                // Rate limit is expected behavior
                log('⚠️', `Rate limited (expected): ${data.message}`);
            } else {
                fail('Socket error handler', data.message);
            }
        });

        // Timeout after 10 seconds
        messageTimeout = setTimeout(() => {
            if (!tests.receiveMessage) {
                fail('Receive message event', 'Timeout - message not received');
            }
            socket.disconnect();
            resolve(tests);
        }, 10000);
    });
}

// Test 9: Rate limiting
async function testRateLimiting(roomId) {
    return new Promise((resolve) => {
        const socket = io(API_URL, {
            auth: { device_id: randomUUID() }
        });

        let rateLimitTriggered = false;

        socket.on('connect', () => {
            socket.emit('join_room', { room_id: roomId });
        });

        socket.on('joined_room', () => {
            // Send two messages rapidly
            socket.emit('send_message', {
                room_id: roomId,
                text: 'Message 1',
                username: 'RateTest',
                color: '#00FF00'
            });

            socket.emit('send_message', {
                room_id: roomId,
                text: 'Message 2',
                username: 'RateTest',
                color: '#00FF00'
            });
        });

        socket.on('error', (data) => {
            if (data.rateLimited) {
                rateLimitTriggered = true;
                pass('Rate limiting (1 msg per 2 seconds)');
                socket.disconnect();
                resolve();
            }
        });

        setTimeout(() => {
            if (!rateLimitTriggered) {
                fail('Rate limiting', 'Not triggered');
            }
            socket.disconnect();
            resolve();
        }, 3000);
    });
}

// Run all tests
async function runTests() {
    console.log('\n📋 Test Suite: API & Socket.IO Integration\n');

    // API Tests
    const roomId = await testCreateRoom();
    if (!roomId) {
        log('⚠️', 'Skipping remaining tests - room creation failed');
        printSummary();
        return;
    }

    await testGetRoom(roomId);

    console.log('');

    // Socket.IO Tests
    await testSocketIO(roomId);

    console.log('');

    // Rate Limiting Test
    await testRateLimiting(roomId);

    console.log('');
    printSummary();
}

function printSummary() {
    console.log('='.repeat(60));
    console.log('\n📊 Test Summary\n');
    console.log(`✅ Passed: ${testsPassed}`);
    console.log(`❌ Failed: ${testsFailed}`);
    console.log(`📈 Total:  ${testsPassed + testsFailed}`);

    if (testsFailed === 0) {
        console.log('\n🎉 All tests passed!\n');
    } else {
        console.log('\n⚠️  Some tests failed. Review errors above.\n');
    }

    process.exit(testsFailed > 0 ? 1 : 0);
}

// Execute
runTests().catch(error => {
    console.error('\n💥 Test suite crashed:', error);
    process.exit(1);
});
