require('dotenv').config();

const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const fs = require('node:fs');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const path = require('node:path');
const Product = require('./Models/Product');
const Bill = require('./Models/Bill');
const Quotation = require('./Models/Quotation');
const PurchaseOrder = require('./Models/PurchaseOrder');
const Note = require('./Models/Note');
const User = require('./Models/User');
const registerUserRoutes = require('./Routes/userRoutes');
const { requireAuthentication } = require('./Auth');
const connectToDatabase = require('./Connection');

const PRODUCT_FIELDS = [
    'Name',
    'Id',
    'Quantity',
    'PurchaseAmount',
    'PurchaseLaborcharge',
    'PurchaseTransportationcharge'
];

const NOTE_NODE_TYPES = new Set([
    'doc',
    'paragraph',
    'text',
    'heading',
    'blockquote',
    'bulletList',
    'orderedList',
    'listItem',
    'codeBlock',
    'hardBreak',
    'horizontalRule'
]);
const NOTE_MARK_TYPES = new Set(['bold', 'italic', 'strike', 'code', 'underline']);
const NOTE_TTL_MS = 24 * 60 * 60 * 1000;

const calculateProductPrice = (product) => Number((
    Number(product.PurchaseAmount) +
    Number(product.PurchaseLaborcharge) +
    Number(product.PurchaseTransportationcharge)
).toFixed(2));

const roundCurrency = (amount) => Number(amount.toFixed(2));

const serializeProduct = (product) => {
    const data = typeof product.toObject === 'function' ? product.toObject() : { ...product };
    return {
        ...data,
        ProductPrice: calculateProductPrice(data)
    };
};

const pickProductFields = (body) => Object.fromEntries(
    PRODUCT_FIELDS
        .filter((field) => Object.prototype.hasOwnProperty.call(body, field))
        .map((field) => [field, body[field]])
);

const createApiError = (status, message) => Object.assign(new Error(message), { status });

const isValidNoteNode = (node) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) ||
        !NOTE_NODE_TYPES.has(node.type)) {
        return false;
    }

    if (node.type === 'text' && typeof node.text !== 'string') return false;
    if (node.type !== 'text' && node.text !== undefined) return false;
    if (node.content !== undefined &&
        (!Array.isArray(node.content) || !node.content.every(isValidNoteNode))) {
        return false;
    }
    if (node.marks !== undefined &&
        (!Array.isArray(node.marks) ||
            !node.marks.every((mark) =>
                mark && typeof mark === 'object' && NOTE_MARK_TYPES.has(mark.type)))) {
        return false;
    }
    return true;
};

const buildNoteData = (body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createApiError(400, 'A note object is required.');
    }

    const title = typeof body.Title === 'string' ? body.Title.trim() : '';
    if (!title || title.length > 120) {
        throw createApiError(400, 'Note title is required and must be 120 characters or fewer.');
    }

    const content = body.Content;
    if (!content || typeof content !== 'object' || Array.isArray(content) ||
        content.type !== 'doc' || !Array.isArray(content.content) ||
        !content.content.every(isValidNoteNode)) {
        throw createApiError(400, 'Note content must be a valid rich-text document.');
    }

    return { Title: title, Content: content };
};

const getProductQuantities = (products = []) => {
    const quantities = new Map();
    for (const item of products) {
        if (!item?.ProductId) continue;
        quantities.set(
            item.ProductId,
            (quantities.get(item.ProductId) || 0) + Number(item.Quantity || 0)
        );
    }
    return quantities;
};

const getInventoryChanges = (previousProducts, nextProducts) => {
    const previousQuantities = getProductQuantities(previousProducts);
    const nextQuantities = getProductQuantities(nextProducts);
    const productIds = new Set([...previousQuantities.keys(), ...nextQuantities.keys()]);

    return [...productIds]
        .map((productId) => ({
            productId,
            delta: (previousQuantities.get(productId) || 0) - (nextQuantities.get(productId) || 0)
        }))
        .filter((change) => change.delta !== 0);
};

const reverseInventoryChanges = async (ProductModel, appliedChanges) => {
    for (const change of [...appliedChanges].reverse()) {
        const product = await ProductModel.findOneAndUpdate(
            { Id: change.productId },
            { $inc: { Quantity: -change.delta } },
            { new: true }
        );
        if (!product) {
            throw new Error(`Could not restore stock for product "${change.productId}".`);
        }
    }
};

