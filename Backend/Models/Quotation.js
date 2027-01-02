const mongoose = require('mongoose');

const QuotationSchema = new mongoose.Schema({
    Id: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    ClientName: {
        type: String,
        required: true,
        trim: true
    },
    ClientMobile: {
        type: String,
        required: true,
        trim: true
    },
    QuotationDate: {
        type: String,
        required: true
    },
    Products: [{
        SrNo: { type: Number, required: true },
        ProductName: { type: String, required: true },
        ProductId: { type: String, required: true },
        Quantity: { type: Number, required: true, min: 0.01 },
        ProductPrice: { type: Number, required: true, min: 0 },
        LineTotal: { type: Number, required: true, min: 0 }
    }],
    Sitelaborcharge: { type: Number, required: true, min: 0, default: 0 },
    SiteTransportationcharge: { type: Number, required: true, min: 0, default: 0 },
    BindyaInteriorcharge: { type: Number, required: true, min: 0, default: 0 },
    DiscountType: {
        type: String,
        enum: ['amount', 'percentage'],
        default: 'percentage'
    },
    DiscountValue: { type: Number, required: true, min: 0, default: 0 },
    DiscountAmount: { type: Number, required: true, min: 0, default: 0 },
    DiscountRecoveryAmount: { type: Number, required: true, min: 0, default: 0 },
    TotalPayableAmount: { type: Number, required: true, min: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Quotation', QuotationSchema);