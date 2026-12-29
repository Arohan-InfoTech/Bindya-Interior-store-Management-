const mongoose = require('mongoose');

const QuotationSchema = new mongoose.Schema({

    ProductName : {
        type : String,
        required : true
    },

    ClientName : {
        type : String,
        required : true
    },

    ApproxPrice : {
        type : Number,
        required : true
    }
},{timestamps: true});

module.exports = mongoose.model("Quotation",QuotationSchema);