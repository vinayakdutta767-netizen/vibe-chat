import ngeohash from 'ngeohash';

/**
 * Encode latitude/longitude to geohash
 * @param {number} lat - Latitude
 * @param {number} lon - Longitude
 * @param {number} precision - Geohash precision (default 6 = ~5km)
 * @returns {string} Geohash string
 */
export const encodeGeohash = (lat, lon, precision = 6) => {
  if (!lat || !lon) {
    throw new Error('Latitude and longitude are required');
  }

  if (lat < -90 || lat > 90) {
    throw new Error('Latitude must be between -90 and 90');
  }

  if (lon < -180 || lon > 180) {
    throw new Error('Longitude must be between -180 and 180');
  }

  return ngeohash.encode(lat, lon, precision);
};

/**
 * Decode geohash to latitude/longitude
 * @param {string} geohash - Geohash string
 * @returns {object} { latitude, longitude }
 */
export const decodeGeohash = (geohash) => {
  if (!geohash) {
    throw new Error('Geohash is required');
  }

  const decoded = ngeohash.decode(geohash);
  return {
    latitude: decoded.latitude,
    longitude: decoded.longitude,
  };
};

/**
 * Get neighboring geohashes (8 neighbors + center)
 * @param {string} geohash - Center geohash
 * @returns {array} Array of 9 geohashes (center + 8 neighbors)
 */
export const getNeighbors = (geohash) => {
  if (!geohash) {
    throw new Error('Geohash is required');
  }

  const neighbors = ngeohash.neighbors(geohash);
  return [
    geohash, // center
    ...Object.values(neighbors)
  ];
};

/**
 * Calculate distance between two geohashes (approximate, in km)
 * @param {string} geohash1 
 * @param {string} geohash2 
 * @returns {number} Distance in kilometers
 */
export const getDistance = (geohash1, geohash2) => {
  const point1 = decodeGeohash(geohash1);
  const point2 = decodeGeohash(geohash2);

  // Haversine formula
  const R = 6371; // Earth radius in km
  const dLat = (point2.latitude - point1.latitude) * Math.PI / 180;
  const dLon = (point2.longitude - point1.longitude) * Math.PI / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(point1.latitude * Math.PI / 180) *
    Math.cos(point2.latitude * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 100) / 100; // Round to 2 decimals
};
