const assert = require('node:assert/strict')
const { once } = require('node:events')
const test = require('node:test')
const Bill = require('../Models/Bill')
const Note = require('../Models/Note')
const Product = require('../Models/Product')
const { createApp } = require('../Server')

const createMockProductModel = () => {
  const products = new Map()

  return class MockProduct {
    constructor(data) {
      Object.assign(this, data)
    }

    async save() {
      this.ProductPrice = Number((
        this.PurchaseAmount +
        this.PurchaseLaborcharge +
        this.PurchaseTransportationcharge
      ).toFixed(2))
      products.set(this.Id, this)
      return this
    }

    toObject() {
      return { ...this }
    }

    static find() {
      return {
        sort: async () => [...products.values()],
      }
    }

    static async findOne({ Id }) {
      return products.get(Id) || null
    }

    static async findOneAndUpdate(filter, update) {
      const product = products.get(filter.Id)
      if (!product) return null
      if (filter.Quantity?.$gte !== undefined && product.Quantity < filter.Quantity.$gte) {
        return null
      }

      Object.assign(product, update.$set || {})
      for (const [field, amount] of Object.entries(update.$inc || {})) {
        product[field] = Number(product[field] || 0) + amount
      }
      products.set(product.Id, product)
      return product
    }

    static async findOneAndDelete({ Id }) {
      const product = products.get(Id) || null
      products.delete(Id)
      return product
    }
  }
}

const createMockBillModel = () => {
  const bills = []

  return class MockBill {
    constructor(data) {
      Object.assign(this, data)
      this._id = `bill-${bills.length + 1}`
    }

    async save() {
      const index = bills.findIndex((bill) => bill._id === this._id)
      if (index >= 0) bills[index] = this
      else bills.push(this)
      return this
    }

    static find() {
      return {
        sort: async () => [...bills].reverse(),
      }
    }

    static async findOne({ Id }) {
      return bills.find((bill) => bill.Id === Id) || null
    }
  }
}

const createMockNoteModel = () => {
  const notes = []

  return class MockNote {
    constructor(data) {
      Object.assign(this, data)
      this._id = `note-${notes.length + 1}`
    }

    async save() {
      this.createdAt = this.createdAt || new Date()
      this.updatedAt = new Date()
      notes.push(this)
      return this
    }

    static find(filter = {}) {
      const minimumCreatedAt = filter.createdAt?.$gte
      return {
        sort: async () => notes
          .filter((note) => !minimumCreatedAt || note.createdAt >= minimumCreatedAt)
          .sort((first, second) => second.updatedAt - first.updatedAt),
      }
    }

    static async findOneAndUpdate(filter, data) {
      const note = notes.find((item) =>
        item._id === filter._id && item.createdAt >= filter.createdAt.$gte,
      )
      if (!note) return null
      Object.assign(note, data, { updatedAt: new Date() })
      return note
    }

    static addExpired(data) {
      const note = new this(data)
      note._id = 'expired-note'
      note.createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000)
      note.updatedAt = note.createdAt
      notes.push(note)
      return note
    }
  }
}

test('Product schema calculates ProductPrice from the three purchase charges', async () => {
  const product = new Product({
    Name: 'Chair',
    Id: 'TEST-PRICE',
    Quantity: 2,
    PurchaseAmount: 12.34,
    PurchaseLaborcharge: 2,
    PurchaseTransportationcharge: 3,
  })

  await product.validate()

  assert.equal(product.ProductPrice, 17.34)
})

test('Bill schema accepts itemized totals and defaults receipt fields', async () => {
  const bill = new Bill({
    Id: 'TEST-BILL-SCHEMA',
    ClientName: 'A Client',
    ClientMobile: '9876543210',
    BillingDate: '2026-11-28',
    Products: [{
      SrNo: 1,
      ProductName: 'Chair',
      ProductId: 'TEST-CHAIR',
      Quantity: 2,
      ProductPrice: 17.34,
      LineTotal: 34.68,
    }],
    Sitelaborcharge: 100,
    SiteTransportationcharge: 25.25,
    BindyaInteriorcharge: 3.33,
    TotalPayableAmount: 163.26,
  })

  await bill.validate()

  assert.equal(bill.ReceviedAmount, 0)
  assert.equal(bill.DiscountRecoveryAmount, 0)
  assert.equal(bill.NetIncome, 0)
})

