const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit')
const User = require('../Models/User');
const {
    clearSessionCookie,
    requireAuthentication,
    setSessionCookie
} = require('../Auth')

const registerUserRoutes = (app, UserModel = User) => {
    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
        message: { message: 'Too many sign-in attempts. Please try again later.' }
    })

    app.post('/api/users/register', async (req, res) => {
        const { UserName, Password } = req.body ?? {}

        if (typeof UserName !== 'string' || typeof Password !== 'string') {
            return res.status(400).json({ message: 'Username and password are required.' })
        }

        const username = UserName.trim()
        if (!username || Password.length < 8) {
            return res.status(400).json({
                message: 'Enter a username and a password of at least 8 characters.'
            })
        }

        if (await UserModel.findOne({ UserName: username })) {
            return res.status(409).json({ message: 'That username is already in use.' })
        }

        const PasswordHash = await bcrypt.hash(Password, 12)
        const user = await UserModel.create({
            UserName: username,
            PasswordHash,
            role: 'user'
        })

        return res.status(201).json({
            id: user._id,
            UserName: user.UserName
        })
    })

    app.post('/api/users/login', loginLimiter, async (req, res) => {
        const { UserName, Password } = req.body ?? {}
        if (typeof UserName !== 'string' || typeof Password !== 'string') {
            return res.status(400).json({ message: 'Username and password are required.' })
        }

        const user = await UserModel.findOne({ UserName: UserName.trim() })
        const passwordMatches = user && await bcrypt.compare(Password, user.PasswordHash)
        if (!passwordMatches) {
            return res.status(401).json({ message: 'Incorrect username or password.' })
        }

        setSessionCookie(res, user)
        return res.json({ id: user._id, UserName: user.UserName })
    })

    app.get('/api/users/me', requireAuthentication, async (req, res) => {
        const user = await UserModel.findById(req.auth.sub)
        if (!user) {
            clearSessionCookie(res)
            return res.status(401).json({ message: 'Your account could not be found. Please sign in again.' })
        }
        return res.json({
            id: user._id,
            UserName: user.UserName,
            role: user.role
        })
    })

    app.post('/api/users/logout', (req, res) => {
        clearSessionCookie(res)
        return res.json({ message: 'Signed out.' })
    })
}

module.exports = registerUserRoutes