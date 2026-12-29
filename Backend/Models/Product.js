const mongoose = require('mongoose');

const PurchaseReceiptSchema = new mongoose.Schema({
    ReceiptId: {
        type: String,
        required: true
    },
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
    SellerName: {
        type: String,
        required: true,
        trim: true
    },
    PurchaseDate: {
        type: String,
        required: true
    },
    QuantityReceived: {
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
    UnitCost: {
        type: Number,
        required: true,
        min: 0
    },
    LineTotal: {
        type: Number,
        required: true,
        min: 0
    },
    PreparedBy: {
        type: String,
        required: true
    },
    PreparedByUserId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    PreparedAt: {
        type: Date,
        required: true
    }
}, { _id: false });

const ProductSchema = new mongoose.Schema({

    Name : {
        type : String,
        required : true
    },

    Id : {
        type : String,
        required : true,
        unique : true
    },

    Quantity : {
        type : Number,
        required : true,
        min : 0
    },

    PurchaseAmount : {
        type : Number,
        required : true
    },

    PurchaseLaborcharge : {
        type : Number,
        required : true
    },

    PurchaseTransportationcharge : {
        type : Number,
        required : true
    },

    ProductPrice : {
        type : Number,
        required : true
    },

    LastPurchaseAt : {
        type : Date
    },

    LastPurchaseQuantity : {
        type : Number,
        min : 0
    },
    PurchaseReceipts: {
        type: [PurchaseReceiptSchema],
        default: []
    }

},{timestamps : true});

ProductSchema.pre('validate', function () {
    const productPrice =
        this.PurchaseAmount + this.PurchaseLaborcharge + this.PurchaseTransportationcharge;

    if (Number.isFinite(productPrice)) {
        this.ProductPrice = Number(productPrice.toFixed(2));
    }
});

module.exports = mongoose.model('Product',ProductSchema);