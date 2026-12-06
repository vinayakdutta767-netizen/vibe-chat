
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Room from './models/Room.js';
import { encodeGeohash } from './utils/geohash.js';

dotenv.config();

const test = async () => {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log('Connected to DB');

        const lat = 13.326364207973675;
        const lon = 77.13004308051163;

        console.log('Encoding geohash...');
        const geohash = encodeGeohash(lat, lon, 6);
        console.log('Geohash:', geohash);

        console.log('Finding rooms...');
        const rooms = await Room.findActiveInGeohash(geohash)
            .limit(50)
            .select('-__v')
            .lean();

        console.log('Rooms found:', rooms.length);
        console.log(rooms);

    } catch (e) {
        console.error('Test failed:', e);
    } finally {
        await mongoose.disconnect();
    }
};

test();
