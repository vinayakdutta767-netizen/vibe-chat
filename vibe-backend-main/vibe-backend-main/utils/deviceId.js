/**
 * Generate anonymous username from device ID
 * @param {string} deviceId - Device UUID
 * @returns {string} Anonymous username like "User_abc123"
 */
export const generateUsername = (deviceId) => {
  if (!deviceId) {
    return 'Anonymous';
  }

  // Take first 6 chars of device ID for username
  const suffix = deviceId.replace(/-/g, '').substring(0, 6);
  return `User_${suffix}`;
};

/**
 * Validate device ID format (UUID)
 * @param {string} deviceId 
 * @returns {boolean}
 */
export const isValidDeviceId = (deviceId) => {
  if (!deviceId) return false;

  // UUID v4 format
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(deviceId);
};
