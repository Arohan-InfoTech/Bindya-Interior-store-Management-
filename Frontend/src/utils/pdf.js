import { jsPDF } from 'jspdf'

const formatCurrency = (value) =>
  `Rs. ${Number(value || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

const sanitizeFileName = (value) =>
  Array.from(String(value || 'Client'))
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('')
    .trim()
    .replace(/[<>:"/\\|?*]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '') || 'Client'

const addDocumentHeader = (pdf, title, clientName, documentId, date, mobile) => {
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(18)
  pdf.text('Bindya Interior', 14, 18)
  pdf.setFontSize(12)
  pdf.text(title, 196, 18, { align: 'right' })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(10)
  pdf.text(`Client: ${clientName}`, 14, 29)
  pdf.text(`Mobile: ${mobile}`, 14, 35)
  pdf.text(`${documentId ? `${title.replace('QUOTATION', 'Quotation').replace('BILL', 'Bill')} No.: ${documentId}` : ''}`, 196, 29, { align: 'right' })
  pdf.text(`Date: ${date}`, 196, 35, { align: 'right' })
  pdf.setDrawColor(180)
  pdf.line(14, 40, 196, 40)
}

const addProductTable = (pdf, products, startY) => {
  let y = startY
  const columns = [
    { label: 'Sr.', x: 14, width: 12 },
    { label: 'Product', x: 26, width: 82 },
    { label: 'Qty', x: 108, width: 18 },
    { label: 'Price', x: 126, width: 32 },
    { label: 'Amount', x: 158, width: 38 },
  ]

  pdf.setFont('helvetica', 'bold')
  pdf.setFillColor(240, 246, 244)
  pdf.rect(14, y - 5, 182, 8, 'F')
  columns.forEach((column) => pdf.text(column.label, column.x, y))
  y += 7

  pdf.setFont('helvetica', 'normal')
  for (const [index, item] of (products || []).entries()) {
    if (y > 270) {
      pdf.addPage()
      y = 20
    }
    const productName = String(item.ProductName || '').slice(0, 42)
    pdf.text(String(item.SrNo || index + 1), 14, y)
    pdf.text(productName, 26, y)
    pdf.text(String(item.Quantity), 108, y)
    pdf.text(formatCurrency(item.ProductPrice), 126, y)
    pdf.text(formatCurrency(item.LineTotal), 158, y)
    y += 8
  }

  return y
}

export const createDocumentPdf = ({ kind, clientName, clientMobile, date, documentId, products, charges, discountValue, discountAmount, totalPayable }) => {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const isBill = kind === 'bill'
  addDocumentHeader(
    pdf,
    isBill ? 'BILL' : 'QUOTATION',
    clientName,
    documentId,
    date,
    clientMobile,
  )

  let y = addProductTable(pdf, products, 48)
  y += 8

  const productTotal = (products || []).reduce(
    (total, item) => total + (Number(item.LineTotal) || 0),
    0,
  )
  const totalCharges = Object.values(charges || {}).reduce(
    (total, value) => total + (Number(value) || 0),
    0,
  )

  pdf.setFont('helvetica', 'normal')
  pdf.text('Product total', 126, y)
  pdf.text(formatCurrency(productTotal), 196, y, { align: 'right' })
  y += 7
  pdf.text('Combined charges', 126, y)
  pdf.text(formatCurrency(totalCharges), 196, y, { align: 'right' })
  y += 7

  if (Number(discountAmount) > 0) {
    pdf.text(`Discount (${Number(discountValue) || 0}%)`, 126, y)
    pdf.text(`-${formatCurrency(discountAmount)}`, 196, y, { align: 'right' })
    y += 7
  }

  pdf.setFont('helvetica', 'bold')
  pdf.text(isBill ? 'Total payable' : 'Quotation total', 126, y)
  pdf.text(formatCurrency(totalPayable), 196, y, { align: 'right' })

  const fileName = `${sanitizeFileName(clientName)}-${isBill ? 'Bill' : 'Quotation'}.pdf`
  return { pdf, fileName }
}

export const previewDocumentPdf = (options) => {
  const { pdf, fileName } = createDocumentPdf(options)
  const url = URL.createObjectURL(pdf.output('blob'))
  const preview = window.open(url, '_blank')
  if (!preview) {
    URL.revokeObjectURL(url)
    throw new Error('The PDF preview window was blocked. Allow popups and try again.')
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  pdf.setProperties({ title: fileName })
}

export const downloadDocumentPdf = (options) => {
  const { pdf, fileName } = createDocumentPdf(options)
  pdf.save(fileName)
}
