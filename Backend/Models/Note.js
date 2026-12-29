const mongoose = require('mongoose');

const NoteSchema = new mongoose.Schema({
    Title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120
    },
    Content: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    }
}, { timestamps: true });

NoteSchema.index({ createdAt: 1 }, { expireAfterSeconds: 24 * 60 * 60 });

module.exports = mongoose.model('Note', NoteSchema);
