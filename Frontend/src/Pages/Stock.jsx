import { useEffect, useMemo, useState } from 'react'
import styles from '../Styles/stock.module.css'
import { isServerUnavailable, resolveApiBaseUrl, requestApi } from '../api'

const API_BASE_URL = resolveApiBaseUrl()
const PRODUCTS_API_URL = `${API_BASE_URL}/api/products`

const PRODUCT_FIELDS = [
  { name: 'Name', label: 'Product name', type: 'text', placeholder: 'e.g. Lounge chair' },
  { name: 'Id', label: 'Product ID', type: 'text', placeholder: 'e.g. CH-001' },
  { name: 'Quantity', label: 'Quantity in stock', type: 'number', min: '0', step: 'any' },
  { name: 'PurchaseAmount', label: 'Purchase amount', type: 'number', min: '0', step: '0.01' },
  { name: 'PurchaseLaborcharge', label: 'Purchase labor charge', type: 'number', min: '0', step: '0.01' },
  {
    name: 'PurchaseTransportationcharge',
    label: 'Purchase transportation charge',
    type: 'number',
    min: '0',
    step: '0.01',
  },
]

const createEmptyProduct = () => ({
  Name: '',
  Id: '',
  Quantity: '',
  PurchaseAmount: '',
  PurchaseLaborcharge: '',
  PurchaseTransportationcharge: '',
})

