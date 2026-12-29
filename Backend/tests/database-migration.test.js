const assert = require('node:assert/strict');
const test = require('node:test');
const { copyDatabaseContents } = require('../DatabaseMigration');

const makeCursor = (documents) => ({
  batchSize() {
    return this
  },
  async *[Symbol.asyncIterator]() {
    for (const document of documents) yield document
  },
})

test('copies collection options, documents, indexes, and views', async () => {
  const copied = {
    created: [],
    inserts: [],
    indexes: [],
  }
  const userDocument = { _id: 'user-id', UserName: 'admin', PasswordHash: 'stored-hash', role: 'admin' }
  const sourceCollections = [
    {
      name: 'users',
      type: 'collection',
      options: { validator: { role: { $exists: true } } },
      idIndex: { v: 2, key: { _id: 1 }, name: '_id_', ns: 'store.users' },
    },
    { name: 'activeUsers', type: 'view', options: { viewOn: 'users', pipeline: [{ $match: { active: true } }] } },
  ]
  const sourceDatabase = {
    listCollections: () => ({ toArray: async () => sourceCollections }),
    collection: (name) => ({
      find: () => makeCursor(name === 'users' ? [userDocument] : []),
      listIndexes: () => ({
        toArray: async () => [
          { v: 2, key: { _id: 1 }, name: '_id_', ns: 'store.users' },
          { v: 2, key: { UserName: 1 }, name: 'UserName_1', unique: true, ns: 'store.users' },
        ],
      }),
    }),
  }
  const targetDatabase = {
    listCollections: () => ({ toArray: async () => [] }),
    createCollection: async (name, options) => {
      copied.created.push({ name, options })
    },
    collection: (name) => ({
      insertMany: async (documents) => copied.inserts.push({ name, documents }),
      createIndex: async (key, options) => copied.indexes.push({ name, key, options }),
    }),
  }

  await copyDatabaseContents(sourceDatabase, targetDatabase)

  assert.deepEqual(copied.created, [
    {
      name: 'users',
      options: {
        validator: { role: { $exists: true } },
        idIndex: { key: { _id: 1 }, name: '_id_' },
      },
    },
    { name: 'activeUsers', options: { viewOn: 'users', pipeline: [{ $match: { active: true } }] } },
  ])
  assert.deepEqual(copied.inserts[0], {
    name: 'users',
    documents: [userDocument],
  })
  assert.deepEqual(copied.indexes, [
    { name: 'users', key: { UserName: 1 }, options: { name: 'UserName_1', unique: true } },
  ])
})
