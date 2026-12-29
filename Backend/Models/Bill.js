const mongoose = require('mongoose');

const BillSchema = new mongoose.Schema({

    Id : {
        type : String,
        required : true,
        unique : true
    },

    ClientName : {
        type : String,
        required : true,
        trim : true
    },

    ClientMobile : {
        type : String,
        required : true,
        trim : true
    },

    BillingDate : {
        type : String,
        required : true
    },

    Products : [{
        SrNo : {
            type : Number,
            required : true
        },
        ProductName : {
            type : String,
            required : true
        },
        ProductId : {
            type : String,
            required : true
        },
        Quantity : {
            type : Number,
            required : true,
            min : 0.01
        },
        ProductPrice : {
            type : Number,
            required : true,
            min : 0
        },
        LineTotal : {
            type : Number,
            required : true,
            min : 0
        }
    }],

    StockDeducted : {
        type : Boolean,
        default : false
    },

    BindyaInteriorcharge : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    Sitelaborcharge : {
        type: Number,
        required : true,
        min : 0,
        default : 0
    },

    SiteTransportationcharge : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    DiscountType : {
        type : String,
        enum : ['amount', 'percentage'],
        default : 'amount'
    },

    DiscountValue : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    DiscountAmount : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    DiscountRecoveryAmount : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    TotalPayableAmount : {
        type : Number,
        required : true,
        min : 0
    },

    ReceviedAmount : {
        type : Number,
        required : true,
        min : 0,
        default : 0
    },

    NetIncome : {
        type : Number,
        required : true,
        default : 0
    }

},{ timestamps : true });

module.exports = mongoose.model('Bill', BillSchema);