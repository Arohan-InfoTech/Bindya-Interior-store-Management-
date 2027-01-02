import { useEffect, useRef, useState } from 'react'
import styles from '../Styles/billing.module.css'
import { resolveApiBaseUrl, requestApi } from '../api'
import { downloadDocumentPdf, previewDocumentPdf } from '../utils/pdf'

const API_BASE_URL = resolveApiBaseUrl()
const PRODUCTS_API_URL = `${API_BASE_URL}/api/products`
const BILLS_API_URL = `${API_BASE_URL}/api/bills`

const getToday = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const getMonthStart = () => `${getToday().slice(0, 7)}-01`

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

const getRecoveryAllocation = (amount) => {
  const labor = roundCurrency(amount / 3)
  const transportation = labor
  return {
    labor,
    transportation,
    bi: roundCurrency(amount - labor - transportation),
  }
}

const getProductOption = (product) => `${product.Name} — ${product.Id}`
const getBillKey = (bill) => bill._id || bill.Id

const Billing = () => {
  const itemKey = useRef(1)
  const [products, setProducts] = useState([])
  const [bills, setBills] = useState([])
  const [billId, setBillId] = useState('')
  const [clientName, setClientName] = useState('')
  const [clientMobile, setClientMobile] = useState('')
  const [billingDate, setBillingDate] = useState(getToday)
  const [items, setItems] = useState([createEmptyItem(0)])
  const [siteLaborCharge, setSiteLaborCharge] = useState('0')
  const [siteTransportationCharge, setSiteTransportationCharge] = useState('0')
  const [biCharge, setBiCharge] = useState('0')
  const [discountValue, setDiscountValue] = useState('0')
  const [receivedAmount, setReceivedAmount] = useState('0')
  const [message, setMessage] = useState('')
  const [dataError, setDataError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [activeView, setActiveView] = useState('create')
  const [selectedBillKey, setSelectedBillKey] = useState('')
  const [editingBillId, setEditingBillId] = useState(null)
  const [analysisStartDate, setAnalysisStartDate] = useState(getMonthStart)
  const [analysisEndDate, setAnalysisEndDate] = useState(getToday)

  useEffect(() => {
    let active = true

    const loadBillingData = async () => {
      try {
        const [productList, billList] = await Promise.all([
          requestApi(PRODUCTS_API_URL),
          requestApi(BILLS_API_URL),
        ])
        if (!Array.isArray(productList) || !Array.isArray(billList)) {
          throw new Error('The backend returned invalid billing data.')
        }

        if (active) {
          setProducts(productList)
          setBills(billList)
          setDataError('')
        }
      } catch (error) {
        if (active) setDataError(error.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }

    loadBillingData()
    return () => {
      active = false
    }
  }, [reloadKey])

  const productTotal = items.reduce((total, item) => {
    if (!Number.isFinite(item.productPrice)) return total
    return total + Math.round(item.productPrice * (Number(item.quantity) || 0) * 100) / 100
  }, 0)
  const siteLaborAmount = Number(siteLaborCharge) || 0
  const siteTransportationAmount = Number(siteTransportationCharge) || 0
  const biAmount = Number(biCharge) || 0
  const baseTotal = roundCurrency(
    productTotal + siteLaborAmount + siteTransportationAmount + biAmount,
  )
  const discountPercentage = Number(discountValue) || 0
  const invalidDiscountPercentage = discountPercentage >= 100
  const discountRecoveryAmount = discountPercentage > 0 && !invalidDiscountPercentage
    ? roundCurrency(baseTotal * discountPercentage / (100 - discountPercentage))
    : 0
  const discountAmount = discountRecoveryAmount
  const preDiscountTotal = roundCurrency(baseTotal + discountRecoveryAmount)
  const totalPayable = baseTotal
  const recoveryAllocation = getRecoveryAllocation(discountRecoveryAmount)
  const netIncome = roundCurrency(
    Number(receivedAmount || 0) - productTotal - siteLaborAmount - siteTransportationAmount,
  )
  const selectedBill = bills.find((bill) => getBillKey(bill) === selectedBillKey)
  const getBillPdfOptions = (bill) => ({
    kind: 'bill',
    clientName: bill.ClientName,
    clientMobile: bill.ClientMobile,
    date: bill.BillingDate,
    documentId: bill.Id,
    products: bill.Products,
    charges: {
      labor: bill.Sitelaborcharge,
      transportation: bill.SiteTransportationcharge,
      bi: bill.BindyaInteriorcharge,
    },
    discountValue: bill.DiscountValue,
    discountAmount: bill.DiscountAmount,
    totalPayable: bill.TotalPayableAmount,
  })
  const invalidAnalysisRange = analysisStartDate && analysisEndDate && analysisStartDate > analysisEndDate
  const analysisBills = invalidAnalysisRange
    ? []
    : bills.filter((bill) =>
      (!analysisStartDate || bill.BillingDate >= analysisStartDate) &&
      (!analysisEndDate || bill.BillingDate <= analysisEndDate),
    )
  const analyzedTotal = Math.round(analysisBills.reduce(
    (total, bill) => total + (Number(bill.TotalPayableAmount) || 0),
    0,
  ) * 100) / 100
  const analyzedNetIncome = Math.round(analysisBills.reduce(
    (total, bill) => total + (Number(bill.NetIncome) || 0),
    0,
  ) * 100) / 100

  const updateItem = (key, updates) => {
    setItems((currentItems) =>
      currentItems.map((item) => (item.key === key ? { ...item, ...updates } : item)),
    )
    setMessage('')
  }

  const resetForm = () => {
    setEditingBillId(null)
    setBillId('')
    setClientName('')
    setClientMobile('')
    setBillingDate(getToday())
    setItems([createEmptyItem(itemKey.current++)])
    setSiteLaborCharge('0')
    setSiteTransportationCharge('0')
    setBiCharge('0')
    setDiscountValue('0')
    setReceivedAmount('0')
  }

  const saveBill = async (event) => {
    event.preventDefault()

    if (Number(discountValue) >= 100) {
      setMessage('A 100% discount cannot preserve the original payable amount. Enter a discount below 100%.')
      return
    }

    if (items.some((item) => !item.productId || !Number(item.quantity) || Number(item.quantity) <= 0)) {
      setMessage('Select a product from the suggestions and enter a valid quantity for every row.')
      return
    }

    setIsSaving(true)
    setMessage('')

    try {
      const wasEditing = Boolean(editingBillId)
      const url = wasEditing
        ? `${BILLS_API_URL}/${encodeURIComponent(editingBillId)}`
        : BILLS_API_URL
      const savedBill = await requestApi(url, {
        method: wasEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          Id: billId.trim(),
          ClientName: clientName.trim(),
          ClientMobile: clientMobile.trim(),
          BillingDate: billingDate,
          Products: items.map((item) => ({
            ProductId: item.productId,
            Quantity: Number(item.quantity),
          })),
          Sitelaborcharge: Number(siteLaborCharge),
          SiteTransportationcharge: Number(siteTransportationCharge),
          BindyaInteriorcharge: Number(biCharge),
          DiscountType: 'percentage',
          DiscountValue: Number(discountValue),
          ReceivedAmount: Number(receivedAmount),
        }),
      })

      if (wasEditing) {
        setBills((currentBills) =>
          currentBills.map((bill) => (bill.Id === editingBillId ? savedBill : bill)),
        )
      } else {
        setBills((currentBills) => [savedBill, ...currentBills])
      }
      resetForm()
      setDataError('')
      setMessage(wasEditing ? 'Bill updated successfully.' : 'Bill saved successfully.')
    } catch (error) {
      setMessage(`Could not ${editingBillId ? 'update' : 'save'} bill: ${error.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const editBill = (bill) => {
    setEditingBillId(bill.Id)
    setBillId(bill.Id)
    setClientName(bill.ClientName || '')
    setClientMobile(bill.ClientMobile || '')
    setBillingDate(bill.BillingDate || getToday())
    setItems(
      (bill.Products || []).map((item) => {
        const key = itemKey.current++
        return {
          key,
          productQuery: `${item.ProductName} — ${item.ProductId}`,
          productId: item.ProductId,
          quantity: String(item.Quantity),
          productPrice: Number(item.ProductPrice),
        }
      }),
    )
    if (!bill.Products?.length) setItems([createEmptyItem(itemKey.current++)])
    const recoveryAllocation = getRecoveryAllocation(Number(bill.DiscountRecoveryAmount) || 0)
    setSiteLaborCharge(String(Math.max(
      0,
      (Number(bill.Sitelaborcharge) || 0) - recoveryAllocation.labor,
    )))
    setSiteTransportationCharge(String(Math.max(
      0,
      (Number(bill.SiteTransportationcharge) || 0) - recoveryAllocation.transportation,
    )))
    setBiCharge(String(Math.max(
      0,
      (Number(bill.BindyaInteriorcharge) || 0) - recoveryAllocation.bi,
    )))
    setDiscountValue(String(bill.DiscountValue || 0))
    setReceivedAmount(String(bill.ReceviedAmount || 0))
    setMessage(`Editing bill ${bill.Id}.`)
    setActiveView('create')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    resetForm()
    setMessage('Bill update cancelled.')
  }

  const refreshBills = () => {
    if (isLoading || isSaving) return
    setIsLoading(true)
    setDataError('')
    setReloadKey((key) => key + 1)
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>SALES</p>
          <h1 className={styles.title}>
            {activeView === 'client'
              ? 'Client’s Bill'
              : activeView === 'analysis'
                ? 'Bill Analysis'
                : 'Create a bill'}
          </h1>
          <p className={styles.subtitle}>
            {activeView === 'client'
              ? 'Review and print a client-friendly bill with site charges combined into BI charges.'
              : activeView === 'analysis'
                ? 'Review bill counts, payable totals, and net income for a selected date range.'
                : 'Product prices come from the saved product record. Charges apply once to the whole bill.'}
          </p>
        </div>
        <button
          className={styles.secondaryButton}
          type="button"
          onClick={refreshBills}
          disabled={isLoading || isSaving}
        >
          {isLoading ? 'Loading…' : 'Refresh'}
        </button>
      </header>

      <nav className={styles.viewTabs} aria-label="Billing sections">
        <button
          className={activeView === 'create' ? styles.activeTab : styles.tab}
          type="button"
          aria-current={activeView === 'create' ? 'page' : undefined}
          onClick={() => setActiveView('create')}
        >
          Create Bill
        </button>
        <button
          className={activeView === 'client' ? styles.activeTab : styles.tab}
          type="button"
          aria-current={activeView === 'client' ? 'page' : undefined}
          onClick={() => setActiveView('client')}
        >
          Client’s Bill
        </button>
        <button
          className={activeView === 'analysis' ? styles.activeTab : styles.tab}
          type="button"
          aria-current={activeView === 'analysis' ? 'page' : undefined}
          onClick={() => setActiveView('analysis')}
        >
          Bill Analysis
        </button>
      </nav>

      {dataError && (
        <div className={styles.errorBanner} role="alert">
          Billing data could not be loaded: {dataError}
        </div>
      )}

      {activeView === 'create' && <form className={styles.form} onSubmit={saveBill}>
        <section className={styles.card} aria-label="New bill">
          <div className={styles.invoiceSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.step}>BILLING DETAILS</p>
                <h2 id="client-heading">Client information</h2>
              </div>
            </div>
            <div className={styles.clientFields}>
              <label className={styles.field}>
                <span>Bill No. / ID</span>
                <input
                  type="text"
                  value={billId}
                  onChange={(event) => setBillId(event.target.value)}
                  placeholder="Enter bill number"
                  maxLength="80"
                  required
                />
              </label>
              <label className={styles.field}>
                <span>Client name</span>
                <input
                  type="text"
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                  placeholder="Enter client name"
                  autoComplete="name"
                  required
                />
              </label>
              <label className={styles.field}>
                <span>Mobile number</span>
                <input
                  type="tel"
                  value={clientMobile}
                  onChange={(event) => setClientMobile(event.target.value)}
                  placeholder="Enter mobile number"
                  autoComplete="tel"
                  required
                />
              </label>
              <label className={styles.dateField}>
                <span>Date of billing</span>
                <input
                  type="date"
                  value={billingDate}
                  onChange={(event) => setBillingDate(event.target.value)}
                  required
                />
              </label>
            </div>
          </div>

          <div className={styles.invoiceSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.step}>BILL ITEMS</p>
                <h2 id="products-heading">Products</h2>
              </div>
              <button
                className={styles.addButton}
                type="button"
                onClick={() => setItems((currentItems) => [...currentItems, createEmptyItem(itemKey.current++)])}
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
                    <th scope="col">Product ID</th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Product price</th>
                    <th scope="col">Line total</th>
                    <th scope="col"><span className={styles.visuallyHidden}>Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, index) => {
                    const selectedProduct = products.find((product) => product.Id === item.productId)
                    const lineTotal = selectedProduct
                      ? Math.round(Number(item.productPrice) * (Number(item.quantity) || 0) * 100) / 100
                      : 0
                    const listId = `product-options-${item.key}`

                    return (
                      <tr key={item.key}>
                        <td className={styles.serial}>{String(index + 1).padStart(2, '0')}</td>
                        <td>
                          <input
                            className={styles.tableInput}
                            type="text"
                            aria-label={`Product name, row ${index + 1}`}
                            list={listId}
                            placeholder="Search products"
                            value={item.productQuery}
                            onChange={(event) => {
                              const value = event.target.value
                              const product = products.find((candidate) => getProductOption(candidate) === value)
                              updateItem(item.key, {
                                productQuery: value,
                                productId: product ? product.Id : '',
                                productPrice: product ? Number(product.ProductPrice) : null,
                              })
                            }}
                            required
                          />
                          <datalist id={listId}>
                            {products.map((product) => (
                              <option key={product.Id} value={getProductOption(product)} />
                            ))}
                          </datalist>
                        </td>
                        <td className={styles.productId}>{selectedProduct?.Id || '—'}</td>
                        <td>
                          <input
                            className={`${styles.tableInput} ${styles.quantityInput}`}
                            type="number"
                            aria-label={`Quantity, row ${index + 1}`}
                            min="0.01"
                            step="any"
                            value={item.quantity}
                            onChange={(event) => updateItem(item.key, { quantity: event.target.value })}
                            required
                          />
                        </td>
                        <td className={styles.amount}>
                          {selectedProduct ? formatCurrency(item.productPrice) : '—'}
                        </td>
                        <td className={styles.amount}>
                          {selectedProduct ? formatCurrency(lineTotal) : '—'}
                        </td>
                        <td>
                          <button
                            className={styles.removeButton}
                            type="button"
                            aria-label={`Remove product row ${index + 1}`}
                            disabled={items.length === 1}
                            onClick={() => setItems((currentItems) => currentItems.filter(({ key }) => key !== item.key))}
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

            {products.length === 0 && !isLoading && !dataError && (
              <p className={styles.inlineNotice}>Add products on the Purchase page before creating a bill.</p>
            )}
          </div>

          <div className={styles.invoiceSection}>
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.step}>TOTAL SUMMARY</p>
                <h2 id="charges-heading">Charges and payable amount</h2>
              </div>
              <p className={styles.chargeNote}>Enter zero for charges that do not apply.</p>
            </div>

            <div className={styles.invoiceTotalsRow} aria-live="polite">
              <div className={styles.summaryCell}>
                <span>Product total</span>
                <strong>{formatCurrency(productTotal)}</strong>
              </div>
              <label className={`${styles.field} ${styles.summaryField}`}>
                <span>Site labor (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={siteLaborCharge}
                  onChange={(event) => setSiteLaborCharge(event.target.value)}
                  required
                />
              </label>
              <label className={`${styles.field} ${styles.summaryField}`}>
                <span>Site transportation (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={siteTransportationCharge}
                  onChange={(event) => setSiteTransportationCharge(event.target.value)}
                  required
                />
              </label>
              <label className={`${styles.field} ${styles.summaryField}`}>
                <span>BI charges (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={biCharge}
                  onChange={(event) => setBiCharge(event.target.value)}
                  required
                />
              </label>
              <div className={`${styles.summaryField} ${styles.discountField}`}>
                <span>Discount (%)</span>
                <input
                  type="number"
                  min="0"
                  max="99.99"
                  step="0.01"
                  value={discountValue}
                  onChange={(event) => setDiscountValue(event.target.value)}
                  required
                />
                {discountAmount > 0 && (
                  <span className={styles.discountSaved}>−{formatCurrency(discountAmount)}</span>
                )}
                {invalidDiscountPercentage && (
                  <span className={styles.discountError}>Must be less than 100% to preserve income.</span>
                )}
              </div>
              <div className={styles.summaryCell}>
                <span>Bill before discount</span>
                <strong>{formatCurrency(preDiscountTotal)}</strong>
              </div>
              <div className={styles.grandTotal}>
                <span>Total payable</span>
                <strong>{formatCurrency(totalPayable)}</strong>
              </div>
              <label className={`${styles.field} ${styles.summaryField}`}>
                <span>Received amount (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={receivedAmount}
                  onChange={(event) => setReceivedAmount(event.target.value)}
                  required
                />
              </label>
            </div>
            {discountRecoveryAmount > 0 && (
              <p className={styles.recoveryNote}>
                {formatCurrency(discountRecoveryAmount)} discount recovery is split across BI
                ({formatCurrency(recoveryAllocation.bi)}), site labor
                ({formatCurrency(recoveryAllocation.labor)}), and transportation
                ({formatCurrency(recoveryAllocation.transportation)}), keeping the payable total at
                {' '}{formatCurrency(totalPayable)}.
              </p>
            )}
            <div className={styles.netIncomeSummary}>
              <span>Net income <small>Received − products − site labor − site transportation</small></span>
              <strong>{formatCurrency(netIncome)}</strong>
            </div>
          </div>

          <div className={styles.formFooter}>
            <p className={styles.statusMessage} role="status">{message}</p>
            <div className={styles.formActions}>
              {editingBillId && (
                <button className={styles.secondaryButton} type="button" onClick={cancelEdit}>
                  Cancel edit
                </button>
              )}
              <button
                className={styles.primaryButton}
                type="submit"
                disabled={isSaving || isLoading || Boolean(dataError) || invalidDiscountPercentage}
              >
                {isSaving ? 'Saving bill…' : editingBillId ? 'Update bill' : 'Save bill'}
              </button>
            </div>
          </div>
        </section>
      </form>}

      {activeView === 'client' && (
        <div className={styles.clientBillLayout}>
          <section className={styles.savedSection} aria-labelledby="saved-bills-heading">
            <div className={styles.savedHeading}>
              <div>
                <p className={styles.step}>BILL RECORDS</p>
                <h2 id="saved-bills-heading">Select a client bill</h2>
              </div>
              <span className={styles.billCount}>{bills.length} saved</span>
            </div>
            {isLoading ? (
              <p className={styles.emptyState} role="status">Loading saved bills…</p>
            ) : bills.length ? (
              <div className={styles.clientBillList}>
                {bills.map((bill) => (
                  <article className={styles.clientBillItem} key={getBillKey(bill)}>
                    <div className={styles.clientBillDetails}>
                      <strong>{bill.ClientName || 'Client'}</strong>
                      <span>{bill.Id} · {bill.BillingDate} · {bill.Products?.length || 0} products</span>
                    </div>
                    <strong className={styles.clientBillAmount}>
                      {formatCurrency(Number(bill.TotalPayableAmount) || 0)}
                    </strong>
                    <div className={styles.billActions}>
                      <button
                        className={styles.viewBillButton}
                        type="button"
                        onClick={() => setSelectedBillKey(getBillKey(bill))}
                      >
                        View
                      </button>
                      <button
                        className={styles.editBillButton}
                        type="button"
                        onClick={() => editBill(bill)}
                      >
                        Edit
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className={styles.emptyState}>Save a bill first to create its client copy.</p>
            )}
          </section>

          {selectedBill && (
            <section className={`${styles.savedSection} ${styles.printArea}`} aria-labelledby="client-copy-heading">
              <div className={styles.clientCopyHeader}>
                <div>
                  <p className={styles.step}>CLIENT COPY</p>
                  <h2 id="client-copy-heading">Bill for {selectedBill.ClientName}</h2>
                  <p>
                    Bill No. {selectedBill.Id} <span aria-hidden="true">·</span> {selectedBill.ClientMobile}
                    <span aria-hidden="true"> · </span>{selectedBill.BillingDate}
                  </p>
                </div>
                <div className={styles.clientCopyActions}>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => previewDocumentPdf(getBillPdfOptions(selectedBill))}
                  >
                    Preview PDF
                  </button>
                  <button
                    className={styles.primaryButton}
                    type="button"
                    onClick={() => downloadDocumentPdf(getBillPdfOptions(selectedBill))}
                  >
                    Download PDF
                  </button>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => setSelectedBillKey('')}
                  >
                    Close preview
                  </button>
                </div>
              </div>
              <div className={styles.tableScroller}>
                <table className={styles.savedTable}>
                  <thead>
                    <tr>
                      <th scope="col">Sr. no.</th>
                      <th scope="col">Product</th>
                      <th scope="col">Product ID</th>
                      <th scope="col">Quantity</th>
                      <th scope="col">Product price</th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedBill.Products || []).map((item, index) => (
                      <tr key={`${item.ProductId}-${index}`}>
                        <td>{String(item.SrNo || index + 1).padStart(2, '0')}</td>
                        <td>{item.ProductName}</td>
                        <td>{item.ProductId}</td>
                        <td>{item.Quantity}</td>
                        <td>{formatCurrency(Number(item.ProductPrice) || 0)}</td>
                        <td>{formatCurrency(Number(item.LineTotal) || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className={styles.clientBillTotal}>
                <div>
                  <span>Product total</span>
                  <strong>{formatCurrency(
                    (selectedBill.Products || []).reduce(
                      (total, item) => total + (Number(item.LineTotal) || 0),
                      0,
                    ),
                  )}</strong>
                </div>
                <div>
                  <span>BI charges</span>
                  <strong>{formatCurrency(
                    (Number(selectedBill.BindyaInteriorcharge) || 0) +
                    (Number(selectedBill.Sitelaborcharge) || 0) +
                    (Number(selectedBill.SiteTransportationcharge) || 0),
                  )}</strong>
                </div>
                {(Number(selectedBill.DiscountAmount) || 0) > 0 && (
                  <div>
                    <span>Discount ({Number(selectedBill.DiscountValue) || 0}%)</span>
                    <strong className={styles.discountSaved}>−{formatCurrency(Number(selectedBill.DiscountAmount))}</strong>
                  </div>
                )}
                <div className={styles.clientPayable}>
                  <span>Total payable</span>
                  <strong>{formatCurrency(Number(selectedBill.TotalPayableAmount) || 0)}</strong>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {activeView === 'analysis' && (
        <section className={styles.savedSection} aria-labelledby="bill-analysis-heading">
          <div className={styles.analysisHeader}>
            <div>
              <p className={styles.step}>BILL OVERVIEW</p>
              <h2 id="bill-analysis-heading">Billing summary</h2>
            </div>
            <div className={styles.dateRange}>
              <label className={styles.field}>
                <span>From</span>
                <input
                  type="date"
                  value={analysisStartDate}
                  onChange={(event) => setAnalysisStartDate(event.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span>To</span>
                <input
                  type="date"
                  value={analysisEndDate}
                  onChange={(event) => setAnalysisEndDate(event.target.value)}
                />
              </label>
            </div>
          </div>
          {invalidAnalysisRange ? (
            <p className={styles.analysisNotice} role="alert">The start date must be on or before the end date.</p>
          ) : (
            <>
              <div className={styles.analysisCards}>
                <article className={styles.analysisCard}>
                  <span>Bills issued</span>
                  <strong>{analysisBills.length}</strong>
                </article>
                <article className={styles.analysisCard}>
                  <span>Total billed</span>
                  <strong>{formatCurrency(analyzedTotal)}</strong>
                </article>
                <article className={styles.analysisCard}>
                  <span>Average bill</span>
                  <strong>{formatCurrency(analysisBills.length ? analyzedTotal / analysisBills.length : 0)}</strong>
                </article>
                <article className={styles.analysisCard}>
                  <span>Total net income</span>
                  <strong>{formatCurrency(analyzedNetIncome)}</strong>
                </article>
              </div>
              {analysisBills.length ? (
                <div className={styles.tableScroller}>
                  <table className={styles.savedTable}>
                    <thead>
                      <tr>
                        <th scope="col">Client</th>
                        <th scope="col">Bill No.</th>
                        <th scope="col">Billing date</th>
                        <th scope="col">Products</th>
                        <th scope="col">Total payable</th>
                        <th scope="col">Net income</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analysisBills.map((bill) => (
                        <tr key={getBillKey(bill)}>
                          <td>{bill.ClientName}</td>
                          <td>{bill.Id}</td>
                          <td>{bill.BillingDate}</td>
                          <td>{bill.Products?.length || 0}</td>
                          <td className={styles.amount}>{formatCurrency(Number(bill.TotalPayableAmount) || 0)}</td>
                          <td className={styles.amount}>{formatCurrency(Number(bill.NetIncome) || 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={styles.emptyState}>No bills were saved in this date range.</p>
              )}
            </>
          )}
        </section>
      )}
    </main>
  )
}

export default Billing
