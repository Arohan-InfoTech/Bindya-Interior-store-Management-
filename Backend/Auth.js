const jwt = require('jsonwebtoken')

const SESSION_COOKIE = 'store_session'
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000

const getJwtSecret = () => {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET must be configured before authentication can be used.')
    }
    return process.env.JWT_SECRET
}

const getCookieOptions = () => ({
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/'
})

const setSessionCookie = (res, user) => {
    const token = jwt.sign(
        { sub: String(user._id), UserName: user.UserName },
        getJwtSecret(),
        { expiresIn: '8h' }
    )
    res.cookie(SESSION_COOKIE, token, {
        ...getCookieOptions(),
        maxAge: SESSION_MAX_AGE_MS
    })
}

const clearSessionCookie = (res) => {
    res.clearCookie(SESSION_COOKIE, getCookieOptions())
}

const requireAuthentication = (req, res, next) => {
    const token = req.cookies?.[SESSION_COOKIE]
    if (!token) {
        return res.status(401).json({ message: 'Please sign in to continue.' })
    }

    let secret
    try {
        secret = getJwtSecret()
    } catch (error) {
        return next(error)
    }

    try {
        const claims = jwt.verify(token, secret, { algorithms: ['HS256'] })
        if (
            !claims ||
            typeof claims !== 'object' ||
            typeof claims.sub !== 'string' ||
            typeof claims.UserName !== 'string'
        ) {
            clearSessionCookie(res)
            return res.status(401).json({ message: 'Your session is invalid. Please sign in again.' })
        }
        req.auth = claims
        return next()
    } catch (error) {
        clearSessionCookie(res)
        return res.status(401).json({ message: 'Your session has expired. Please sign in again.' })
    }
}

const requireAdmin = (UserModel) => async (req, res, next) => {
    const user = await UserModel.findById(req.auth.sub)
    if (!user) {
        clearSessionCookie(res)
        return res.status(401).json({ message: 'Your account could not be found. Please sign in again.' })
    }
    if (user.role !== 'admin') {
        return res.status(403).json({ message: 'Only administrators can create accounts.' })
    }
    req.user = user
    return next()
}

module.exports = {
    clearSessionCookie,
    requireAdmin,
    requireAuthentication,
    setSessionCookie
}