const applyInventoryChanges = async (ProductModel, changes) => {
    const appliedChanges = [];

    try {
        for (const change of changes) {
            const filter = { Id: change.productId };
            if (change.delta < 0) {
                filter.Quantity = { $gte: -change.delta };
            }

            const product = await ProductModel.findOneAndUpdate(
                filter,
                { $inc: { Quantity: change.delta } },
                { new: true }
            );

            if (!product) {
                const currentProduct = await ProductModel.findOne({ Id: change.productId });
                if (!currentProduct) {
                    throw createApiError(404, `Product "${change.productId}" was not found.`);
                }

                const available = Number(currentProduct.Quantity) || 0;
                if (available <= 0) {
                    throw createApiError(409, `Product "${currentProduct.Name}" is not available in stock.`);
                }
                throw createApiError(
                    409,
                    `Insufficient stock for "${currentProduct.Name}". Available: ${available}; requested: ${-change.delta}.`
                );
            }

            appliedChanges.push(change);
        }
    } catch (error) {
        try {
            await reverseInventoryChanges(ProductModel, appliedChanges);
        } catch (rollbackError) {
            console.error('Could not roll back inventory changes:', rollbackError);
            throw createApiError(500, 'The inventory update failed and stock could not be restored. Please contact support.');
        }
        throw error;
    }

    return appliedChanges;
};

const buildBillData = async (body, ProductModel) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createApiError(400, 'A bill object is required.');
    }

    const billId = typeof body.Id === 'string' ? body.Id.trim() : '';
    const clientName = typeof body.ClientName === 'string' ? body.ClientName.trim() : '';
    const clientMobile = typeof body.ClientMobile === 'string' ? body.ClientMobile.trim() : '';
    const billingDate = typeof body.BillingDate === 'string' ? body.BillingDate : '';
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(billingDate);
    const parsedDate = dateParts
        ? new Date(Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3])))
        : null;

    if (!billId || billId.length > 80) {
        throw createApiError(400, 'Enter a bill number or Id (up to 80 characters).');
    }

    if (!clientName || !clientMobile || !parsedDate || parsedDate.toISOString().slice(0, 10) !== billingDate) {
        throw createApiError(400, 'Enter a client name, mobile number, and valid billing date.');
    }

    if (!Array.isArray(body.Products) || body.Products.length === 0) {
        throw createApiError(400, 'Add at least one product to the bill.');
    }

    const chargeFields = [
        ['Sitelaborcharge', 'Site labor charge'],
        ['SiteTransportationcharge', 'Site transportation charge'],
        ['BindyaInteriorcharge', 'BI charge']
    ];
    const charges = {};
    for (const [field, label] of chargeFields) {
        const rawValue = body[field];
        const value = rawValue === null ||
            (typeof rawValue === 'string' && !rawValue.trim())
            ? NaN
            : Number(rawValue);
        if (!Number.isFinite(value) || value < 0) {
            throw createApiError(400, `${label} must be a non-negative number.`);
        }
        charges[field] = roundCurrency(value);
    }

    const rawReceivedAmount = body.ReceivedAmount;
    const receivedAmount = rawReceivedAmount === null ||
        (typeof rawReceivedAmount === 'string' && !rawReceivedAmount.trim())
        ? NaN
        : Number(rawReceivedAmount);
    if (!Number.isFinite(receivedAmount) || receivedAmount < 0) {
        throw createApiError(400, 'Received amount must be a non-negative number.');
    }

    const discountType = body.DiscountType === 'percentage' ? 'percentage' : 'amount';
    const rawDiscountValue = body.DiscountValue;
    const discountValue = rawDiscountValue === null ||
        rawDiscountValue === undefined ||
        (typeof rawDiscountValue === 'string' && !rawDiscountValue.trim())
        ? 0
        : Number(rawDiscountValue);
    if (!Number.isFinite(discountValue) || discountValue < 0) {
        throw createApiError(400, 'Discount value must be a non-negative number.');
    }
    if (discountType === 'percentage' && discountValue > 100) {
        throw createApiError(400, 'Discount percentage cannot be more than 100.');
    }
    if (discountType === 'percentage' && discountValue === 100) {
        throw createApiError(400, 'A 100% discount cannot preserve the original payable amount.');
    }

    const billedProducts = [];
    for (const [index, item] of body.Products.entries()) {
        const productId = typeof item?.ProductId === 'string' ? item.ProductId.trim() : '';
        const quantity = Number(item?.Quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
            throw createApiError(400, `Product row ${index + 1} needs a valid product and quantity.`);
        }

        const product = await ProductModel.findOne({ Id: productId });
        if (!product) {
            throw createApiError(404, `Product "${productId}" was not found.`);
        }

        const productPrice = calculateProductPrice(product);
        if (!Number.isFinite(productPrice) || productPrice < 0) {
            throw createApiError(400, `Product "${productId}" has an invalid database price.`);
        }

        billedProducts.push({
            SrNo: index + 1,
            ProductName: product.Name,
            ProductId: product.Id,
            Quantity: quantity,
            ProductPrice: productPrice,
            LineTotal: roundCurrency(productPrice * quantity)
        });
    }

    const productsTotal = billedProducts.reduce((total, item) => total + item.LineTotal, 0);
    const baseAmount = roundCurrency(
        productsTotal +
        charges.Sitelaborcharge +
        charges.SiteTransportationcharge +
        charges.BindyaInteriorcharge
    );
    const discountRecoveryAmount = roundCurrency(
        discountType === 'percentage'
            ? baseAmount * discountValue / (100 - discountValue)
            : discountValue
    );
    const laborRecovery = roundCurrency(discountRecoveryAmount / 3);
    const transportationRecovery = laborRecovery;
    const biRecovery = roundCurrency(
        discountRecoveryAmount - laborRecovery - transportationRecovery
    );
    const adjustedCharges = {
        Sitelaborcharge: roundCurrency(charges.Sitelaborcharge + laborRecovery),
        SiteTransportationcharge: roundCurrency(
            charges.SiteTransportationcharge + transportationRecovery
        ),
        BindyaInteriorcharge: roundCurrency(charges.BindyaInteriorcharge + biRecovery)
    };
    const discountAmount = discountRecoveryAmount;
    const totalPayableAmount = baseAmount;
    const netIncome = roundCurrency(
        receivedAmount -
        productsTotal -
        charges.Sitelaborcharge -
        charges.SiteTransportationcharge
    );

    return {
        Id: billId,
        ClientName: clientName,
        ClientMobile: clientMobile,
        BillingDate: billingDate,
        Products: billedProducts,
        ...adjustedCharges,
        DiscountType: discountType,
        DiscountValue: roundCurrency(discountValue),
        DiscountAmount: discountAmount,
        DiscountRecoveryAmount: discountRecoveryAmount,
        TotalPayableAmount: totalPayableAmount,
        ReceviedAmount: roundCurrency(receivedAmount),
        NetIncome: netIncome
    };
};

