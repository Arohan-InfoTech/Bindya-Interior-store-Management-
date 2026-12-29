const assert = require('node:assert/strict')
const { once } = require('node:events')
const test = require('node:test')
const PurchaseOrder = require('../Models/PurchaseOrder')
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

    static async findOne({ Id }) {
      return products.get(Id) || null
    }

    static async findOneAndUpdate(filter, update) {
      const product = products.get(filter.Id)
      if (!product) return null
      Object.assign(product, update.$set || {})
      for (const [field, amount] of Object.entries(update.$inc || {})) {
        product[field] = Number(product[field] || 0) + amount
      }
      for (const field of Object.keys(update.$unset || {})) {
        delete product[field]
      }
      return product
    }

    static async findOneAndDelete({ Id }) {
      const product = products.get(Id) || null
      products.delete(Id)
      return product
    }
  }
}

const createMockPurchaseOrderModel = ({ failSave = false } = {}) => {
  const orders = []

  return class MockPurchaseOrder {
    constructor(data) {
      Object.assign(this, data)
      this._id = `purchase-order-${orders.length + 1}`
    }

    async save() {
      if (failSave) throw new Error('Simulated order persistence failure.')
      orders.push(this)
      return this
    }

    static find() {
      return {
        sort: async () => [...orders].reverse(),
      }
    }
  }
}

const startTestServer = async (ProductModel, PurchaseOrderModel) => {
  const app = createApp(
    ProductModel,
    undefined,
    undefined,
    undefined,
    { requireAuth: false },
    PurchaseOrderModel,
  )
  const server = app.listen(0)
  await once(server, 'listening')
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` }
}

const orderPayload = {
  SellerName: 'Furniture supplier',
  PurchaseDate: '2026-12-15',
  Products: [
    {
      Name: 'Chair',
      Id: 'PO-CHAIR',
      Quantity: 2,
      PurchaseAmount: 10,
      PurchaseLaborcharge: 1,
      PurchaseTransportationcharge: 1,
    },
    {
      Name: 'Table',
      Id: 'PO-TABLE',
      Quantity: 3,
      PurchaseAmount: 20,
      PurchaseLaborcharge: 0,
      PurchaseTransportationcharge: 0,
    },
  ],
}

test('Purchase order schema requires at least one product line', async () => {
  const order = new PurchaseOrder({
    Id: 'PO-SCHEMA',
    SellerName: 'Supplier',
    PurchaseDate: '2026-12-15',
    Products: [],
    TotalAmount: 0,
  })

  await assert.rejects(order.validate(), /at least one product/i)
})

test('Purchase order API saves multiple lines and updates inventory together', async () => {
  const ProductModel = createMockProductModel()
  await new ProductModel({
    Name: 'Old chair name',
    Id: 'PO-CHAIR',
    Quantity: 5,
    PurchaseAmount: 8,
    PurchaseLaborcharge: 1,
    PurchaseTransportationcharge: 1,
    ProductPrice: 10,
  }).save()

  const PurchaseOrderModel = createMockPurchaseOrderModel()
  const { server, baseUrl } = await startTestServer(ProductModel, PurchaseOrderModel)

  try {
    const response = await fetch(`${baseUrl}/api/purchase-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload),
    })

    assert.equal(response.status, 201)
    const order = await response.json()
    assert.equal(order.SellerName, 'Furniture supplier')
    assert.equal(order.Products.length, 2)
    assert.equal(order.Products[0].ProductName, 'Chair')
    assert.equal(order.Products[0].ProductPrice, 12)
    assert.equal(order.Products[0].LineTotal, 24)
    assert.equal(order.Products[1].LineTotal, 60)
    assert.equal(order.TotalAmount, 84)
    assert.equal((await ProductModel.findOne({ Id: 'PO-CHAIR' })).Quantity, 7)
    assert.equal((await ProductModel.findOne({ Id: 'PO-CHAIR' })).PurchaseAmount, 10)
    assert.equal((await ProductModel.findOne({ Id: 'PO-TABLE' })).Quantity, 3)

    const listResponse = await fetch(`${baseUrl}/api/purchase-orders`)
    assert.equal((await listResponse.json()).length, 1)

    const duplicateLineResponse = await fetch(`${baseUrl}/api/purchase-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...orderPayload,
        Products: [orderPayload.Products[0], orderPayload.Products[0]],
      }),
    })
    assert.equal(duplicateLineResponse.status, 400)
    assert.equal((await ProductModel.findOne({ Id: 'PO-CHAIR' })).Quantity, 7)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Purchase order API restores inventory if order persistence fails', async () => {
  const ProductModel = createMockProductModel()
  await new ProductModel({
    Name: 'Old chair name',
    Id: 'PO-CHAIR',
    Quantity: 5,
    PurchaseAmount: 8,
    PurchaseLaborcharge: 1,
    PurchaseTransportationcharge: 1,
    ProductPrice: 10,
  }).save()

  const PurchaseOrderModel = createMockPurchaseOrderModel({ failSave: true })
  const { server, baseUrl } = await startTestServer(ProductModel, PurchaseOrderModel)

  try {
    const response = await fetch(`${baseUrl}/api/purchase-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderPayload),
    })

    assert.equal(response.status, 500)
    const existingProduct = await ProductModel.findOne({ Id: 'PO-CHAIR' })
    assert.equal(existingProduct.Quantity, 5)
    assert.equal(existingProduct.Name, 'Old chair name')
    assert.equal(existingProduct.PurchaseAmount, 8)
    assert.equal(await ProductModel.findOne({ Id: 'PO-TABLE' }), null)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})