const Stock = () => {
  const [products, setProducts] = useState([])
  const [activeSection, setActiveSection] = useState('availability')
  const [availabilitySearch, setAvailabilitySearch] = useState('')
  const [managementSearch, setManagementSearch] = useState('')
  const [editingProductId, setEditingProductId] = useState('')
  const [form, setForm] = useState(createEmptyProduct)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    const loadProducts = async () => {
      try {
        const productList = await requestApi(PRODUCTS_API_URL)
        if (!Array.isArray(productList)) {
          throw new Error('The backend returned an invalid product list.')
        }

        if (active) {
          setProducts(productList)
          setLoadError('')
        }
      } catch (error) {
        if (active) setLoadError(error.message)
      } finally {
        if (active) setIsLoading(false)
      }
    }

    loadProducts()
    return () => {
      active = false
    }
  }, [reloadKey])

  const totalUnits = useMemo(
    () => products.reduce((total, product) => total + (Number(product.Quantity) || 0), 0),
    [products],
  )
  const availabilityResults = products.filter((product) =>
    product.Name.toLowerCase().includes(availabilitySearch.trim().toLowerCase()),
  )
  const managementResults = products.filter((product) =>
    product.Name.toLowerCase().includes(managementSearch.trim().toLowerCase()),
  )

  const refreshProducts = () => {
    if (isLoading || isSaving) return
    setLoadError('')
    setIsLoading(true)
    setReloadKey((key) => key + 1)
  }

  const startNewProduct = () => {
    setEditingProductId('')
    setForm(createEmptyProduct())
    setMessage('')
  }

  const startEditingProduct = (product) => {
    setEditingProductId(product.Id)
    setForm({
      Name: product.Name,
      Id: product.Id,
      Quantity: String(product.Quantity),
      PurchaseAmount: String(product.PurchaseAmount),
      PurchaseLaborcharge: String(product.PurchaseLaborcharge),
      PurchaseTransportationcharge: String(product.PurchaseTransportationcharge),
    })
    setMessage(`Editing ${product.Name}.`)
    document.getElementById('stock-product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const saveProduct = async (event) => {
    event.preventDefault()
    const productData = {
      Name: form.Name.trim(),
      Id: form.Id.trim(),
      Quantity: Number(form.Quantity),
      PurchaseAmount: Number(form.PurchaseAmount),
      PurchaseLaborcharge: Number(form.PurchaseLaborcharge),
      PurchaseTransportationcharge: Number(form.PurchaseTransportationcharge),
    }
    const isEditing = Boolean(editingProductId)
    const existingProduct = isEditing
      ? null
      : products.find((product) => product.Id === productData.Id)
    const url = isEditing
      ? `${PRODUCTS_API_URL}/${encodeURIComponent(editingProductId)}`
      : existingProduct
        ? `${PRODUCTS_API_URL}/${encodeURIComponent(existingProduct.Id)}/stock-in`
        : PRODUCTS_API_URL

    setIsSaving(true)
    setMessage('')
    try {
      const savedProduct = await requestApi(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(productData),
      })

      setProducts((currentProducts) => [
        savedProduct,
        ...currentProducts.filter(
          (product) => product.Id !== (editingProductId || existingProduct?.Id),
        ),
      ])
      setEditingProductId('')
      setForm(createEmptyProduct())
      setMessage(isEditing
        ? 'Stock details updated.'
        : existingProduct
          ? `${productData.Quantity} units added. ${savedProduct.Name} stock is now ${savedProduct.Quantity}.`
          : 'Product added with its opening stock.')
      setLoadError('')
    } catch (error) {
      setMessage(`Could not save product: ${error.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const deleteProduct = async (product) => {
    const confirmed = window.confirm(
      `Delete ${product.Name} (${product.Id}) from the product database? This cannot be undone.`,
    )
    if (!confirmed) return

    setMessage('')
    try {
      await requestApi(`${PRODUCTS_API_URL}/${encodeURIComponent(product.Id)}`, {
        method: 'DELETE',
      })
      setProducts((currentProducts) =>
        currentProducts.filter((currentProduct) => currentProduct.Id !== product.Id),
      )
      if (editingProductId === product.Id) startNewProduct()
      setMessage(`${product.Name} was deleted from the database.`)
    } catch (error) {
      setMessage(`Could not delete product: ${error.message}`)
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>INVENTORY</p>
          <h1 className={styles.title}>Stock management</h1>
          <p className={styles.subtitle}>
            Look up current quantities or manage products saved in your inventory.
          </p>
        </div>
        <button
          className={styles.secondaryButton}
          type="button"
          onClick={refreshProducts}
          disabled={isLoading || isSaving}
        >
          {isLoading ? 'Loading...' : 'Refresh stock'}
        </button>
      </header>

      <section className={styles.summary} aria-label="Inventory summary">
        <div className={styles.summaryCard}>
          <span className={styles.summaryIcon} aria-hidden="true">P</span>
          <div>
            <span className={styles.summaryLabel}>Products</span>
            <strong>{products.length}</strong>
          </div>
        </div>
        <div className={styles.summaryCard}>
          <span className={`${styles.summaryIcon} ${styles.quantityIcon}`} aria-hidden="true">Q</span>
          <div>
            <span className={styles.summaryLabel}>Units in stock</span>
            <strong>{totalUnits.toLocaleString()}</strong>
          </div>
        </div>
        <div className={styles.summaryNote}>
          Quantities are read from the product database. Refresh to fetch the latest stock.
        </div>
      </section>

      <nav className={styles.sectionTabs} aria-label="Stock operations">
        <button
          className={activeSection === 'availability' ? styles.activeTab : styles.tab}
          type="button"
          aria-current={activeSection === 'availability' ? 'page' : undefined}
          onClick={() => setActiveSection('availability')}
        >
          Check availability
        </button>
        <button
          className={activeSection === 'manage' ? styles.activeTab : styles.tab}
          type="button"
          aria-current={activeSection === 'manage' ? 'page' : undefined}
          onClick={() => setActiveSection('manage')}
        >
          Update stock
        </button>
      </nav>

      {activeSection === 'availability' ? (
        <section className={styles.card} aria-labelledby="availability-heading">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.eyebrow}>LIVE INVENTORY</p>
              <h2 id="availability-heading">Check availability</h2>
              <p>Search by product name to see its current quantity.</p>
            </div>
            <label className={styles.searchField}>
              <span className={styles.searchIcon} aria-hidden="true">⌕</span>
              <input
                type="search"
                value={availabilitySearch}
                onChange={(event) => setAvailabilitySearch(event.target.value)}
                placeholder="Search product name"
                aria-label="Search stock by product name"
              />
            </label>
          </div>

          {loadError ? (
            <div className={styles.errorState} role="alert">
              <strong>
                {isServerUnavailable(new Error(loadError))
                  ? 'Server unavailable, please retry'
                  : 'Stock could not be loaded.'}
              </strong>
              {!isServerUnavailable(new Error(loadError)) && <span>{loadError}</span>}
              <button className={styles.secondaryButton} type="button" onClick={refreshProducts}>
                Retry
              </button>
            </div>
          ) : isLoading ? (
            <div className={styles.emptyState} role="status">Loading stock...</div>
          ) : availabilityResults.length ? (
            <div className={styles.tableScroller}>
              <table className={styles.stockTable}>
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col">Product ID</th>
                    <th scope="col">Available quantity</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {availabilityResults.map((product) => {
                    const quantity = Number(product.Quantity) || 0
                    return (
                      <tr key={product._id || product.Id}>
                        <td className={styles.productName}>{product.Name}</td>
                        <td className={styles.productId}>{product.Id}</td>
                        <td className={styles.quantity}>{quantity.toLocaleString()}</td>
                        <td>
                          <span className={quantity > 0 ? styles.inStock : styles.outOfStock}>
                            {quantity > 0 ? 'In stock' : 'Out of stock'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className={styles.emptyState}>
              {products.length ? 'No product names match your search.' : 'No products in stock yet.'}
            </div>
          )}
          {!loadError && !isLoading && availabilityResults.length > 0 && (
            <p className={styles.tableFooter}>
              Showing {availabilityResults.length} of {products.length} products
            </p>
          )}
        </section>
      ) : (
        <div className={styles.manageGrid}>
          <section className={styles.card} aria-labelledby="manage-heading">
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.eyebrow}>PRODUCT DATABASE</p>
                <h2 id="manage-heading">Find a product</h2>
                <p>Search by name to edit its details or remove it from the database.</p>
              </div>
              <button className={styles.addButton} type="button" onClick={startNewProduct}>
                Add product
              </button>
            </div>

            <label className={styles.searchField}>
              <span className={styles.searchIcon} aria-hidden="true">⌕</span>
              <input
                type="search"
                value={managementSearch}
                onChange={(event) => setManagementSearch(event.target.value)}
                placeholder="Search by product name"
                aria-label="Search products to update or delete"
              />
            </label>

            {loadError ? (
              <div className={styles.errorState} role="alert">
                <strong>
                  {isServerUnavailable(new Error(loadError))
                    ? 'Server unavailable, please retry'
                    : 'Products could not be loaded.'}
                </strong>
                {!isServerUnavailable(new Error(loadError)) && <span>{loadError}</span>}
                {isServerUnavailable(new Error(loadError)) && (
                  <button className={styles.secondaryButton} type="button" onClick={refreshProducts}>
                    Retry
                  </button>
                )}
              </div>
            ) : isLoading ? (
              <div className={styles.emptyState} role="status">Loading products...</div>
            ) : managementResults.length ? (
              <ul className={styles.productList}>
                {managementResults.map((product) => (
                  <li className={styles.productRow} key={product._id || product.Id}>
                    <div className={styles.productDetails}>
                      <strong>{product.Name}</strong>
                      <span>{product.Id} <span aria-hidden="true">·</span> {Number(product.Quantity) || 0} in stock</span>
                    </div>
                    <div className={styles.rowActions}>
                      <button
                        className={styles.editButton}
                        type="button"
                        onClick={() => startEditingProduct(product)}
                      >
                        Edit
                      </button>
                      <button
                        className={styles.deleteButton}
                        type="button"
                        onClick={() => deleteProduct(product)}
                        aria-label={`Delete ${product.Name}`}
                        disabled={isSaving}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={styles.emptyState}>
                {products.length ? 'No product names match your search.' : 'No products in the database.'}
              </div>
            )}
          </section>

          <section className={styles.card} id="stock-product-form" aria-labelledby="product-form-heading">
            <div className={styles.sectionHeading}>
              <div>
                <p className={styles.eyebrow}>{editingProductId ? 'EDIT INVENTORY' : 'NEW INVENTORY ITEM'}</p>
                <h2 id="product-form-heading">
                  {editingProductId ? 'Update stock details' : 'Add a product'}
                </h2>
                <p>
                  Fields match the Product schema. A new ID creates a product; an existing ID adds the entered quantity to stock.
                </p>
              </div>
            </div>

            <form className={styles.productForm} onSubmit={saveProduct}>
              <div className={styles.fieldsGrid}>
                {PRODUCT_FIELDS.map(({ name, label, ...inputProps }) => (
                  <label className={styles.field} key={name}>
                    <span>{label}</span>
                    <input
                      {...inputProps}
                      name={name}
                      value={form[name]}
                      onChange={(event) => {
                        setForm((currentForm) => ({
                          ...currentForm,
                          [name]: event.target.value,
                        }))
                        setMessage('')
                      }}
                      required
                    />
                  </label>
                ))}
              </div>

              <div className={styles.formFooter}>
                <p className={styles.message} role="status" aria-live="polite">{message}</p>
                <div className={styles.formActions}>
                  {editingProductId && (
                    <button className={styles.cancelButton} type="button" onClick={startNewProduct}>
                      Cancel
                    </button>
                  )}
                  <button className={styles.addButton} type="submit" disabled={isSaving}>
                    {isSaving ? 'Saving...' : editingProductId ? 'Save changes' : 'Add to stock'}
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

export default Stock