const buildQuotationData = async (body, ProductModel) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createApiError(400, 'A quotation object is required.');
    }

    const quotationId = typeof body.Id === 'string' ? body.Id.trim() : '';
    const clientName = typeof body.ClientName === 'string' ? body.ClientName.trim() : '';
    const clientMobile = typeof body.ClientMobile === 'string' ? body.ClientMobile.trim() : '';
    const quotationDate = typeof body.QuotationDate === 'string' ? body.QuotationDate : '';
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(quotationDate);
    const parsedDate = dateParts
        ? new Date(Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3])))
        : null;

    if (!quotationId || quotationId.length > 80) {
        throw createApiError(400, 'Enter a quotation number or Id (up to 80 characters).');
    }
    if (!clientName || !clientMobile || !parsedDate ||
        parsedDate.toISOString().slice(0, 10) !== quotationDate) {
        throw createApiError(400, 'Enter a client name, mobile number, and valid quotation date.');
    }
    if (!Array.isArray(body.Products) || body.Products.length === 0) {
        throw createApiError(400, 'Add at least one product to the quotation.');
    }

    const chargeFields = [
        ['Sitelaborcharge', 'Site labor charge'],
        ['SiteTransportationcharge', 'Site transportation charge'],
        ['BindyaInteriorcharge', 'BI charge']
    ];
    const charges = {};
    for (const [field, label] of chargeFields) {
        const rawValue = body[field];
        const value = rawValue === null ||
            (typeof rawValue === 'string' && !rawValue.trim())
            ? NaN
            : Number(rawValue);
        if (!Number.isFinite(value) || value < 0) {
            throw createApiError(400, `${label} must be a non-negative number.`);
        }
        charges[field] = roundCurrency(value);
    }

    const discountType = body.DiscountType === 'percentage' ? 'percentage' : 'amount';
    const rawDiscountValue = body.DiscountValue;
    const discountValue = rawDiscountValue === null ||
        rawDiscountValue === undefined ||
        (typeof rawDiscountValue === 'string' && !rawDiscountValue.trim())
        ? 0
        : Number(rawDiscountValue);
    if (!Number.isFinite(discountValue) || discountValue < 0) {
        throw createApiError(400, 'Discount value must be a non-negative number.');
    }
    if (discountType === 'percentage' && discountValue >= 100) {
        throw createApiError(400, 'Discount percentage must be less than 100.');
    }

    const quotedProducts = [];
    for (const [index, item] of body.Products.entries()) {
        const productId = typeof item?.ProductId === 'string' ? item.ProductId.trim() : '';
        const quantity = Number(item?.Quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
            throw createApiError(400, `Product row ${index + 1} needs a valid product and quantity.`);
        }

        const product = await ProductModel.findOne({ Id: productId });
        if (!product) {
            throw createApiError(404, `Product "${productId}" was not found.`);
        }

        const productPrice = calculateProductPrice(product);
        quotedProducts.push({
            SrNo: index + 1,
            ProductName: product.Name,
            ProductId: product.Id,
            Quantity: quantity,
            ProductPrice: productPrice,
            LineTotal: roundCurrency(productPrice * quantity)
        });
    }

    const productsTotal = quotedProducts.reduce((total, item) => total + item.LineTotal, 0);
    const baseAmount = roundCurrency(
        productsTotal +
        charges.Sitelaborcharge +
        charges.SiteTransportationcharge +
        charges.BindyaInteriorcharge
    );
    const discountRecoveryAmount = roundCurrency(
        discountType === 'percentage'
            ? baseAmount * discountValue / (100 - discountValue)
            : discountValue
    );
    const laborRecovery = roundCurrency(discountRecoveryAmount / 3);
    const transportationRecovery = laborRecovery;
    const biRecovery = roundCurrency(
        discountRecoveryAmount - laborRecovery - transportationRecovery
    );

    return {
        Id: quotationId,
        ClientName: clientName,
        ClientMobile: clientMobile,
        QuotationDate: quotationDate,
        Products: quotedProducts,
        Sitelaborcharge: roundCurrency(charges.Sitelaborcharge + laborRecovery),
        SiteTransportationcharge: roundCurrency(
            charges.SiteTransportationcharge + transportationRecovery
        ),
        BindyaInteriorcharge: roundCurrency(charges.BindyaInteriorcharge + biRecovery),
        DiscountType: discountType,
        DiscountValue: roundCurrency(discountValue),
        DiscountAmount: discountRecoveryAmount,
        DiscountRecoveryAmount: discountRecoveryAmount,
        TotalPayableAmount: baseAmount
    };
};

