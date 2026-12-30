import { useEffect, useRef, useState } from 'react'
import styles from '../Styles/purchase.module.css'
import { resolveApiBaseUrl } from '../api'

const API_BASE_URL = resolveApiBaseUrl()
const PRODUCTS_API_URL = `${API_BASE_URL}/api/products`
const PURCHASE_ORDERS_API_URL = `${API_BASE_URL}/api/purchase-orders`
const LOCAL_PURCHASE_ORDERS_KEY = 'bindya-local-purchase-orders'

const readLocalPurchaseOrders = () => {
  try {
    const orders = JSON.parse(localStorage.getItem(LOCAL_PURCHASE_ORDERS_KEY) || '[]')
    return Array.isArray(orders) ? orders : []
  } catch {
    return []
  }
}

const saveLocalPurchaseOrders = (orders) => {
  try {
    localStorage.setItem(LOCAL_PURCHASE_ORDERS_KEY, JSON.stringify(orders))
  } catch {
    // The order remains available in the current page state.
  }
}

const createEmptyProduct = () => ({
  Name: '',
  Id: '',
  Quantity: '',
  PurchaseAmount: '',
  PurchaseLaborcharge: '',
  PurchaseTransportationcharge: '',
})

const getToday = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const calculateProductPrice = (product) =>
  Number((
    (Number(product.PurchaseAmount) || 0) +
    (Number(product.PurchaseLaborcharge) || 0) +
    (Number(product.PurchaseTransportationcharge) || 0)
  ).toFixed(2))

const requestApi = async (url, options) => {
  const response = await fetch(url, { credentials: 'include', ...options })
  const responseText = await response.text()
  let payload = {}

  if (responseText) {
    try {
      payload = JSON.parse(responseText)
    } catch {
      throw new Error('The backend returned an invalid response.')
    }
  }

  if (!response.ok) {
    throw new Error(payload.message || `The request failed (${response.status}).`)
  }

  return payload
}

const productFields = [
  { name: 'Name', type: 'text', placeholder: 'Enter product name' },
  { name: 'Id', type: 'text', placeholder: 'Enter product ID' },
  { name: 'Quantity', type: 'number', min: '0.01', step: 'any', placeholder: '0' },
  { name: 'PurchaseAmount', type: 'number', min: '0', step: '0.01', placeholder: '0.00' },
  { name: 'PurchaseLaborcharge', type: 'number', min: '0', step: '0.01', placeholder: '0.00' },
  { name: 'PurchaseTransportationcharge', type: 'number', min: '0', step: '0.01', placeholder: '0.00' },
]

// ---------------------------------------------------------------------------
// Phone helpers
// ---------------------------------------------------------------------------
const PHONE_RE = /^\+?[1-9]\d{6,14}$/

const normalizePhone = (raw) => raw.replace(/[\s\-().]/g, '')

const validatePhone = (raw) => {
  const normalized = normalizePhone(raw)
  if (!PHONE_RE.test(normalized)) {
    return { ok: false, error: 'Enter a number with country code, e.g. +919876543210.' }
  }
  const digits = normalized.replace(/^\+/, '')
  return { ok: true, digits }
}

// ---------------------------------------------------------------------------
// Price-free purchase order message builder
// ---------------------------------------------------------------------------
const formatPurchaseOrder = ({ purchaseOrder, preparedBy, preparedAt }) => {
  return [
    `Purchase Order: ${purchaseOrder.Id}`,
    `Seller: ${purchaseOrder.SellerName}`,
    `Purchase date: ${purchaseOrder.PurchaseDate}`,
    '',
    'Products:',
    ...purchaseOrder.Products.map((item, index) =>
      `${index + 1}. ${item.ProductName} (${item.ProductId}) — Quantity: ${item.Quantity}`,
    ),
    '',
    `Prepared by: ${preparedBy}`,
    `Prepared at: ${preparedAt}`,
    '',
    'Please confirm receipt.',
  ].join('\n')
}

