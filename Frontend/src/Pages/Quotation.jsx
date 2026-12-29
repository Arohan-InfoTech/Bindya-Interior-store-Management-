import { useRef, useState } from 'react'
import styles from '../Styles/quotation.module.css'

const STORAGE_KEY = 'store-management-quotations'

const createItem = (id) => ({
  id,
  productName: '',
  quantity: '1',
  price: '',
})

const getToday = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const formatCurrency = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value)

const readSavedQuotes = () => {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (!saved) return { quotes: [], error: '' }

    const quotes = JSON.parse(saved)
    if (!Array.isArray(quotes)) {
      return { quotes: [], error: 'Saved quotations could not be read. Create a new quotation to continue.' }
    }

    return { quotes, error: '' }
  } catch {
    return { quotes: [], error: 'Saved quotations could not be read. Create a new quotation to continue.' }
  }
}

const Quotation = () => {
  const [customerName, setCustomerName] = useState('')
  const [customerMobile, setCustomerMobile] = useState('')
  const [date, setDate] = useState(getToday)
  const [savedState, setSavedState] = useState(readSavedQuotes)
  const [items, setItems] = useState([createItem('item-0')])
  const [approximatePrice, setApproximatePrice] = useState(null)
  const [message, setMessage] = useState('')
  const [editingId, setEditingId] = useState(null)
  const itemCounter = useRef(0)
  const quoteCounter = useRef(savedState.quotes.length)

  const grandTotal = items.reduce(
    (total, item) => total + (Number(item.quantity) || 0) * (Number(item.price) || 0),
    0,
  )
  const enteredApproximatePrice = Number(approximatePrice)
  const effectiveTotalAmount = approximatePrice !== null &&
    approximatePrice !== '' &&
    Number.isFinite(enteredApproximatePrice)
    ? Math.max(0, enteredApproximatePrice)
    : grandTotal

  const updateItem = (id, field, value) => {
    setItems((currentItems) =>
      currentItems.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
    setMessage('')
  }

  const resetForm = () => {
    setCustomerName('')
    setCustomerMobile('')
    setDate(getToday())
    setItems([createItem(`item-${++itemCounter.current}`)])
    setApproximatePrice(null)
    setEditingId(null)
    setMessage('')
  }

  const persistQuotes = (quotes, successMessage) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(quotes))
      setSavedState({ quotes, error: '' })
      setMessage(successMessage)
      return true
    } catch {
      setMessage('Could not save this quotation in this browser. Check your browser storage settings and try again.')
      return false
    }
  }

  const saveQuotation = (event) => {
    event.preventDefault()
    const validItems = items.filter(
      (item) => item.productName.trim() && Number(item.quantity) > 0 && Number(item.price) >= 0,
    )

    if (!customerName.trim() || !customerMobile.trim()) {
      setMessage('Enter the customer name and mobile number before saving.')
      return
    }

    if (validItems.length !== items.length || validItems.length === 0) {
      setMessage('Complete the product name, quantity, and price for each item.')
      return
    }

    const quote = {
      id: editingId || `quotation-${++quoteCounter.current}`,
      customerName: customerName.trim(),
      customerMobile: customerMobile.trim(),
      date,
      items: validItems.map(({ productName, quantity, price }) => ({
        productName: productName.trim(),
        quantity: Number(quantity),
        price: Number(price),
      })),
      approximatePrice: effectiveTotalAmount,
      totalAmount: effectiveTotalAmount,
      discountPercentage: 0,
      discountAmount: 0,
      netPayable: effectiveTotalAmount,
    }
    const quotes = editingId
      ? savedState.quotes.map((savedQuote) => (savedQuote.id === editingId ? quote : savedQuote))
      : [quote, ...savedState.quotes]

    if (persistQuotes(quotes, editingId ? 'Quotation updated.' : 'Quotation saved for this client.')) {
      setEditingId(quote.id)
    }
  }

  const loadQuotation = (quote) => {
    setCustomerName(quote.customerName)
    setCustomerMobile(quote.customerMobile)
    setDate(quote.date)
    setItems(
      quote.items.map((item) => ({
        id: `item-${++itemCounter.current}`,
        productName: item.productName,
        quantity: String(item.quantity),
        price: String(item.price),
      })),
    )
    const savedSubtotal = (quote.items || []).reduce(
      (sum, item) => sum + Number(item.quantity) * Number(item.price),
      0,
    )
    setApproximatePrice(String(
      quote.approximatePrice ?? quote.netPayable ?? quote.totalAmount ?? savedSubtotal,
    ))
    setEditingId(quote.id)
    setMessage(`Editing the quotation for ${quote.customerName}.`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteQuotation = (id) => {
    const quotes = savedState.quotes.filter((quote) => quote.id !== id)
    if (persistQuotes(quotes, 'Saved quotation deleted.')) {
      if (editingId === id) resetForm()
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>SALES DOCUMENTS</p>
          <h1 className={styles.title}>Quotations</h1>
          <p className={styles.subtitle}>Prepare a clear estimate for each customer.</p>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.secondaryButton} type="button" onClick={resetForm}>
            New quotation
          </button>
        </div>
      </header>

      <form className={styles.form} onSubmit={saveQuotation}>
        <section className={styles.card} aria-labelledby="customer-heading">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.step}>CUSTOMER DETAILS</p>
              <h2 id="customer-heading">Customer details</h2>
            </div>
            <label className={styles.dateField}>
              <span>Quotation date</span>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
              />
            </label>
          </div>
          <div className={styles.customerFields}>
            <label className={styles.field}>
              <span>Customer name</span>
              <input
                type="text"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="Enter customer name"
                autoComplete="name"
                required
              />
            </label>
            <label className={styles.field}>
              <span>Customer mobile number</span>
              <input
                type="tel"
                value={customerMobile}
                onChange={(event) => setCustomerMobile(event.target.value)}
                placeholder="Enter mobile number"
                autoComplete="tel"
                required
              />
            </label>
          </div>

          <div className={styles.itemsSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.step}>ITEMS</p>
                <h2 id="products-heading">Products and pricing</h2>
              </div>
              <button
                className={styles.addButton}
                type="button"
                onClick={() =>
                  setItems((currentItems) => [...currentItems, createItem(`item-${++itemCounter.current}`)])
                }
              >
                <span aria-hidden="true">+</span> Add product
              </button>
            </div>

            <div className={styles.tableScroller}>
              <table className={styles.itemsTable}>
                <thead>
                  <tr>
                    <th scope="col">Sr. no.</th>
                    <th scope="col">Product name</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Price (₹)</th>
                    <th scope="col">Amount (₹)</th>
                    <th scope="col">
                      <span className={styles.visuallyHidden}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const amount = (Number(item.quantity) || 0) * (Number(item.price) || 0)
                    return (
                      <tr key={item.id}>
                        <td className={styles.serial}>{String(index + 1).padStart(2, '0')}</td>
                        <td>
                          <input
                            className={styles.tableInput}
                            type="text"
                            aria-label={`Product name, row ${index + 1}`}
                            placeholder="e.g. Lounge chair"
                            value={item.productName}
                            onChange={(event) => updateItem(item.id, 'productName', event.target.value)}
                            required
                          />
                        </td>
                        <td>
                          <input
                            className={`${styles.tableInput} ${styles.numberInput}`}
                            type="number"
                            aria-label={`Quantity, row ${index + 1}`}
                            min="0.01"
                            step="any"
                            value={item.quantity}
                            onChange={(event) => updateItem(item.id, 'quantity', event.target.value)}
                            required
                          />
                        </td>
                        <td>
                          <input
                            className={`${styles.tableInput} ${styles.numberInput}`}
                            type="number"
                            aria-label={`Price, row ${index + 1}`}
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={item.price}
                            onChange={(event) => updateItem(item.id, 'price', event.target.value)}
                            required
                          />
                        </td>
                        <td className={styles.amount}>{formatCurrency(amount)}</td>
                        <td>
                          <button
                            className={styles.removeButton}
                            type="button"
                            aria-label={`Remove product row ${index + 1}`}
                            disabled={items.length === 1}
                            onClick={() => setItems((currentItems) => currentItems.filter(({ id }) => id !== item.id))}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className={styles.mobileAdd}>
              <button
                className={styles.addButton}
                type="button"
                onClick={() =>
                  setItems((currentItems) => [...currentItems, createItem(`item-${++itemCounter.current}`)])
                }
              >
                <span aria-hidden="true">+</span> Add product
              </button>
            </div>

            <div className={styles.totals}>
              <p className={styles.taxNote}>
                <span className={styles.taxIcon} aria-hidden="true">i</span>
                Prices shown exclude GST. Applicable GST charges are not included in this quotation.
              </p>
              <div className={styles.totalLines}>
                <div className={styles.totalRow}>
                  <span>Subtotal</span>
                  <strong>{formatCurrency(grandTotal)}</strong>
                </div>
                <label className={`${styles.totalRow} ${styles.approximateRow}`}>
                  <span>
                    Quotation total
                    <small>Editable estimate</small>
                  </span>
                  <span className={styles.approximateInput}>
                    <span aria-hidden="true">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label="Quotation total"
                      value={approximatePrice === null ? grandTotal.toFixed(2) : approximatePrice}
                      onChange={(event) => setApproximatePrice(event.target.value)}
                    />
                  </span>
                </label>
              </div>
            </div>
          </div>
        </section>

        <div className={styles.formFooter}>
          <p className={styles.statusMessage} role="status">{message || savedState.error}</p>
          <button className={styles.primaryButton} type="submit">
            {editingId ? 'Update quotation' : 'Save quotation'}
          </button>
        </div>
      </form>

      <section className={styles.savedSection} aria-labelledby="saved-heading">
        <div className={styles.savedHeading}>
          <div>
            <p className={styles.step}>CLIENT RECORDS</p>
            <h2 id="saved-heading">Quotations by client</h2>
          </div>
          <span className={styles.quoteCount}>{savedState.quotes.length} saved</span>
        </div>
        {savedState.quotes.length ? (
          <div className={styles.savedList}>
            {savedState.quotes.map((quote) => {
              const total = quote.items.reduce(
                (sum, item) => sum + Number(item.quantity) * Number(item.price),
                0,
              )
              const savedQuotationTotal = Number.isFinite(Number(quote.netPayable))
                ? Number(quote.netPayable)
                : total
              return (
                <article className={styles.savedQuote} key={quote.id}>
                  <div className={styles.savedCustomer}>
                    <span className={styles.customerInitial} aria-hidden="true">
                      {quote.customerName.charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <h3>{quote.customerName}</h3>
                      <p>{quote.customerMobile} <span aria-hidden="true">·</span> {quote.date}</p>
                    </div>
                  </div>
                  <strong className={styles.savedTotal}>{formatCurrency(savedQuotationTotal)}</strong>
                  <div className={styles.savedActions}>
                    <button type="button" onClick={() => loadQuotation(quote)}>Open</button>
                    <button
                      className={styles.deleteButton}
                      type="button"
                      onClick={() => deleteQuotation(quote.id)}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : (
          <p className={styles.emptyState}>Saved quotations for each client will appear here.</p>
        )}
        <p className={styles.storageNote}>Quotations are saved by client name in this browser on this device.</p>
      </section>
    </main>
  )
}

export default Quotation
