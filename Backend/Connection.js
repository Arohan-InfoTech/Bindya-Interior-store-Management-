const mongoose = require('mongoose');
const { migrateLegacyDatabase } = require('./DatabaseMigration');

const DEFAULT_MONGODB_URI = 'mongodb://127.0.0.1:27017/BIStoremanagement';

const connectToDatabase = async () => {
    const connectionString = process.env.MONGODB_URI || DEFAULT_MONGODB_URI;
    if (process.env.DESKTOP_APP === 'true') {
        await migrateLegacyDatabase({
            MongoClient: mongoose.mongo.MongoClient,
            sourceUri: process.env.LEGACY_MONGODB_URI || DEFAULT_MONGODB_URI,
            targetUri: connectionString,
            allowEmptyDatabase: process.env.ALLOW_EMPTY_DATABASE === 'true'
        });
    }
    await mongoose.connect(connectionString);
    console.log(`Connected to MongoDB database "${mongoose.connection.name}".`);
};

module.exports = connectToDatabase;