test('Note schema expires notes 24 hours after creation', () => {
  const ttlIndex = Note.schema.indexes().find(([fields, options]) =>
    fields.createdAt === 1 && options.expireAfterSeconds === 24 * 60 * 60,
  )

  assert.ok(ttlIndex)
})

test('Product API creates, lists, updates, and deletes products with calculated ProductPrice', async () => {
  const app = createApp(createMockProductModel(), undefined, undefined, undefined, { requireAuth: false })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const createResponse = await fetch(`${baseUrl}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Name: 'Chair',
        Id: 'TEST-API',
        Quantity: 2,
        PurchaseAmount: 12.34,
        PurchaseLaborcharge: 2,
        PurchaseTransportationcharge: 3,
        ProductPrice: 999,
      }),
    })

    assert.equal(createResponse.status, 201)
    const createdProduct = await createResponse.json()
    assert.equal(createdProduct.ProductPrice, 17.34)
    assert.equal(createdProduct.LastPurchaseQuantity, 2)
    assert.ok(createdProduct.LastPurchaseAt)

    const listResponse = await fetch(`${baseUrl}/api/products`)
    assert.equal((await listResponse.json()).length, 1)

    const updateResponse = await fetch(`${baseUrl}/api/products/TEST-API`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ PurchaseAmount: 20 }),
    })
    assert.equal((await updateResponse.json()).ProductPrice, 25)

    const stockInResponse = await fetch(`${baseUrl}/api/products/TEST-API/stock-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Name: 'Chair',
        Quantity: 3,
        PurchaseAmount: 20,
        PurchaseLaborcharge: 2,
        PurchaseTransportationcharge: 3,
      }),
    })
    const stockInProduct = await stockInResponse.json()
    assert.equal(stockInResponse.status, 200)
    assert.equal(stockInProduct.Quantity, 5)
    assert.equal(stockInProduct.ProductPrice, 25)
    assert.equal(stockInProduct.LastPurchaseQuantity, 3)
    assert.ok(stockInProduct.LastPurchaseAt)

    const deleteResponse = await fetch(`${baseUrl}/api/products/TEST-API`, {
      method: 'DELETE',
    })
    assert.equal(deleteResponse.status, 200)

    const emptyListResponse = await fetch(`${baseUrl}/api/products`)
    assert.deepEqual(await emptyListResponse.json(), [])
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Bill API looks up database prices and calculates line and invoice totals', async () => {
  const ProductModel = createMockProductModel()
  await new ProductModel({
    Name: 'Chair',
    Id: 'TEST-BILL-CHAIR',
    Quantity: 10,
    PurchaseAmount: 12.34,
    PurchaseLaborcharge: 2,
    PurchaseTransportationcharge: 3,
  }).save()

  const app = createApp(ProductModel, createMockBillModel(), undefined, undefined, { requireAuth: false })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const response = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-BILL-001',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-28',
        Products: [{ ProductId: 'TEST-BILL-CHAIR', Quantity: 2 }],
        Sitelaborcharge: 100,
        SiteTransportationcharge: 25.25,
        BindyaInteriorcharge: 3.33,
        ReceivedAmount: 200,
      }),
    })

    assert.equal(response.status, 201)
    const bill = await response.json()
    assert.equal(bill.Products[0].ProductName, 'Chair')
    assert.equal(bill.Products[0].SrNo, 1)
    assert.equal(bill.Products[0].ProductPrice, 17.34)
    assert.equal(bill.Products[0].LineTotal, 34.68)
    assert.equal(bill.TotalPayableAmount, 163.26)
    assert.equal(bill.Id, 'TEST-BILL-001')
    assert.equal(bill.ReceviedAmount, 200)
    assert.equal(bill.NetIncome, 40.07)
    assert.equal((await ProductModel.findOne({ Id: 'TEST-BILL-CHAIR' })).Quantity, 8)

    const listResponse = await fetch(`${baseUrl}/api/bills`)
    assert.equal((await listResponse.json()).length, 1)

    const invalidProductResponse = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-BILL-002',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-28',
        Products: [{ ProductId: 'MISSING', Quantity: 1 }],
        Sitelaborcharge: 0,
        SiteTransportationcharge: 0,
        BindyaInteriorcharge: 0,
        ReceivedAmount: 0,
      }),
    })
    assert.equal(invalidProductResponse.status, 404)

    const duplicateResponse = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-BILL-001',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-28',
        Products: [{ ProductId: 'TEST-BILL-CHAIR', Quantity: 1 }],
        Sitelaborcharge: 0,
        SiteTransportationcharge: 0,
        BindyaInteriorcharge: 0,
        ReceivedAmount: 20,
      }),
    })
    assert.equal(duplicateResponse.status, 409)
    assert.equal((await ProductModel.findOne({ Id: 'TEST-BILL-CHAIR' })).Quantity, 8)

    const updateResponse = await fetch(`${baseUrl}/api/bills/TEST-BILL-001`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-BILL-001-UPDATED',
        ClientName: 'Updated Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-29',
        Products: [{ ProductId: 'TEST-BILL-CHAIR', Quantity: 1 }],
        Sitelaborcharge: 10,
        SiteTransportationcharge: 5,
        BindyaInteriorcharge: 3.33,
        ReceivedAmount: 100,
      }),
    })
    assert.equal(updateResponse.status, 200)
    const updatedBill = await updateResponse.json()
    assert.equal(updatedBill.Id, 'TEST-BILL-001-UPDATED')
    assert.equal(updatedBill.TotalPayableAmount, 35.67)
    assert.equal(updatedBill.NetIncome, 67.66)
    assert.equal((await ProductModel.findOne({ Id: 'TEST-BILL-CHAIR' })).Quantity, 9)

    const updatedListResponse = await fetch(`${baseUrl}/api/bills`)
    const updatedBills = await updatedListResponse.json()
    assert.equal(updatedBills.length, 1)
    assert.equal(updatedBills[0].ClientName, 'Updated Client')
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Bill API recovers percentage discounts without reducing payable or net income', async () => {
  const ProductModel = createMockProductModel()
  await new ProductModel({
    Name: 'Table',
    Id: 'TEST-DISCOUNT-TABLE',
    Quantity: 2,
    PurchaseAmount: 600,
    PurchaseLaborcharge: 0,
    PurchaseTransportationcharge: 0,
  }).save()

  const app = createApp(ProductModel, createMockBillModel(), undefined, undefined, { requireAuth: false })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const response = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-DISCOUNT-BILL',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-28',
        Products: [{ ProductId: 'TEST-DISCOUNT-TABLE', Quantity: 1 }],
        Sitelaborcharge: 90,
        SiteTransportationcharge: 60,
        BindyaInteriorcharge: 250,
        DiscountType: 'percentage',
        DiscountValue: 30,
        ReceivedAmount: 1000,
      }),
    })

    assert.equal(response.status, 201)
    const bill = await response.json()
    assert.equal(bill.DiscountRecoveryAmount, 428.57)
    assert.equal(bill.DiscountAmount, 428.57)
    assert.equal(bill.Sitelaborcharge, 232.86)
    assert.equal(bill.SiteTransportationcharge, 202.86)
    assert.equal(bill.BindyaInteriorcharge, 392.85)
    assert.equal(bill.TotalPayableAmount, 1000)
    assert.equal(bill.NetIncome, 250)

    const fullDiscountResponse = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-FULL-DISCOUNT-BILL',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-28',
        Products: [{ ProductId: 'TEST-DISCOUNT-TABLE', Quantity: 1 }],
        Sitelaborcharge: 0,
        SiteTransportationcharge: 0,
        BindyaInteriorcharge: 0,
        DiscountType: 'percentage',
        DiscountValue: 100,
        ReceivedAmount: 600,
      }),
    })

    assert.equal(fullDiscountResponse.status, 400)
    assert.match((await fullDiscountResponse.json()).message, /100% discount cannot preserve/i)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Bill API rejects unavailable stock without saving the bill or changing inventory', async () => {
  const ProductModel = createMockProductModel()
  await new ProductModel({
    Name: 'In stock chair',
    Id: 'TEST-AVAILABLE-STOCK',
    Quantity: 5,
    PurchaseAmount: 20,
    PurchaseLaborcharge: 0,
    PurchaseTransportationcharge: 0,
  }).save()
  await new ProductModel({
    Name: 'Out of stock lamp',
    Id: 'TEST-EMPTY-STOCK',
    Quantity: 0,
    PurchaseAmount: 20,
    PurchaseLaborcharge: 0,
    PurchaseTransportationcharge: 0,
  }).save()

  const BillModel = createMockBillModel()
  const app = createApp(ProductModel, BillModel, undefined, undefined, { requireAuth: false })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const response = await fetch(`${baseUrl}/api/bills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Id: 'TEST-EMPTY-STOCK-BILL',
        ClientName: 'A Client',
        ClientMobile: '9876543210',
        BillingDate: '2026-11-29',
        Products: [
          { ProductId: 'TEST-AVAILABLE-STOCK', Quantity: 2 },
          { ProductId: 'TEST-EMPTY-STOCK', Quantity: 1 },
        ],
        Sitelaborcharge: 0,
        SiteTransportationcharge: 0,
        BindyaInteriorcharge: 0,
        ReceivedAmount: 0,
      }),
    })

    assert.equal(response.status, 409)
    assert.match((await response.json()).message, /not available in stock/i)
    assert.equal((await ProductModel.findOne({ Id: 'TEST-EMPTY-STOCK' })).Quantity, 0)
    assert.equal((await ProductModel.findOne({ Id: 'TEST-AVAILABLE-STOCK' })).Quantity, 5)
    assert.equal((await BillModel.find().sort({ createdAt: -1 })).length, 0)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Notes API persists and updates shared rich-text notes', async () => {
  const NoteModel = createMockNoteModel()
  const expiredNote = NoteModel.addExpired({
    Title: 'Expired note',
    Content: { type: 'doc', content: [{ type: 'paragraph' }] },
  })
  const app = createApp(undefined, undefined, NoteModel, undefined, { requireAuth: false })
  const server = app.listen(0)
  await once(server, 'listening')
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const createResponse = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Title: '  Shared note  ',
        Content: {
          type: 'doc',
          content: [{
            type: 'paragraph',
            content: [{
              type: 'text',
              text: 'नमस्ते 🌱',
              marks: [{ type: 'bold' }, { type: 'underline' }],
            }],
          }],
        },
      }),
    })

    assert.equal(createResponse.status, 201)
    const createdNote = await createResponse.json()
    assert.equal(createdNote.Title, 'Shared note')
    assert.equal(createdNote.Content.content[0].content[0].text, 'नमस्ते 🌱')

    const expiredUpdateResponse = await fetch(`${baseUrl}/api/notes/${expiredNote._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Title: 'Attempt to edit expired note',
        Content: { type: 'doc', content: [{ type: 'paragraph' }] },
      }),
    })
    assert.equal(expiredUpdateResponse.status, 404)

    const updateResponse = await fetch(`${baseUrl}/api/notes/${createdNote._id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Title: 'Updated shared note',
        Content: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Updated text' }] }],
        },
      }),
    })
    assert.equal(updateResponse.status, 200)

    const listResponse = await fetch(`${baseUrl}/api/notes`)
    const savedNotes = await listResponse.json()
    assert.equal(savedNotes.length, 1)
    assert.equal(savedNotes[0]._id, createdNote._id)
    assert.equal(savedNotes[0].Title, 'Updated shared note')
    assert.equal(savedNotes[0].Content.content[0].content[0].text, 'Updated text')

    const invalidContentResponse = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Title: 'Invalid content',
        Content: {
          type: 'doc',
          content: [{ type: 'unknown-node' }],
        },
      }),
    })
    assert.equal(invalidContentResponse.status, 400)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
