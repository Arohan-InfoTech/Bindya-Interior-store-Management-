const mongoose = require('mongoose');
const { migrateLegacyDatabase } = require('./DatabaseMigration');

const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/BIStoremanagement';

const describeMongoConnectionError = (error) => {
    if (/IP.*whitelist|0\.0\.0\.0\/0|network access/i.test(error.message || '')) {
        return 'Could not reach MongoDB Atlas. Add the Render IP range (or 0.0.0.0/0 for a shared network) in Atlas Network Access, verify DNS/network access, and redeploy.';
    }
    if (error.name === 'MongoServerSelectionError') {
        return 'Could not connect to MongoDB Atlas within 10 seconds. Check MONGODB_URI, Atlas Network Access, database credentials, and cluster availability.';
    }
    if (error.code === 18 || /authentication failed/i.test(error.message || '')) {
        return 'MongoDB authentication failed. Check the Atlas database username and password in MONGODB_URI, URL-encode special characters, and ensure the user has database access.';
    }
    return `Could not connect to MongoDB: ${error.message}`;
};

const connectToDatabase = async () => {
    if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
        throw new Error('Set MONGODB_URI to the MongoDB Atlas connection string before starting the server.');
    }
    const connectionString = process.env.MONGODB_URI || DEFAULT_MONGODB_URI;
    if (/^mongodb\+srv:/i.test(connectionString) && /<[^>]+>/.test(connectionString)) {
        throw new Error('Replace the MongoDB Atlas placeholders in MONGODB_URI.');
    }
    if (process.env.DESKTOP_APP === 'true') {
        await migrateLegacyDatabase({
            MongoClient: mongoose.mongo.MongoClient,
            sourceUri: process.env.LEGACY_MONGODB_URI || DEFAULT_MONGODB_URI,
            targetUri: connectionString,
            allowEmptyDatabase: process.env.ALLOW_EMPTY_DATABASE === 'true'
        });
    }
    try {
        await mongoose.connect(connectionString, {
            serverSelectionTimeoutMS: 10000
        });
    } catch (error) {
        throw new Error(describeMongoConnectionError(error), { cause: error });
    }
    mongoose.connection.on('error', (error) => {
        console.error(`MongoDB connection error: ${describeMongoConnectionError(error)}`);
    });
    mongoose.connection.on('disconnected', () => {
        console.warn('MongoDB disconnected. The API will keep running and retry the connection.');
    });
    console.log(`Connected to MongoDB database "${mongoose.connection.name}".`);
};

module.exports = connectToDatabase;