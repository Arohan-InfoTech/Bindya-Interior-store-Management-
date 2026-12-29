const mongoose = require('mongoose');

const PurchaseOrderLineSchema = new mongoose.Schema({
    ProductName: {
        type: String,
        required: true,
        trim: true
    },
    ProductId: {
        type: String,
        required: true,
        trim: true
    },
    Quantity: {
        type: Number,
        required: true,
        min: 0.000001
    },
    PurchaseAmount: {
        type: Number,
        required: true,
        min: 0
    },
    PurchaseLaborcharge: {
        type: Number,
        required: true,
        min: 0
    },
    PurchaseTransportationcharge: {
        type: Number,
        required: true,
        min: 0
    },
    ProductPrice: {
        type: Number,
        required: true,
        min: 0
    },
    LineTotal: {
        type: Number,
        required: true,
        min: 0
    }
}, { _id: false });

const PurchaseOrderSchema = new mongoose.Schema({
    Id: {
        type: String,
        required: true,
        unique: true
    },
    SellerName: {
        type: String,
        required: true,
        trim: true
    },
    PurchaseDate: {
        type: String,
        required: true
    },
    Products: {
        type: [PurchaseOrderLineSchema],
        required: true,
        validate: {
            validator: (products) => products.length > 0,
            message: 'A purchase order must contain at least one product.'
        }
    },
    TotalAmount: {
        type: Number,
        required: true,
        min: 0
    }
}, { timestamps: true });

module.exports = mongoose.model('PurchaseOrder', PurchaseOrderSchema);
