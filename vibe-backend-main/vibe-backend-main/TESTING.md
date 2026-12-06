# Socket.IO Testing Guide

## ✅ Features Implemented

### Socket.IO Events

- ✅ `connect` - Client connects with device_id
- ✅ `join_room` - Join a chat room
- ✅ `leave_room` - Leave a chat room
- ✅ `send_message` - Send message to room
- ✅ `disconnect` - Auto cleanup on disconnect
- ✅ `new_message` - Broadcast to all users in room
- ✅ `user_count_update` - Real-time active user tracking
- ✅ `message_history` - Load last 50 messages on join

### Middleware & Protection

- ✅ **Rate Limiting**
  - 1 message per 2 seconds
  - 30 messages per 10 minutes
  - Redis-based tracking
- ✅ **Ban System**
  - Device ban for 24 hours
  - Silent block (user not notified)
  - Stored in Redis with TTL
- ✅ **Mute System**
  - Device mute for 30 minutes
  - User notified with countdown
  - Stored in Redis with TTL

### Report System

- ✅ **POST /api/report**
  - 3 reports → Hide message
  - 5 reports → Mute device (30 min)
  - 10 reports → Ban device (24 hours)
  - Prevent duplicate reports
  - Track in Redis + MongoDB

---

## 🧪 Test the Socket.IO Server

### Method 1: Use Test HTML Client

1. Open test client in browser:

   ```
   http://localhost:3001/test-socket.html
   ```

   (If server is running, you can also open: `d:\project1\app1\server\test-socket.html`)

2. Click "Connect" button
3. Enter a room ID from previous API test: `69705474d742db011b59e2c0`
4. Click "Join Room"
5. Type a message and click "Send Message"
6. Open same page in another tab/window to test multi-user

### Method 2: Use Node.js Script

Create `test-socket.js`:

```javascript
import { io } from "socket.io-client";

const socket = io("http://localhost:3001", {
  auth: { device_id: "550e8400-e29b-41d4-a716-446655440099" },
});

socket.on("connect", () => {
  console.log("✅ Connected");

  // Join room
  socket.emit("join_room", { room_id: "69705474d742db011b59e2c0" });
});

socket.on("joined_room", (data) => {
  console.log("📍 Joined room:", data);

  // Send message
  socket.emit("send_message", {
    room_id: data.room_id,
    text: "Hello from test script!",
  });
});

socket.on("new_message", (msg) => {
  console.log(`💬 ${msg.username}: ${msg.text}`);
});

socket.on("error", (err) => {
  console.error("❌ Error:", err);
});
```

Run: `node test-socket.js`

---

## 🧪 Test Rate Limiting

**Test 1: Send 2 messages quickly (should block 2nd)**

```javascript
socket.emit("send_message", { room_id: "xxx", text: "Message 1" });
socket.emit("send_message", { room_id: "xxx", text: "Message 2" }); // Blocked!
```

Expected: Second message blocked with error "Rate limit: 1 message per 2 seconds"

**Test 2: Send 31 messages in 10 minutes**

Loop 31 times with 3-second delay between each. The 31st should be blocked.

---

## 🧪 Test Report System

### Step 1: Create a room and send a message

```bash
# Create room
curl -X POST http://localhost:3001/api/rooms \
  -H "Content-Type: application/json" \
  -H "X-Device-ID: 550e8400-e29b-41d4-a716-446655440000" \
  -d '{
    "title": "Test Room",
    "lat": 37.7749,
    "lon": -122.4194,
    "expires_in_hours": 1
  }'

# Join room with Socket.IO and send a message
# Get the message_id from the new_message event
```

### Step 2: Report the message 3 times (from different devices)

```bash
# Report 1 (different device)
curl -X POST http://localhost:3001/api/report \
  -H "Content-Type: application/json" \
  -H "X-Device-ID: 550e8400-e29b-41d4-a716-446655440001" \
  -d '{ "message_id": "MESSAGE_ID_HERE", "reason": "spam" }'

# Report 2
curl -X POST http://localhost:3001/api/report \
  -H "Content-Type: application/json" \
  -H "X-Device-ID: 550e8400-e29b-41d4-a716-446655440002" \
  -d '{ "message_id": "MESSAGE_ID_HERE", "reason": "spam" }'

# Report 3 (should hide message)
curl -X POST http://localhost:3001/api/report \
  -H "Content-Type: application/json" \
  -H "X-Device-ID: 550e8400-e29b-41d4-a716-446655440003" \
  -d '{ "message_id": "MESSAGE_ID_HERE", "reason": "spam" }'
```

Expected responses:

- Report 1-2: `{ "action": null }`
- Report 3: `{ "action": "hidden" }`
- Report 5: `{ "action": "muted_30m" }`
- Report 10: `{ "action": "banned_24h" }`

### Step 3: Verify message is hidden

Try to send a message from the original device - should still work but that specific message won't appear in message_history for new joiners.

### Step 4: Test mute (5 reports)

After 5 reports, try to send a message from the offending device:

```javascript
socket.emit("send_message", { room_id: "xxx", text: "Test" });
// Should receive error: "You are temporarily muted for X minutes"
```

### Step 5: Test ban (10 reports)

After 10 reports, try to send a message - should be silently blocked (no error sent to user).

---

## 🧪 Test Active User Tracking

1. Open test client in 3 browser tabs
2. All connect to same room
3. Watch "Active Users" count increase to 3
4. Close one tab
5. Watch count decrease to 2

---

## ✅ Next Steps

All Day 3-5 features complete:

- ✅ Socket.IO real-time messaging
- ✅ Rate limiting (Redis)
- ✅ Ban/mute system
- ✅ Report system
- ✅ Active user tracking

**Ready for Day 6-7: Frontend Development**

- React components
- Socket.IO client integration
- UI for room list, chat, create room
