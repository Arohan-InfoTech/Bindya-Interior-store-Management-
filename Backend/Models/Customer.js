const mongoose = require('mongoose');

const ClientName = new mongoose.Schema({

    Name : {
        type : String,
        required : true
    },

    Mobileno : {
        type : Number,
        required : true
    },

    Id : {
        type : String,
        required : true,
        unique : true
    }
})