import mongoose from 'mongoose';

const roomSchema = new mongoose.Schema({
  geohash: {
    type: String,
    required: true,
    index: true,
  },
  title: {
    type: String,
    required: true,
    minlength: 3,
    maxlength: 50,
    trim: true,
  },
  description: {
    type: String,
    maxlength: 200,
    trim: true,
    default: '',
  },
  tags: [{
    type: String,
    maxlength: 20,
    trim: true,
  }],
  created_at: {
    type: Date,
    default: Date.now,
    index: true,
  },
  expires_at: {
    type: Date,
    required: true,
  },
  created_by_device: {
    type: String,
    required: true,
    index: true,
  },
  active_users: {
    type: Number,
    default: 0,
    min: 0,
  },
}, {
  timestamps: false,
});

// Compound index for efficient geohash + time queries
roomSchema.index({ geohash: 1, expires_at: 1 });

// Compound index for finding user's active rooms
roomSchema.index({ created_by_device: 1, expires_at: 1 });

// TTL index - MongoDB will auto-delete expired rooms
roomSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

// Virtual for checking if room is expired
roomSchema.virtual('is_expired').get(function () {
  return this.expires_at < new Date();
});

// Method to check if room is active
roomSchema.methods.isActive = function () {
  return this.expires_at > new Date();
};

// Static method to find active rooms in a geohash
roomSchema.statics.findActiveInGeohash = function (geohash) {
  return this.find({
    geohash,
    expires_at: { $gt: new Date() }
  }).sort({ active_users: -1, created_at: -1 });
};

// Static method to count active rooms for a device
roomSchema.statics.countActiveForDevice = function (deviceId) {
  return this.countDocuments({
    created_by_device: deviceId,
    expires_at: { $gt: new Date() }
  });
};

const Room = mongoose.model('Room', roomSchema);

export default Room;