// ---------------------------------------------------------------------------
// WhatsApp preview panel
// ---------------------------------------------------------------------------
const WhatsAppPanel = ({ draft, onDismiss }) => {
  const [recipient, setRecipient] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const inputRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draft.message)
      setCopyStatus('copied')
      setTimeout(() => setCopyStatus(''), 2500)
    } catch {
      setCopyStatus('error')
    }
  }

  const handleOpenWhatsApp = () => {
    const { ok, digits, error } = validatePhone(recipient)
    if (!ok) { setPhoneError(error); return }
    setPhoneError('')
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(draft.message)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <section className={styles.waPanel} aria-labelledby="wa-panel-heading">
      <div className={styles.waPanelHeader}>
        <div>
          <h2 id="wa-panel-heading" className={styles.waPanelTitle}>WhatsApp Purchase Order</h2>
          <p className={styles.waPanelSubtitle}>Review the message, enter a recipient, then open WhatsApp to send.</p>
        </div>
        <button type="button" className={styles.waDismiss} onClick={onDismiss} aria-label="Dismiss WhatsApp panel">✕</button>
      </div>

      <div className={styles.waRecipientRow}>
        <label className={styles.field} style={{ flex: 1 }}>
          <span>Recipient phone number</span>
          <input
            ref={inputRef}
            type="tel"
            value={recipient}
            onChange={(e) => { setRecipient(e.target.value); if (phoneError) setPhoneError('') }}
            placeholder="+919876543210"
            aria-describedby={phoneError ? 'wa-phone-error' : undefined}
          />
        </label>
        {phoneError && <p id="wa-phone-error" className={styles.waError} role="alert">{phoneError}</p>}
      </div>

      <pre className={styles.waMessage}>{draft.message}</pre>

      <div className={styles.waActions}>
        <button type="button" className={styles.waCopyButton} onClick={handleCopy}>
          {copyStatus === 'copied' ? '✓ Copied' : copyStatus === 'error' ? 'Copy failed' : 'Copy message'}
        </button>
        <button type="button" className={styles.waOpenButton} onClick={handleOpenWhatsApp}>
          Open WhatsApp ↗
        </button>
      </div>
      <p className={styles.waDisclaimer}>
        WhatsApp opens with a draft. You must review and press Send yourself.
      </p>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
const Purchase = () => {
  const [sellerName, setSellerName] = useState('')
  const [purchaseDate, setPurchaseDate] = useState(getToday)
  const [product, setProduct] = useState(createEmptyProduct)
  const [draftItems, setDraftItems] = useState([])
  const [orderProducts, setOrderProducts] = useState([])
  const [purchaseOrders, setPurchaseOrders] = useState([])
  const [editingId, setEditingId] = useState(null)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [whatsappDraft, setWhatsappDraft] = useState(null)
  const productPrice = calculateProductPrice(product)

  useEffect(() => {
    let active = true

    const loadPurchaseData = async () => {
      try {
        const [products, savedOrders] = await Promise.all([
          requestApi(PRODUCTS_API_URL),
          requestApi(PURCHASE_ORDERS_API_URL),
        ])
        if (!Array.isArray(products) || !Array.isArray(savedOrders)) {
          throw new Error('The backend returned invalid purchase data.')
        }

        if (active) {
          setOrderProducts(
            products.map((item) => ({
              ...item,
              ProductPrice: Number.isFinite(Number(item.ProductPrice))
                ? Number(item.ProductPrice)
                : calculateProductPrice(item),
              SellerName: '',
              PurchaseDate: '',
            })),
          )
          setPurchaseOrders([
            ...readLocalPurchaseOrders(),
            ...savedOrders.filter((serverOrder) =>
              !readLocalPurchaseOrders().some((localOrder) => localOrder.Id === serverOrder.Id),
            ),
          ])
          setLoadError('')
        }
      } catch (error) {
        if (active) {
          setLoadError(error.message)
          setMessage(`Could not load purchase data: ${error.message}`)
        }
      } finally {
        if (active) setIsLoading(false)
      }
    }

    loadPurchaseData()
    return () => { active = false }
  }, [reloadKey])

  const refreshProducts = () => {
    if (isLoading || isSaving) return
    setLoadError('')
    setIsLoading(true)
    setReloadKey((key) => key + 1)
  }

  const generateNewPurchaseOrder = () => {
    if (draftItems.length && !window.confirm('Discard the products in this unsaved purchase order?')) {
      return
    }
    setSellerName('')
    setPurchaseDate(getToday())
    setProduct(createEmptyProduct())
    setDraftItems([])
    setEditingId(null)
    setMessage('New purchase order started. Saved products were kept.')
  }

  const addProductToOrder = (event) => {
    event.preventDefault()
    const productId = product.Id.trim()

    if (draftItems.some((item) => item.Id === productId)) {
      setMessage(`Product Id "${productId}" is already in this order.`)
      return
    }

    setDraftItems((items) => [...items, {
      ...product,
      Name: product.Name.trim(),
      Id: productId,
      Quantity: Number(product.Quantity),
      PurchaseAmount: Number(product.PurchaseAmount),
      PurchaseLaborcharge: Number(product.PurchaseLaborcharge),
      PurchaseTransportationcharge: Number(product.PurchaseTransportationcharge),
    }])
    setProduct(createEmptyProduct())
    setMessage(`${product.Name.trim()} added to the purchase order.`)
  }

  const updateProduct = async () => {
    const productId = product.Id.trim()

    if (!editingId) return

    if (orderProducts.some((item) => item.Id === productId && item.Id !== editingId)) {
      setMessage(`Product Id "${productId}" is already in this list.`)
      return
    }

    const productData = {
      Name: product.Name.trim(),
      Id: productId,
      Quantity: Number(product.Quantity),
      PurchaseAmount: Number(product.PurchaseAmount),
      PurchaseLaborcharge: Number(product.PurchaseLaborcharge),
      PurchaseTransportationcharge: Number(product.PurchaseTransportationcharge),
    }

    const url = `${PRODUCTS_API_URL}/${encodeURIComponent(editingId)}`

    setIsSaving(true)
    setMessage('')

    try {
      const savedProduct = await requestApi(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(productData),
      })
      const savedPrice = Number(savedProduct.ProductPrice)
      if (!Number.isFinite(savedPrice) || savedPrice !== productPrice) {
        throw new Error('The backend returned an incorrect ProductPrice.')
      }

      const orderProduct = {
        ...savedProduct,
        ProductPrice: savedPrice,
        SellerName: sellerName.trim(),
        PurchaseDate: purchaseDate,
      }
      setLoadError('')
      setOrderProducts((prev) =>
        prev.map((item) => (item.Id === editingId ? orderProduct : item)),
      )
      setMessage('Product updated.')

      setProduct(createEmptyProduct())
      setEditingId(null)
    } catch (error) {
      setMessage(`Could not update product: ${error.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleProductFormSubmit = (event) => {
    if (editingId) {
      event.preventDefault()
      updateProduct()
      return
    }
    addProductToOrder(event)
  }

  const submitPurchaseOrder = async (withWhatsApp) => {
    if (!sellerName.trim()) {
      setMessage('Enter a seller name before saving the purchase order.')
      return
    }
    if (!purchaseDate) {
      setMessage('Enter a purchase date before saving the purchase order.')
      return
    }
    if (draftItems.length === 0) {
      setMessage('Add at least one product to the purchase order.')
      return
    }
    if (Object.values(product).some((value) => String(value).trim())) {
      setMessage('Add or clear the current product details before saving the order.')
      return
    }

    setIsSaving(true)
    setMessage('')

    try {
      const savedOrder = await requestApi(PURCHASE_ORDERS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          SellerName: sellerName.trim(),
          PurchaseDate: purchaseDate,
          Products: draftItems.map((item) => ({
            Name: item.Name,
            Id: item.Id,
            Quantity: item.Quantity,
            PurchaseAmount: item.PurchaseAmount,
            PurchaseLaborcharge: item.PurchaseLaborcharge,
            PurchaseTransportationcharge: item.PurchaseTransportationcharge,
          })),
        }),
      })

      setPurchaseOrders((orders) => [savedOrder, ...orders])
      setDraftItems([])
      setReloadKey((key) => key + 1)
      setMessage(`Purchase order ${savedOrder.Id} saved successfully.`)

      if (withWhatsApp) {
        setWhatsappDraft({
          message: formatPurchaseOrder({
            purchaseOrder: savedOrder,
            preparedBy: 'Store staff',
            preparedAt: new Date().toLocaleString(),
          }),
        })
      }
    } catch (error) {
      const localOrder = {
        Id: `PO-LOCAL-${Date.now()}`,
        SellerName: sellerName.trim(),
        PurchaseDate: purchaseDate,
        Products: draftItems.map((item) => ({
          ProductName: item.Name,
          ProductId: item.Id,
          Quantity: item.Quantity,
          PurchaseAmount: item.PurchaseAmount,
          PurchaseLaborcharge: item.PurchaseLaborcharge,
          PurchaseTransportationcharge: item.PurchaseTransportationcharge,
          ProductPrice: calculateProductPrice(item),
          LineTotal: calculateProductPrice(item) * item.Quantity,
        })),
        TotalAmount: draftItems.reduce(
          (total, item) => total + calculateProductPrice(item) * item.Quantity,
          0,
        ),
        LocalOnly: true,
      }
      const localOrders = [localOrder, ...readLocalPurchaseOrders()]
      saveLocalPurchaseOrders(localOrders)
      setPurchaseOrders(localOrders)
      setOrderProducts((products) => {
        const productsById = new Map(products.map((item) => [item.Id, item]))
        for (const item of draftItems) {
          const existing = productsById.get(item.Id)
          if (existing) {
            productsById.set(item.Id, {
              ...existing,
              Name: item.Name,
              Quantity: Number(existing.Quantity || 0) + item.Quantity,
              PurchaseAmount: item.PurchaseAmount,
              PurchaseLaborcharge: item.PurchaseLaborcharge,
              PurchaseTransportationcharge: item.PurchaseTransportationcharge,
              ProductPrice: calculateProductPrice(item),
            })
          } else {
            productsById.set(item.Id, {
              _id: `local-product-${item.Id}`,
              Name: item.Name,
              Id: item.Id,
              Quantity: item.Quantity,
              PurchaseAmount: item.PurchaseAmount,
              PurchaseLaborcharge: item.PurchaseLaborcharge,
              PurchaseTransportationcharge: item.PurchaseTransportationcharge,
              ProductPrice: calculateProductPrice(item),
            })
          }
        }
        return [...productsById.values()]
      })
      setDraftItems([])
      setMessage(`Server unavailable. Purchase order ${localOrder.Id} was saved locally.`)

      if (withWhatsApp) {
        setWhatsappDraft({
          message: formatPurchaseOrder({
            purchaseOrder: localOrder,
            preparedBy: 'Store staff',
            preparedAt: new Date().toLocaleString(),
          }),
        })
      }
    } finally {
      setIsSaving(false)
    }
  }

  const editProduct = (item) => {
    setSellerName(item.SellerName || '')
    setPurchaseDate(item.PurchaseDate || getToday())
    setProduct({
      Name: item.Name,
      Id: item.Id,
      Quantity: String(item.Quantity),
      PurchaseAmount: String(item.PurchaseAmount),
      PurchaseLaborcharge: String(item.PurchaseLaborcharge),
      PurchaseTransportationcharge: String(item.PurchaseTransportationcharge),
    })
    setEditingId(item.Id)
    setMessage(`Editing ${item.Name}. Seller and date remain saved on the purchase order.`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    setProduct(createEmptyProduct())
    setEditingId(null)
    setMessage('Changes cancelled.')
  }

  const removeProduct = async (productId) => {
    setMessage('')
    try {
      await requestApi(`${PRODUCTS_API_URL}/${encodeURIComponent(productId)}`, { method: 'DELETE' })
      setOrderProducts((prev) => prev.filter((item) => item.Id !== productId))
      setLoadError('')
      if (editingId === productId) {
        setProduct(createEmptyProduct())
        setEditingId(null)
      }
      setMessage('Purchase product deleted.')
    } catch (error) {
      setMessage(`Could not delete purchase product: ${error.message}`)
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>PURCHASE STATUS</p>
          <h1>Purchase Order</h1>
          <p className={styles.subtitle}>
            Add multiple products to one purchase order and review a price-free WhatsApp summary.
          </p>
        </div>
        <div className={styles.pageHeaderActions}>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={refreshProducts}
            disabled={isLoading || isSaving}
          >
            {isLoading ? 'Refreshing…' : 'Refresh products and orders'}
          </button>
          <button
            className={styles.addButton}
            type="button"
            onClick={generateNewPurchaseOrder}
            disabled={isSaving}
          >
            Generate new purchase order
          </button>
        </div>
      </header>

      <section className={styles.card} aria-labelledby="purchase-details-heading">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="purchase-details-heading">Purchase details</h2>
            <p>Seller and purchase date are saved with the complete order.</p>
          </div>
        </div>

        <form className={styles.productForm} onSubmit={handleProductFormSubmit}>
          <div className={styles.purchaseMeta}>
            <label className={styles.field}>
              <span>Seller Name</span>
              <input
                type="text"
                name="SellerName"
                value={sellerName}
                onChange={(e) => { setSellerName(e.target.value); setMessage('') }}
                placeholder="Enter seller name"
                required
              />
            </label>
            <label className={styles.field}>
              <span>Purchase Date</span>
              <input
                type="date"
                name="PurchaseDate"
                value={purchaseDate}
                onChange={(e) => { setPurchaseDate(e.target.value); setMessage('') }}
                required
              />
            </label>
          </div>

          <div className={styles.productFields}>
            <div className={styles.productHeading}>
              <h3>Product details</h3>
              <p>Add each product to this order. Existing product IDs will add the received quantity to inventory.</p>
            </div>
            <div className={styles.fieldsGrid}>
              {productFields.map(({ name, ...field }) => (
                <label className={styles.field} key={name}>
                  <span>{name}</span>
                  <input
                    {...field}
                    name={name}
                    value={product[name]}
                    onChange={(e) => {
                      setProduct((prev) => ({ ...prev, [name]: e.target.value }))
                      setMessage('')
                    }}
                    required
                  />
                </label>
              ))}
            </div>
          </div>

          <div className={styles.pricePreview}>
            <span>
              ProductPrice
              <small>PurchaseAmount + PurchaseLaborcharge + PurchaseTransportationcharge</small>
            </span>
            <strong>₹{productPrice.toFixed(2)}</strong>
          </div>

          <div className={styles.formFooter}>
            <p className={styles.message} role="status">{message}</p>
            <div className={styles.formActions}>
              {editingId && (
                <button className={styles.cancelButton} type="button" onClick={cancelEdit}>
                  Cancel edit
                </button>
              )}
              <button className={styles.addButton} type="submit" disabled={isSaving}>
                {isSaving ? 'Saving…' : editingId ? 'Update product' : 'Add product to order'}
              </button>
              {!editingId && (
                <>
                  <button
                    className={styles.saveOrderButton}
                    type="button"
                    onClick={() => submitPurchaseOrder(true)}
                    disabled={isSaving || isLoading}
                  >
                    {isSaving ? 'Saving…' : 'Place order & prepare WhatsApp'}
                  </button>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => submitPurchaseOrder(false)}
                    disabled={isSaving || isLoading}
                  >
                    Save order only
                  </button>
                </>
              )}
            </div>
          </div>
        </form>

        {!editingId && (
          <div className={styles.draftSection}>
            <div className={styles.draftHeading}>
              <h3>Products in this order</h3>
              <span>{draftItems.length} {draftItems.length === 1 ? 'product' : 'products'}</span>
            </div>
            {draftItems.length ? (
              <ul className={styles.draftList}>
                {draftItems.map((item, index) => (
                  <li className={styles.draftItem} key={`${item.Id}-${index}`}>
                    <span>
                      <strong>{item.Name}</strong>
                      <small>{item.Id}</small>
                    </span>
                    <span>Qty: {item.Quantity}</span>
                    <button
                      className={styles.removeButton}
                      type="button"
                      onClick={() => setDraftItems((items) => items.filter((_, itemIndex) => itemIndex !== index))}
                      aria-label={`Remove ${item.Name} from this order`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.draftEmpty}>Add products above to build this purchase order.</p>
            )}
          </div>
        )}
      </section>

      {whatsappDraft && (
        <WhatsAppPanel draft={whatsappDraft} onDismiss={() => setWhatsappDraft(null)} />
      )}

      <section className={styles.card} aria-labelledby="saved-orders-heading">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="saved-orders-heading">Saved purchase orders</h2>
            <p>{purchaseOrders.length} {purchaseOrders.length === 1 ? 'order' : 'orders'} saved</p>
          </div>
        </div>
        {purchaseOrders.length ? (
          <ul className={styles.savedOrderList}>
            {purchaseOrders.map((order) => (
              <li className={styles.savedOrder} key={order.Id}>
                <div className={styles.savedOrderHeader}>
                  <strong>{order.Id}</strong>
                  <span>{order.PurchaseDate}</span>
                </div>
                <span className={styles.savedOrderSeller}>Seller: {order.SellerName}</span>
                <ul className={styles.savedOrderProducts}>
                  {order.Products.map((item) => (
                    <li key={item.ProductId}>
                      {item.ProductName} ({item.ProductId}) — Qty: {item.Quantity}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.emptyState}>
            <p>No purchase orders saved yet.</p>
          </div>
        )}
      </section>

      <section className={styles.card} aria-labelledby="order-products-heading">
        <div className={styles.sectionHeading}>
          <div>
            <h2 id="order-products-heading">Product inventory</h2>
            <p>{orderProducts.length} {orderProducts.length === 1 ? 'product' : 'products'} saved</p>
          </div>
        </div>

        {isLoading ? (
          <div className={styles.emptyState} role="status">
            <p>Loading purchase products…</p>
          </div>
        ) : loadError ? (
          <div className={styles.emptyState} role="alert">
            <p>Purchase products could not be loaded.</p>
            <span>{loadError}</span>
          </div>
        ) : orderProducts.length ? (
          <>
            <div className={styles.tableScroller}>
              <table className={styles.orderTable}>
                <thead>
                  <tr>
                    <th scope="col">Sr. No.</th>
                    {productFields.map(({ name }) => <th scope="col" key={name}>{name}</th>)}
                    <th scope="col"><span className={styles.visuallyHidden}>Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {orderProducts.map((item, index) => (
                    <tr key={item._id || item.Id}>
                      <td>{String(index + 1).padStart(2, '0')}</td>
                      <td>{item.Name}</td>
                      <td>{item.Id}</td>
                      <td>{item.Quantity}</td>
                      <td>{Number(item.PurchaseAmount).toFixed(2)}</td>
                      <td>{Number(item.PurchaseLaborcharge).toFixed(2)}</td>
                      <td>{Number(item.PurchaseTransportationcharge).toFixed(2)}</td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            className={styles.editButton}
                            type="button"
                            onClick={() => editProduct(item)}
                            aria-label={`Edit ${item.Name}`}
                          >
                            Edit
                          </button>
                          <button
                            className={styles.removeButton}
                            type="button"
                            onClick={() => removeProduct(item.Id)}
                            aria-label={`Remove ${item.Name}`}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={styles.footerNote}>
              Inventory products and saved purchase orders are stored separately.
            </p>
          </>
        ) : (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">+</span>
            <p>No products in inventory yet</p>
            <span>Add products to a purchase order above to receive them into inventory.</span>
          </div>
        )}
      </section>
    </main>
  )
}

export default Purchase
