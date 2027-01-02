import { useEffect, useRef, useState } from 'react'
import styles from '../Styles/billing.module.css'
import { resolveApiBaseUrl, requestApi } from '../api'
import { downloadDocumentPdf, previewDocumentPdf } from '../utils/pdf'

const API_BASE_URL = resolveApiBaseUrl()
const PRODUCTS_API_URL = `${API_BASE_URL}/api/products`
const QUOTATIONS_API_URL = `${API_BASE_URL}/api/quotations`

const getToday = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const createEmptyItem = (key) => ({
  key,
  productQuery: '',
  productId: '',
  quantity: '1',
  productPrice: null,
})

const formatCurrency = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

const roundCurrency = (value) => Math.round(value * 100) / 100
const getProductOption = (product) => `${product.Name} — ${product.Id}`
const getQuotationKey = (quotation) => quotation._id || quotation.Id

const Quotation = () => {
  const itemKey = useRef(1)
  const [products, setProducts] = useState([])
  const [quotations, setQuotations] = useState([])
  const [quotationId, setQuotationId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientMobile, setClientMobile] = useState('')
  const [quotationDate, setQuotationDate] = useState(getToday)
  const [items, setItems] = useState([createEmptyItem(0)])
  const [siteLaborCharge, setSiteLaborCharge] = useState('0')
  const [siteTransportationCharge, setSiteTransportationCharge] = useState('0')
  const [biCharge, setBiCharge] = useState('0')
  const [discountValue, setDiscountValue] = useState('0')
  const [message, setMessage] = useState('')
  const [dataError, setDataError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [activeView, setActiveView] = useState('create')
  const [selectedQuotationKey, setSelectedQuotationKey] = useState('')
  const [editingQuotationId, setEditingQuotationId] = useState(null)

  useEffect(() => {
    let active = true
    const loadQuotationData = async () => {
      try {
        const [productList, quotationList] = await Promise.all([
          requestApi(PRODUCTS_API_URL),
          requestApi(QUOTATIONS_API_URL),
        ])
        if (!Array.isArray(productList) || !Array.isArray(quotationList)) {
          throw new Error('The backend returned invalid quotation data.')
        }
        if (active) {
          setProducts(productList)
          setQuotations(quotationList)
          setDataError('')
        }
      } catch (error) {
        if (active) setDataError(error.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }
    loadQuotationData()
    return () => { active = false }
  }, [reloadKey])

  const productTotal = items.reduce((total, item) => {
    if (!Number.isFinite(item.productPrice)) return total
    return total + Math.round(item.productPrice * (Number(item.quantity) || 0) * 100) / 100
  }, 0)
  const baseTotal = roundCurrency(
    productTotal +
    (Number(siteLaborCharge) || 0) +
    (Number(siteTransportationCharge) || 0) +
    (Number(biCharge) || 0),
  )
  const discountPercentage = Number(discountValue) || 0
  const invalidDiscountPercentage = discountPercentage >= 100
  const discountRecoveryAmount = discountPercentage > 0 && !invalidDiscountPercentage
    ? roundCurrency(baseTotal * discountPercentage / (100 - discountPercentage))
    : 0
  const preDiscountTotal = roundCurrency(baseTotal + discountRecoveryAmount)
  const selectedQuotation = quotations.find(
    (quotation) => getQuotationKey(quotation) === selectedQuotationKey,
  )

  const updateItem = (key, updates) => {
    setItems((currentItems) =>
      currentItems.map((item) => (item.key === key ? { ...item, ...updates } : item)),
    )
    setMessage('')
  }

  const resetForm = () => {
    setEditingQuotationId(null)
    setQuotationId('')
    setClientName('')
    setClientMobile('')
    setQuotationDate(getToday())
    setItems([createEmptyItem(itemKey.current++)])
    setSiteLaborCharge('0')
    setSiteTransportationCharge('0')
    setBiCharge('0')
    setDiscountValue('0')
  }

  const saveQuotation = async (event) => {
    event.preventDefault()
    if (Number(discountValue) >= 100) {
      setMessage('Discount must be less than 100%.')
      return
    }
    if (items.some((item) => !item.productId || !Number(item.quantity) || Number(item.quantity) <= 0)) {
      setMessage('Select a product from the suggestions and enter a valid quantity for every row.')
      return
    }

    setIsSaving(true)
    setMessage('')
    try {
      const wasEditing = Boolean(editingQuotationId)
      const url = wasEditing
        ? `${QUOTATIONS_API_URL}/${encodeURIComponent(editingQuotationId)}`
        : QUOTATIONS_API_URL
      const savedQuotation = await requestApi(url, {
        method: wasEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          Id: quotationId.trim(),
          ClientName: clientName.trim(),
          ClientMobile: clientMobile.trim(),
          QuotationDate: quotationDate,
          Products: items.map((item) => ({
            ProductId: item.productId,
            Quantity: Number(item.quantity),
          })),
          Sitelaborcharge: Number(siteLaborCharge),
          SiteTransportationcharge: Number(siteTransportationCharge),
          BindyaInteriorcharge: Number(biCharge),
          DiscountType: 'percentage',
          DiscountValue: Number(discountValue),
        }),
      })

      if (wasEditing) {
        setQuotations((current) =>
          current.map((quotation) => (quotation.Id === editingQuotationId ? savedQuotation : quotation)),
        )
      } else {
        setQuotations((current) => [savedQuotation, ...current])
      }
      resetForm()
      setDataError('')
      setMessage(wasEditing ? 'Quotation updated successfully.' : 'Quotation saved successfully.')
    } catch (error) {
      setMessage(`Could not ${editingQuotationId ? 'update' : 'save'} quotation: ${error.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const editQuotation = (quotation) => {
    setEditingQuotationId(quotation.Id)
    setQuotationId(quotation.Id)
    setClientName(quotation.ClientName || '')
    setClientMobile(quotation.ClientMobile || '')
    setQuotationDate(quotation.QuotationDate || getToday())
    setItems((quotation.Products || []).map((item) => ({
      key: itemKey.current++,
      productQuery: `${item.ProductName} — ${item.ProductId}`,
      productId: item.ProductId,
      quantity: String(item.Quantity),
      productPrice: Number(item.ProductPrice),
    })))
    if (!quotation.Products?.length) setItems([createEmptyItem(itemKey.current++)])
    setSiteLaborCharge(String(Math.max(0, (Number(quotation.Sitelaborcharge) || 0) - (Number(quotation.DiscountRecoveryAmount) || 0) / 3)))
    setSiteTransportationCharge(String(Math.max(0, (Number(quotation.SiteTransportationcharge) || 0) - (Number(quotation.DiscountRecoveryAmount) || 0) / 3)))
    setBiCharge(String(Math.max(0, (Number(quotation.BindyaInteriorcharge) || 0) - (Number(quotation.DiscountRecoveryAmount) || 0) + 2 * (Number(quotation.DiscountRecoveryAmount) || 0) / 3)))
    setDiscountValue(String(quotation.DiscountValue || 0))
    setActiveView('create')
    setMessage(`Editing quotation ${quotation.Id}.`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteQuotation = async (quotation) => {
    if (!window.confirm(`Delete quotation ${quotation.Id}?`)) return
    try {
      await requestApi(`${QUOTATIONS_API_URL}/${encodeURIComponent(quotation.Id)}`, { method: 'DELETE' })
      setQuotations((current) => current.filter((item) => item.Id !== quotation.Id))
      if (editingQuotationId === quotation.Id) resetForm()
      if (selectedQuotationKey === getQuotationKey(quotation)) setSelectedQuotationKey('')
      setMessage('Quotation deleted.')
    } catch (error) {
      setMessage(`Could not delete quotation: ${error.message}`)
    }
  }

  const pdfOptions = (quotation) => ({
    kind: 'quotation',
    clientName: quotation.ClientName,
    clientMobile: quotation.ClientMobile,
    date: quotation.QuotationDate,
    documentId: quotation.Id,
    products: quotation.Products,
    charges: {
      labor: quotation.Sitelaborcharge,
      transportation: quotation.SiteTransportationcharge,
      bi: quotation.BindyaInteriorcharge,
    },
    discountValue: quotation.DiscountValue,
    discountAmount: quotation.DiscountAmount,
    totalPayable: quotation.TotalPayableAmount,
  })

  const refresh = () => {
    if (isLoading || isSaving) return
    setIsLoading(true)
    setReloadKey((key) => key + 1)
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>SALES DOCUMENTS</p>
          <h1 className={styles.title}>{activeView === 'client' ? 'Client Quotations' : 'Create a quotation'}</h1>
          <p className={styles.subtitle}>Prepare a bill-like quotation without deducting stock or recording received amount.</p>
        </div>
        <button className={styles.secondaryButton} type="button" onClick={refresh} disabled={isLoading || isSaving}>
          {isLoading ? 'Loading…' : 'Refresh'}
        </button>
      </header>

      <nav className={styles.viewTabs} aria-label="Quotation sections">
        <button className={activeView === 'create' ? styles.activeTab : styles.tab} type="button" onClick={() => setActiveView('create')}>Create Quotation</button>
        <button className={activeView === 'client' ? styles.activeTab : styles.tab} type="button" onClick={() => setActiveView('client')}>Client Quotations</button>
      </nav>

      {dataError && <div className={styles.errorBanner} role="alert">Quotation data could not be loaded: {dataError}</div>}

      {activeView === 'create' && (
        <form className={styles.form} onSubmit={saveQuotation}>
          <section className={styles.card}>
            <div className={styles.invoiceSection}>
              <div className={styles.sectionHeading}>
                <div><p className={styles.step}>QUOTATION DETAILS</p><h2>Client information</h2></div>
              </div>
              <div className={styles.clientFields}>
                <label className={styles.field}><span>Quotation No. / ID</span><input value={quotationId} onChange={(event) => setQuotationId(event.target.value)} maxLength="80" placeholder="Enter quotation number" required /></label>
                <label className={styles.field}><span>Client name</span><input value={clientName} onChange={(event) => setClientName(event.target.value)} placeholder="Enter client name" autoComplete="name" required /></label>
                <label className={styles.field}><span>Mobile number</span><input value={clientMobile} onChange={(event) => setClientMobile(event.target.value)} placeholder="Enter mobile number" autoComplete="tel" required /></label>
                <label className={styles.dateField}><span>Quotation date</span><input type="date" value={quotationDate} onChange={(event) => setQuotationDate(event.target.value)} required /></label>
              </div>
            </div>

            <div className={styles.invoiceSection}>
              <div className={styles.sectionHeading}>
                <div><p className={styles.step}>QUOTATION ITEMS</p><h2>Products</h2></div>
                <button className={styles.addButton} type="button" onClick={() => setItems((current) => [...current, createEmptyItem(itemKey.current++)])}><span aria-hidden="true">+</span> Add product</button>
              </div>
              <div className={styles.tableScroller}>
                <table className={styles.itemsTable}>
                  <thead><tr><th>Sr. no.</th><th>Product name</th><th>Product ID</th><th>Quantity</th><th>Product price</th><th>Line total</th><th><span className={styles.visuallyHidden}>Actions</span></th></tr></thead>
                  <tbody>
                    {items.map((item, index) => {
                      const selectedProduct = products.find((product) => product.Id === item.productId)
                      const lineTotal = selectedProduct ? roundCurrency(Number(item.productPrice) * (Number(item.quantity) || 0)) : 0
                      const listId = `quotation-product-options-${item.key}`
                      return (
                        <tr key={item.key}>
                          <td className={styles.serial}>{String(index + 1).padStart(2, '0')}</td>
                          <td>
                            <input className={styles.tableInput} list={listId} placeholder="Search products" value={item.productQuery} onChange={(event) => {
                              const value = event.target.value
                              const product = products.find((candidate) => getProductOption(candidate) === value)
                              updateItem(item.key, { productQuery: value, productId: product ? product.Id : '', productPrice: product ? Number(product.ProductPrice) : null })
                            }} required />
                            <datalist id={listId}>{products.map((product) => <option key={product.Id} value={getProductOption(product)} />)}</datalist>
                          </td>
                          <td className={styles.productId}>{selectedProduct?.Id || '—'}</td>
                          <td><input className={`${styles.tableInput} ${styles.quantityInput}`} type="number" min="0.01" step="any" value={item.quantity} onChange={(event) => updateItem(item.key, { quantity: event.target.value })} required /></td>
                          <td className={styles.amount}>{selectedProduct ? formatCurrency(item.productPrice) : '—'}</td>
                          <td className={styles.amount}>{selectedProduct ? formatCurrency(lineTotal) : '—'}</td>
                          <td><button className={styles.removeButton} type="button" disabled={items.length === 1} onClick={() => setItems((current) => current.filter(({ key }) => key !== item.key))}>Remove</button></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className={styles.invoiceSection}>
              <div className={styles.sectionHeading}><div><p className={styles.step}>TOTAL SUMMARY</p><h2>Charges and quotation amount</h2></div></div>
              <div className={styles.invoiceTotalsRow}>
                <div className={styles.summaryCell}><span>Product total</span><strong>{formatCurrency(productTotal)}</strong></div>
                <label className={`${styles.field} ${styles.summaryField}`}><span>Site labor (₹)</span><input type="number" min="0" step="0.01" value={siteLaborCharge} onChange={(event) => setSiteLaborCharge(event.target.value)} required /></label>
                <label className={`${styles.field} ${styles.summaryField}`}><span>Site transportation (₹)</span><input type="number" min="0" step="0.01" value={siteTransportationCharge} onChange={(event) => setSiteTransportationCharge(event.target.value)} required /></label>
                <label className={`${styles.field} ${styles.summaryField}`}><span>BI charges (₹)</span><input type="number" min="0" step="0.01" value={biCharge} onChange={(event) => setBiCharge(event.target.value)} required /></label>
                <div className={`${styles.summaryField} ${styles.discountField}`}><span>Discount (%)</span><input type="number" min="0" max="99.99" step="0.01" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} required />{discountRecoveryAmount > 0 && <span className={styles.discountSaved}>−{formatCurrency(discountRecoveryAmount)}</span>}{invalidDiscountPercentage && <span className={styles.discountError}>Must be less than 100%.</span>}</div>
                <div className={styles.summaryCell}><span>Quotation before discount</span><strong>{formatCurrency(preDiscountTotal)}</strong></div>
                <div className={styles.grandTotal}><span>Total quotation</span><strong>{formatCurrency(baseTotal)}</strong></div>
              </div>
            </div>

            <div className={styles.formFooter}>
              <p className={styles.statusMessage} role="status">{message}</p>
              <div className={styles.formActions}>
                {editingQuotationId && <button className={styles.secondaryButton} type="button" onClick={() => { resetForm(); setMessage('Quotation edit cancelled.') }}>Cancel edit</button>}
                <button className={styles.primaryButton} type="submit" disabled={isSaving || isLoading || Boolean(dataError) || invalidDiscountPercentage}>{isSaving ? 'Saving…' : editingQuotationId ? 'Update quotation' : 'Save quotation'}</button>
              </div>
            </div>
          </section>
        </form>
      )}

      {activeView === 'client' && (
        <div className={styles.clientBillLayout}>
          <section className={styles.savedSection}>
            <div className={styles.savedHeading}><div><p className={styles.step}>QUOTATION RECORDS</p><h2>Select a client quotation</h2></div><span className={styles.billCount}>{quotations.length} saved</span></div>
            {isLoading ? <p className={styles.emptyState}>Loading saved quotations…</p> : quotations.length ? (
              <div className={styles.clientBillList}>{quotations.map((quotation) => (
                <article className={styles.clientBillItem} key={getQuotationKey(quotation)}>
                  <div className={styles.clientBillDetails}><strong>{quotation.ClientName}</strong><span>{quotation.Id} · {quotation.QuotationDate} · {quotation.Products?.length || 0} products</span></div>
                  <strong className={styles.clientBillAmount}>{formatCurrency(Number(quotation.TotalPayableAmount) || 0)}</strong>
                  <div className={styles.billActions}>
                    <button className={styles.viewBillButton} type="button" onClick={() => setSelectedQuotationKey(getQuotationKey(quotation))}>View</button>
                    <button className={styles.editBillButton} type="button" onClick={() => editQuotation(quotation)}>Edit</button>
                    <button className={styles.deleteButton} type="button" onClick={() => deleteQuotation(quotation)}>Delete</button>
                  </div>
                </article>
              ))}</div>
            ) : <p className={styles.emptyState}>Save a quotation first to create its client copy.</p>}
          </section>

          {selectedQuotation && (
            <section className={`${styles.savedSection} ${styles.printArea}`}>
              <div className={styles.clientCopyHeader}>
                <div><p className={styles.step}>CLIENT COPY</p><h2>Quotation for {selectedQuotation.ClientName}</h2><p>{selectedQuotation.Id} · {selectedQuotation.ClientMobile} · {selectedQuotation.QuotationDate}</p></div>
                <div className={styles.clientCopyActions}>
                  <button className={styles.secondaryButton} type="button" onClick={() => previewDocumentPdf(pdfOptions(selectedQuotation))}>Preview PDF</button>
                  <button className={styles.primaryButton} type="button" onClick={() => downloadDocumentPdf(pdfOptions(selectedQuotation))}>Download PDF</button>
                  <button className={styles.secondaryButton} type="button" onClick={() => setSelectedQuotationKey('')}>Close preview</button>
                </div>
              </div>
              <div className={styles.tableScroller}><table className={styles.savedTable}><thead><tr><th>Sr. no.</th><th>Product</th><th>Product ID</th><th>Quantity</th><th>Product price</th><th>Amount</th></tr></thead><tbody>{(selectedQuotation.Products || []).map((item, index) => <tr key={`${item.ProductId}-${index}`}><td>{String(item.SrNo || index + 1).padStart(2, '0')}</td><td>{item.ProductName}</td><td>{item.ProductId}</td><td>{item.Quantity}</td><td>{formatCurrency(item.ProductPrice)}</td><td>{formatCurrency(item.LineTotal)}</td></tr>)}</tbody></table></div>
              <div className={styles.clientBillTotal}>
                <div><span>Product total</span><strong>{formatCurrency((selectedQuotation.Products || []).reduce((total, item) => total + Number(item.LineTotal || 0), 0))}</strong></div>
                <div><span>Combined charges</span><strong>{formatCurrency((Number(selectedQuotation.BindyaInteriorcharge) || 0) + (Number(selectedQuotation.Sitelaborcharge) || 0) + (Number(selectedQuotation.SiteTransportationcharge) || 0))}</strong></div>
                {(Number(selectedQuotation.DiscountAmount) || 0) > 0 && <div><span>Discount ({Number(selectedQuotation.DiscountValue) || 0}%)</span><strong className={styles.discountSaved}>−{formatCurrency(Number(selectedQuotation.DiscountAmount))}</strong></div>}
                <div className={styles.clientPayable}><span>Quotation total</span><strong>{formatCurrency(Number(selectedQuotation.TotalPayableAmount) || 0)}</strong></div>
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  )
}

export default Quotation
