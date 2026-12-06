import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema({
  room_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Room',
    required: true,
    index: true,
  },
  geohash: {
    type: String,
    required: true,
    index: true,
  },
  device_id: {
    type: String,
    required: true,
    index: true,
  },
  username: {
    type: String,
    required: true,
    maxlength: 30,
  },
  color: {
    type: String,
    required: true,
    maxlength: 7, // Hex color #RRGGBB
  },
  text: {
    type: String,
    required: true,
    minlength: 1,
    maxlength: 500,
    trim: true,
  },
  created_at: {
    type: Date,
    default: Date.now,
    index: true,
  },
  expires_at: {
    type: Date,
    required: true,
  },
  report_count: {
    type: Number,
    default: 0,
    min: 0,
  },
  is_hidden: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: false,
});

// Compound index for room messages sorted by time
messageSchema.index({ room_id: 1, created_at: -1 });

// TTL index - MongoDB will auto-delete expired messages
messageSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

// Index for recent messages in geohash (for trending calculation)
messageSchema.index({ geohash: 1, created_at: -1 });

// Static method to get recent message count for a room
messageSchema.statics.getRecentCountForRoom = function (roomId, minutesAgo = 10) {
  const timeThreshold = new Date(Date.now() - minutesAgo * 60 * 1000);
  return this.countDocuments({
    room_id: roomId,
    created_at: { $gte: timeThreshold }
  });
};

// Static method to get room messages (excluding hidden)
messageSchema.statics.getRoomMessages = function (roomId, limit = 50) {
  return this.find({
    room_id: roomId,
    is_hidden: false
  })
    .sort({ created_at: -1 })
    .limit(limit)
    .select('-__v');
};

const Message = mongoose.model('Message', messageSchema);

export default Message;