const buildPurchaseOrderData = (body) => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createApiError(400, 'A purchase order object is required.');
    }

    const sellerName = typeof body.SellerName === 'string' ? body.SellerName.trim() : '';
    const purchaseDate = typeof body.PurchaseDate === 'string' ? body.PurchaseDate : '';
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(purchaseDate);
    const parsedDate = dateParts
        ? new Date(Date.UTC(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3])))
        : null;

    if (!sellerName || sellerName.length > 120 ||
        !parsedDate || Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== purchaseDate) {
        throw createApiError(400, 'Enter a seller name and valid purchase date.');
    }
    if (!Array.isArray(body.Products) || body.Products.length === 0) {
        throw createApiError(400, 'Add at least one product to the purchase order.');
    }

    const productIds = new Set();
    const products = body.Products.map((item, index) => {
        const name = typeof item?.Name === 'string' ? item.Name.trim() : '';
        const productId = typeof item?.Id === 'string' ? item.Id.trim() : '';
        const parseNumber = (value) =>
            value === null || value === undefined ||
            (typeof value === 'string' && !value.trim())
                ? NaN
                : Number(value);
        const quantity = parseNumber(item?.Quantity);
        const purchaseAmount = parseNumber(item?.PurchaseAmount);
        const laborCharge = parseNumber(item?.PurchaseLaborcharge);
        const transportationCharge = parseNumber(item?.PurchaseTransportationcharge);

        if (!name || name.length > 120 || !productId || productId.length > 80 ||
            !Number.isFinite(quantity) || quantity <= 0 ||
            !Number.isFinite(purchaseAmount) || purchaseAmount < 0 ||
            !Number.isFinite(laborCharge) || laborCharge < 0 ||
            !Number.isFinite(transportationCharge) || transportationCharge < 0) {
            throw createApiError(400, `Product row ${index + 1} has invalid details.`);
        }
        if (productIds.has(productId)) {
            throw createApiError(400, `Product "${productId}" can only appear once in a purchase order.`);
        }
        productIds.add(productId);

        const productPrice = calculateProductPrice({
            PurchaseAmount: purchaseAmount,
            PurchaseLaborcharge: laborCharge,
            PurchaseTransportationcharge: transportationCharge
        });
        const lineTotal = roundCurrency(productPrice * quantity);
        if (!Number.isFinite(productPrice) || !Number.isFinite(lineTotal)) {
            throw createApiError(400, `Product row ${index + 1} has an amount that is too large.`);
        }

        return {
            ProductName: name,
            ProductId: productId,
            Quantity: quantity,
            PurchaseAmount: roundCurrency(purchaseAmount),
            PurchaseLaborcharge: roundCurrency(laborCharge),
            PurchaseTransportationcharge: roundCurrency(transportationCharge),
            ProductPrice: productPrice,
            LineTotal: lineTotal
        };
    });

    return {
        SellerName: sellerName,
        PurchaseDate: purchaseDate,
        Products: products,
        TotalAmount: roundCurrency(products.reduce((total, item) => total + item.LineTotal, 0))
    };
};

