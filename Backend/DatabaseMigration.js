const MIGRATION_COLLECTION = '_desktop_migrations';
const MIGRATION_ID = 'legacy-local-database-v1';

const migrationError = (code, message) => Object.assign(new Error(message), { code });

const listUserCollections = async (database) => {
    const collections = await database.listCollections({}, { nameOnly: false }).toArray();
    return collections.filter(({ name }) =>
        name !== MIGRATION_COLLECTION && !name.startsWith('system.')
    );
};

const createMissingCollection = async (database, collectionInfo, existingNames) => {
    if (existingNames.has(collectionInfo.name)) return;

    const options = { ...(collectionInfo.options || {}) };
    if (collectionInfo.idIndex) {
        options.idIndex = Object.fromEntries(
            Object.entries(collectionInfo.idIndex).filter(([key]) =>
                !['v', 'ns'].includes(key)
            )
        );
    }

    await database.createCollection(collectionInfo.name, options);
    existingNames.add(collectionInfo.name);
};

const copyCollectionDocuments = async (sourceCollection, targetCollection) => {
    let documents = [];

    const flush = async () => {
        if (!documents.length) return;
        await targetCollection.insertMany(documents);
        documents = [];
    };

    for await (const document of sourceCollection.find({}).batchSize(500)) {
        documents.push(document);
        if (documents.length === 500) await flush();
    }

    await flush();
};

const copyCollectionIndexes = async (sourceCollection, targetCollection) => {
    const indexes = await sourceCollection.listIndexes().toArray();
    for (const index of indexes) {
        if (index.name === '_id_') continue;

        const options = Object.fromEntries(
            Object.entries(index).filter(([key]) =>
                !['v', 'key', 'ns', 'background'].includes(key)
            )
        );
        await targetCollection.createIndex(index.key, options);
    }
};

const copyDatabaseContents = async (sourceDatabase, targetDatabase) => {
    const sourceCollections = await listUserCollections(sourceDatabase);
    const existingNames = new Set(
        (await listUserCollections(targetDatabase)).map(({ name }) => name)
    );
    const regularCollections = sourceCollections.filter(({ type }) => type !== 'view');
    const views = sourceCollections.filter(({ type }) => type === 'view');

    for (const collectionInfo of regularCollections) {
        await createMissingCollection(targetDatabase, collectionInfo, existingNames);
        await copyCollectionDocuments(
            sourceDatabase.collection(collectionInfo.name),
            targetDatabase.collection(collectionInfo.name)
        );
        await copyCollectionIndexes(
            sourceDatabase.collection(collectionInfo.name),
            targetDatabase.collection(collectionInfo.name)
        );
    }

    const pendingViews = [...views];
    while (pendingViews.length > 0) {
        const viewIndex = pendingViews.findIndex(({ options }) =>
            existingNames.has(options?.viewOn)
        );
        if (viewIndex === -1) {
            throw new Error('A database view could not be created because its source view is missing.');
        }

        const [viewInfo] = pendingViews.splice(viewIndex, 1);
        await createMissingCollection(targetDatabase, viewInfo, existingNames);
    }
};

const migrateLegacyDatabase = async ({
    MongoClient,
    sourceUri,
    targetUri,
    allowEmptyDatabase = false
}) => {
    if (sourceUri === targetUri) {
        throw migrationError('DATABASE_URI_CONFLICT', 'Source and managed MongoDB URIs must be different.');
    }

    const targetClient = new MongoClient(targetUri, { serverSelectionTimeoutMS: 5000 });
    await targetClient.connect();
    const targetDatabase = targetClient.db();
    const migrationCollection = targetDatabase.collection(MIGRATION_COLLECTION);

    try {
        const migration = await migrationCollection.findOne({ _id: MIGRATION_ID });
        if (migration?.status === 'complete') return;

        const targetCollections = await listUserCollections(targetDatabase);
        if (!migration && targetCollections.length > 0) {
            throw migrationError(
                'MANAGED_DATABASE_NOT_EMPTY',
                'The managed MongoDB database already contains data and cannot be safely initialized.'
            );
        }

        const sourceClient = new MongoClient(sourceUri, { serverSelectionTimeoutMS: 3000 });
        try {
            await sourceClient.connect();
        } catch (error) {
            await sourceClient.close().catch(() => {});
            if (allowEmptyDatabase && targetCollections.length === 0 && !migration) {
                await migrationCollection.insertOne({
                    _id: MIGRATION_ID,
                    status: 'complete',
                    mode: 'empty',
                    completedAt: new Date()
                });
                return;
            }

            throw migrationError(
                'LEGACY_MONGODB_UNAVAILABLE',
                `Could not connect to the previous MongoDB database: ${error.message}`
            );
        }

        try {
            if (migration?.status === 'in_progress') {
                for (const collection of targetCollections) {
                    await targetDatabase.collection(collection.name).drop();
                }
            }

            await migrationCollection.updateOne(
                { _id: MIGRATION_ID },
                { $setOnInsert: { startedAt: new Date(), status: 'in_progress' } },
                { upsert: true }
            );
            await copyDatabaseContents(sourceClient.db(), targetDatabase);
            await migrationCollection.updateOne(
                { _id: MIGRATION_ID },
                { $set: { status: 'complete', mode: 'copied', completedAt: new Date() } }
            );
        } finally {
            await sourceClient.close();
        }
    } finally {
        await targetClient.close();
    }
};

module.exports = { copyDatabaseContents, migrateLegacyDatabase };