const createApp = (
    ProductModel = Product,
    BillModel = Bill,
    NoteModel = Note,
    UserModel = User,
    { requireAuth = false } = {},
    PurchaseOrderModel = PurchaseOrder,
    QuotationModel = Quotation
) => {
    const app = express();
    app.disable('x-powered-by');

    const allowedOrigins = [
        'https://bindya-interior-store-management-1.onrender.com',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:3000'
    ];
    const extraOrigins = [
        process.env.CLIENT_URL || '',
        process.env.FRONTEND_ORIGINS || ''
    ].join(',');
    for (const origin of extraOrigins
        .split(',')
        .map((value) => value.trim().replace(/\/+$/, ''))
        .filter(Boolean)) {
        if (!allowedOrigins.includes(origin)) allowedOrigins.push(origin);
    }

    app.use(cors({
        origin: (origin, callback) => {
            const normalizedOrigin = origin?.trim().replace(/\/+$/, '');
            if (!normalizedOrigin || allowedOrigins.includes(normalizedOrigin)) {
                callback(null, true);
                return;
            }
            callback(new Error(`Origin ${origin} is not allowed by CORS.`));
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Cookie'],
        optionsSuccessStatus: 204
    }));
    app.use(cookieParser());
    app.use(express.json({ limit: '1mb' }));
    app.get('/api/health', (req, res) => {
        const mongoState = mongoose.connection.readyState;
        const mongodb = {
            0: 'disconnected',
            1: 'connected',
            2: 'connecting',
            3: 'disconnecting'
        }[mongoState] || 'unknown';
        const isHealthy = mongodb === 'connected';
        return res.status(isHealthy ? 200 : 503).json({
            status: isHealthy ? 'ok' : 'degraded',
            server: 'running',
            mongodb
        });
    });
    registerUserRoutes(app, UserModel);
    if (requireAuth) {
        app.use('/api', requireAuthentication);
    }

    app.get('/api/products', async (req, res) => {
        const products = await ProductModel.find().sort({ createdAt: -1 });
        res.json(products.map(serializeProduct));
    });

    app.get('/api/bills', async (req, res) => {
        const bills = await BillModel.find().sort({ createdAt: -1 });
        res.json(bills);
    });

    app.get('/api/quotations', async (req, res) => {
        const quotations = await QuotationModel.find().sort({ createdAt: -1 });
        res.json(quotations);
    });

    app.get('/api/purchase-orders', async (req, res) => {
        const purchaseOrders = await PurchaseOrderModel.find().sort({ createdAt: -1 });
        res.json(purchaseOrders);
    });

    app.get('/api/notes', async (req, res) => {
        const notes = await NoteModel.find({
            createdAt: { $gte: new Date(Date.now() - NOTE_TTL_MS) }
        }).sort({ updatedAt: -1 });
        return res.json(notes);
    });

    app.post('/api/notes', async (req, res) => {
        const note = new NoteModel(buildNoteData(req.body));
        await note.save();
        return res.status(201).json(note);
    });

    app.put('/api/notes/:id', async (req, res) => {
        const noteData = buildNoteData(req.body);
        const note = await NoteModel.findOneAndUpdate(
            {
                _id: req.params.id,
                createdAt: { $gte: new Date(Date.now() - NOTE_TTL_MS) }
            },
            noteData,
            { new: true, runValidators: true }
        );
        if (!note) {
            return res.status(404).json({ message: 'Note was not found.' });
        }
        return res.json(note);
    });

    app.post('/api/bills', async (req, res) => {
        const billData = await buildBillData(req.body, ProductModel);
        if (await BillModel.findOne({ Id: billData.Id })) {
            return res.status(409).json({ message: `Bill "${billData.Id}" already exists.` });
        }

        const appliedChanges = await applyInventoryChanges(
            ProductModel,
            getInventoryChanges([], billData.Products)
        );
        const bill = new BillModel({ ...billData, StockDeducted: true });
        try {
            await bill.save();
        } catch (error) {
            try {
                await reverseInventoryChanges(ProductModel, appliedChanges);
            } catch (rollbackError) {
                console.error('Could not restore inventory after bill save failed:', rollbackError);
                throw createApiError(500, 'The bill could not be saved and stock could not be restored. Please contact support.');
            }
            if (error.code === 11000) {
                return res.status(409).json({ message: `Bill "${billData.Id}" already exists.` });
            }
            throw error;
        }
        return res.status(201).json(bill);
    });

    app.put('/api/bills/:id', async (req, res) => {
        const existingBill = await BillModel.findOne({ Id: req.params.id });
        if (!existingBill) {
            return res.status(404).json({ message: 'Bill was not found.' });
        }

        const billData = await buildBillData(req.body, ProductModel);
        if (billData.Id !== existingBill.Id && await BillModel.findOne({ Id: billData.Id })) {
            return res.status(409).json({ message: `Bill "${billData.Id}" already exists.` });
        }

        const previousProducts = existingBill.StockDeducted
            ? existingBill.Products
            : [];
        const appliedChanges = await applyInventoryChanges(
            ProductModel,
            getInventoryChanges(previousProducts, billData.Products)
        );
        Object.assign(existingBill, billData);
        existingBill.StockDeducted = true;
        try {
            await existingBill.save();
        } catch (error) {
            try {
                await reverseInventoryChanges(ProductModel, appliedChanges);
            } catch (rollbackError) {
                console.error('Could not restore inventory after bill update failed:', rollbackError);
                throw createApiError(500, 'The bill could not be updated and stock could not be restored. Please contact support.');
            }
            if (error.code === 11000) {
                return res.status(409).json({ message: `Bill "${billData.Id}" already exists.` });
            }
            throw error;
        }
        return res.json(existingBill);
    });

    app.post('/api/quotations', async (req, res) => {
        const quotationData = await buildQuotationData(req.body, ProductModel);
        if (await QuotationModel.findOne({ Id: quotationData.Id })) {
            return res.status(409).json({ message: `Quotation "${quotationData.Id}" already exists.` });
        }
        try {
            const quotation = new QuotationModel(quotationData);
            await quotation.save();
            return res.status(201).json(quotation);
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ message: `Quotation "${quotationData.Id}" already exists.` });
            }
            throw error;
        }
    });

    app.put('/api/quotations/:id', async (req, res) => {
        const existingQuotation = await QuotationModel.findOne({ Id: req.params.id });
        if (!existingQuotation) {
            return res.status(404).json({ message: 'Quotation was not found.' });
        }

        const quotationData = await buildQuotationData(req.body, ProductModel);
        if (quotationData.Id !== existingQuotation.Id &&
            await QuotationModel.findOne({ Id: quotationData.Id })) {
            return res.status(409).json({ message: `Quotation "${quotationData.Id}" already exists.` });
        }

        Object.assign(existingQuotation, quotationData);
        try {
            await existingQuotation.save();
            return res.json(existingQuotation);
        } catch (error) {
            if (error.code === 11000) {
                return res.status(409).json({ message: `Quotation "${quotationData.Id}" already exists.` });
            }
            throw error;
        }
    });

    app.delete('/api/quotations/:id', async (req, res) => {
        const quotation = await QuotationModel.findOneAndDelete({ Id: req.params.id });
        if (!quotation) {
            return res.status(404).json({ message: 'Quotation was not found.' });
        }
        return res.status(204).send();
    });

    app.post('/api/purchase-orders', async (req, res) => {
        const purchaseOrderData = {
            Id: `PO-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            ...buildPurchaseOrderData(req.body)
        };
        const appliedChanges = [];

        try {
            for (const item of purchaseOrderData.Products) {
                const existingProduct = await ProductModel.findOne({ Id: item.ProductId });

                if (existingProduct) {
                    const previousProduct = typeof existingProduct.toObject === 'function'
                        ? existingProduct.toObject()
                        : { ...existingProduct };
                    const updates = {
                        Name: item.ProductName,
                        PurchaseAmount: item.PurchaseAmount,
                        PurchaseLaborcharge: item.PurchaseLaborcharge,
                        PurchaseTransportationcharge: item.PurchaseTransportationcharge,
                        ProductPrice: item.ProductPrice,
                        LastPurchaseAt: new Date(),
                        LastPurchaseQuantity: item.Quantity
                    };
                    const updatedProduct = await ProductModel.findOneAndUpdate(
                        { Id: item.ProductId },
                        { $inc: { Quantity: item.Quantity }, $set: updates },
                        { new: true, runValidators: true }
                    );
                    if (!updatedProduct) {
                        throw createApiError(404, `Product "${item.ProductId}" was not found.`);
                    }
                    appliedChanges.push({
                        type: 'existing',
                        productId: item.ProductId,
                        quantity: item.Quantity,
                        previousProduct
                    });
                    continue;
                }

                const newProduct = new ProductModel({
                    Name: item.ProductName,
                    Id: item.ProductId,
                    Quantity: item.Quantity,
                    PurchaseAmount: item.PurchaseAmount,
                    PurchaseLaborcharge: item.PurchaseLaborcharge,
                    PurchaseTransportationcharge: item.PurchaseTransportationcharge,
                    ProductPrice: item.ProductPrice,
                    LastPurchaseAt: new Date(),
                    LastPurchaseQuantity: item.Quantity
                });
                await newProduct.save();
                appliedChanges.push({ type: 'new', productId: item.ProductId });
            }

            const purchaseOrder = new PurchaseOrderModel(purchaseOrderData);
            await purchaseOrder.save();
            return res.status(201).json(purchaseOrder);
        } catch (error) {
            try {
                for (const change of [...appliedChanges].reverse()) {
                    if (change.type === 'new') {
                        const removedProduct = await ProductModel.findOneAndDelete({ Id: change.productId });
                        if (!removedProduct) {
                            throw new Error(`Could not remove product "${change.productId}" during rollback.`);
                        }
                        continue;
                    }

                    const previousFields = [
                        'Name',
                        'PurchaseAmount',
                        'PurchaseLaborcharge',
                        'PurchaseTransportationcharge',
                        'ProductPrice',
                        'LastPurchaseAt',
                        'LastPurchaseQuantity'
                    ];
                    const restoredFields = Object.fromEntries(previousFields
                        .filter((field) => change.previousProduct[field] !== undefined)
                        .map((field) => [field, change.previousProduct[field]]));
                    const unsetFields = Object.fromEntries(previousFields
                        .filter((field) => change.previousProduct[field] === undefined)
                        .map((field) => [field, 1]));
                    const update = {
                        $inc: { Quantity: -change.quantity },
                        $set: restoredFields
                    };
                    if (Object.keys(unsetFields).length) update.$unset = unsetFields;

                    const restoredProduct = await ProductModel.findOneAndUpdate(
                        { Id: change.productId },
                        update,
                        { new: true }
                    );
                    if (!restoredProduct) {
                        throw new Error(`Could not restore product "${change.productId}" during rollback.`);
                    }
                }
            } catch (rollbackError) {
                console.error('Could not roll back products after purchase order save failed:', rollbackError);
                throw createApiError(
                    500,
                    'The purchase order could not be saved and product inventory could not be restored. Please contact support.'
                );
            }
            throw error;
        }
    });

    app.post('/api/products', async (req, res) => {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ message: 'A product object is required.' });
        }

        const productData = pickProductFields(req.body);
        productData.LastPurchaseAt = new Date();
        productData.LastPurchaseQuantity = Number(productData.Quantity);
        const product = new ProductModel(productData);
        await product.save();
        return res.status(201).json(serializeProduct(product));
    });

    app.post('/api/products/:id/stock-in', async (req, res) => {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ message: 'A stock receipt object is required.' });
        }

        const quantity = Number(req.body.Quantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
            return res.status(400).json({ message: 'Received quantity must be greater than zero.' });
        }

        const product = await ProductModel.findOne({ Id: req.params.id });
        if (!product) {
            return res.status(404).json({ message: 'Product was not found.' });
        }

        const updates = {};
        if (Object.prototype.hasOwnProperty.call(req.body, 'Name')) {
            const name = typeof req.body.Name === 'string' ? req.body.Name.trim() : '';
            if (!name) {
                return res.status(400).json({ message: 'Product name cannot be empty.' });
            }
            updates.Name = name;
        }

        for (const field of [
            'PurchaseAmount',
            'PurchaseLaborcharge',
            'PurchaseTransportationcharge'
        ]) {
            if (!Object.prototype.hasOwnProperty.call(req.body, field)) continue;
            const value = Number(req.body[field]);
            if (!Number.isFinite(value) || value < 0) {
                return res.status(400).json({ message: `${field} must be a non-negative number.` });
            }
            updates[field] = value;
        }

        const currentProduct = typeof product.toObject === 'function' ? product.toObject() : product;
        const updatedProduct = await ProductModel.findOneAndUpdate(
            { Id: req.params.id },
            {
                $inc: { Quantity: quantity },
                $set: {
                    ...updates,
                    ProductPrice: calculateProductPrice({ ...currentProduct, ...updates }),
                    LastPurchaseAt: new Date(),
                    LastPurchaseQuantity: quantity
                }
            },
            { new: true, runValidators: true }
        );
        if (!updatedProduct) {
            return res.status(404).json({ message: 'Product was not found.' });
        }

        return res.json(serializeProduct(updatedProduct));
    });

    app.put('/api/products/:id', async (req, res) => {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ message: 'Product updates must be a JSON object.' });
        }

        const updates = pickProductFields(req.body);
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ message: 'Provide at least one valid Product field to update.' });
        }

        const product = await ProductModel.findOne({ Id: req.params.id });
        if (!product) {
            return res.status(404).json({ message: 'Product was not found.' });
        }

        Object.assign(product, updates);
        await product.save();
        return res.json(serializeProduct(product));
    });

    app.delete('/api/products/:id', async (req, res) => {
        const product = await ProductModel.findOneAndDelete({ Id: req.params.id });
        if (!product) {
            return res.status(404).json({ message: 'Product was not found.' });
        }

        return res.json({ message: 'Product deleted.' });
    });

    app.use('/api', (req, res) => {
        res.status(404).json({ message: 'API endpoint was not found.' });
    });

    const frontendDist = process.env.FRONTEND_DIST_DIR ||
        path.join(__dirname, '..', 'Frontend', 'dist');
    const frontendIndex = path.join(frontendDist, 'index.html');
    if (fs.existsSync(frontendIndex)) {
        app.use(express.static(frontendDist));
        app.use((req, res, next) => {
            if (req.method !== 'GET') return next();
            return res.sendFile(frontendIndex);
        });
    } else {
        app.get('/', (req, res) => res.send('Shri Ganesh'));
    }

    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);

        if (error.name === 'ValidationError' || error.name === 'CastError') {
            return res.status(400).json({ message: error.message });
        }

        if (error.code === 11000) {
            if (error.keyPattern?.UserName) {
                return res.status(409).json({ message: 'That username is already in use.' });
            }
            return res.status(409).json({ message: 'A product with this Id already exists.' });
        }

        if (error.status >= 400 && error.status < 500) {
            return res.status(error.status).json({ message: error.message });
        }

        console.error('API request failed:', error);
        return res.status(500).json({ message: 'The request could not be completed. Please try again.' });
    });

    return app;
};

const app = createApp();
const PORT = process.env.PORT === undefined ? 3000 : Number(process.env.PORT);

const ensureDefaultAdmin = async (UserModel = User) => {
    if (await UserModel.countDocuments() > 0) return null;

    const UserName = process.env.ADMIN_USERNAME || 'Shri Gaensh';
    const Password = process.env.ADMIN_PASSWORD || '11111111';

    if (process.env.NODE_ENV === 'production' && (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD)) {
        console.warn('ADMIN_USERNAME and ADMIN_PASSWORD are not set; no default administrator was created.');
        return null;
    }

    const user = await UserModel.create({
        UserName,
        PasswordHash: await bcrypt.hash(Password, 12),
        role: 'admin'
    });
    console.log('Created the default administrator account.');
    return user;
};

const startServer = async () => {
    const startDatabase = async () => {
        try {
            await connectToDatabase();
            return true;
        } catch (error) {
            console.error(`Backend startup database error: ${error.message}`);
            if (process.send) {
                process.send({
                    type: 'startup-error',
                    code: error.code,
                    message: error.message
                });
            }
            return false;
        }
    };

    if (process.env.DESKTOP_APP === 'true') {
        if (!await startDatabase()) {
            process.exitCode = 1;
            return;
        }
    }

    const onListening = () => {
        const port = server.address().port;
        console.log(`Server started at PORT ${port}`);
        if (process.send) process.send({ type: 'ready', port });
    };

    const server = process.env.DESKTOP_APP === 'true'
        ? app.listen(PORT, '127.0.0.1', onListening)
        : app.listen(PORT, onListening);

    server.on('error', (error) => {
        console.error(`Backend listen failed: ${error.message}`);
        if (process.send) {
            process.send({ type: 'startup-error', code: error.code, message: error.message });
        }
    });

    if (process.env.DESKTOP_APP !== 'true') {
        await startDatabase();
    }
};

if (require.main === module) {
    startServer();
}

module.exports = { app, createApp, ensureDefaultAdmin };
