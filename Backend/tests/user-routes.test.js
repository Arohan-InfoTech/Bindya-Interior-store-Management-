const assert = require('node:assert/strict')
const { once } = require('node:events')
const test = require('node:test')
const bcrypt = require('bcryptjs')
const { createApp, ensureDefaultAdmin } = require('../Server')

process.env.JWT_SECRET = 'test-secret-that-is-never-used-outside-tests'

test('allows the configured frontend origin for login preflight requests', async () => {
  const previousOrigins = process.env.FRONTEND_ORIGINS
  process.env.FRONTEND_ORIGINS = 'https://bindya-interior-store-management-1.onrender.com'

  const app = createApp(undefined, undefined, undefined, undefined, {
    requireAuth: false
  })
  const server = app.listen(0)
  await once(server, 'listening')

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/users/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://bindya-interior-store-management-1.onrender.com',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type'
      }
    })

    test('allows configured dashboard origins for API requests', async () => {
      const previousOrigins = process.env.FRONTEND_ORIGINS
      process.env.FRONTEND_ORIGINS = 'https://bindya-interior-store-management-1.onrender.com'

      const app = createApp(undefined, undefined, undefined, undefined, {
        requireAuth: false
      })
      const server = app.listen(0)
      await once(server, 'listening')

      try {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`, {
          headers: {
            Origin: 'https://bindya-interior-store-management-1.onrender.com'
          }
        })

        assert.ok([200, 503].includes(response.status))
        assert.equal(
          response.headers.get('access-control-allow-origin'),
          'https://bindya-interior-store-management-1.onrender.com'
        )
      } finally {
        await new Promise((resolve, reject) => {
          server.close(error => error ? reject(error) : resolve())
        })
        if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS
        else process.env.FRONTEND_ORIGINS = previousOrigins
      }
    })

    assert.equal(response.status, 204)
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      'https://bindya-interior-store-management-1.onrender.com'
    )
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
    })
    if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS
    else process.env.FRONTEND_ORIGINS = previousOrigins
  }
})

test('reflects HTTPS browser origins for API requests', async () => {
  const previousOrigins = process.env.FRONTEND_ORIGINS
  const previousClientUrl = process.env.CLIENT_URL
  delete process.env.FRONTEND_ORIGINS
  process.env.CLIENT_URL = 'https://another-store-app.onrender.com'

  const app = createApp(undefined, undefined, undefined, undefined, {
    requireAuth: false
  })
  const server = app.listen(0)
  await once(server, 'listening')

  try {
    const origin = 'https://another-store-app.onrender.com'
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`, {
      headers: { Origin: origin }
    })

    assert.ok([200, 503].includes(response.status))
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve())
    })
    if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS
    else process.env.FRONTEND_ORIGINS = previousOrigins
    if (previousClientUrl === undefined) delete process.env.CLIENT_URL
    else process.env.CLIENT_URL = previousClientUrl
  }
})

const createMockUserModel = () => {
  const users = []

  return class MockUser {
    static async findOne({ UserName }) {
      return users.find((user) => user.UserName === UserName) || null
    }

    static async findById(id) {
      return users.find((user) => user._id === id) || null
    }

    static async countDocuments() {
      return users.length
    }

    static async create(data) {
      const user = { _id: `user-${users.length + 1}`, ...data }
      users.push(user)
      return user
    }

    static get users() {
      return users
    }
  }
}

const postJson = (url, body, cookie) => fetch(url, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...(cookie ? { Cookie: cookie } : {}),
  },
  body: JSON.stringify(body),
})

test('A default admin is created only when the database has no users', async () => {
  const UserModel = createMockUserModel()
  await ensureDefaultAdmin(UserModel)

  assert.equal(UserModel.users.length, 1)
  assert.equal(UserModel.users[0].UserName, 'Shri Gaensh')
  assert.equal(UserModel.users[0].role, 'admin')
  assert.equal(await bcrypt.compare('11111111', UserModel.users[0].PasswordHash), true)

  await ensureDefaultAdmin(UserModel)
  assert.equal(UserModel.users.length, 1)
})

test('Anyone can register an account and sign in as a regular user', async () => {
  const UserModel = createMockUserModel()
  const app = createApp(undefined, undefined, undefined, UserModel)
  const server = app.listen(0)
  await once(server, 'listening')
  const registerUrl = `http://127.0.0.1:${server.address().port}/api/users/register`
  const loginUrl = registerUrl.replace('/register', '/login')

  try {
    const firstAccount = await postJson(registerUrl, {
      UserName: 'first-user',
      Password: 'FirstUserPassword123!',
    })
    assert.equal(firstAccount.status, 201)
    assert.equal(UserModel.users[0].role, 'user')

    const userLogin = await postJson(loginUrl, {
      UserName: 'first-user',
      Password: 'FirstUserPassword123!',
    })
    assert.equal(userLogin.status, 200)
    const userCookie = userLogin.headers.get('set-cookie').split(';')[0]
    const currentUser = await fetch(registerUrl.replace('/register', '/me'), {
      headers: { Cookie: userCookie },
    })
    assert.equal(currentUser.status, 200)
    assert.equal((await currentUser.json()).role, 'user')

    const laterAccount = await postJson(registerUrl, {
      UserName: 'second-account',
      Password: 'SecondPassword123!',
    })
    assert.equal(laterAccount.status, 201)
    assert.equal(UserModel.users[1].role, 'user')
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})

test('Public registration cannot grant admin privileges and APIs are publicly accessible', async () => {
  const UserModel = createMockUserModel()
  await UserModel.create({
    UserName: 'store-admin',
    PasswordHash: await bcrypt.hash('AdminPassword123!', 12),
    role: 'admin',
  })
  await UserModel.create({
    UserName: 'store-user',
    PasswordHash: await bcrypt.hash('UserPassword123!', 12),
    role: 'user',
  })

  const app = createApp(undefined, undefined, undefined, UserModel)
  const server = app.listen(0)
  await once(server, 'listening')
  const registerUrl = `http://127.0.0.1:${server.address().port}/api/users/register`
  const loginUrl = registerUrl.replace('/register', '/login')

  try {
    const unauthenticatedCreate = await postJson(registerUrl, {
      UserName: 'new-user',
      Password: 'NewPassword123!',
    })
    assert.equal(unauthenticatedCreate.status, 201)
    assert.equal(UserModel.users.find((user) => user.UserName === 'new-user').role, 'user')

    const invalidLogin = await postJson(loginUrl, {
      UserName: 'store-admin',
      Password: 'incorrect-password',
    })
    assert.equal(invalidLogin.status, 401)

    const userLogin = await postJson(loginUrl, {
      UserName: 'store-user',
      Password: 'UserPassword123!',
    })
    assert.equal(userLogin.status, 200)
    const userCookie = userLogin.headers.get('set-cookie').split(';')[0]

    const userCreateAttempt = await postJson(registerUrl, {
      UserName: 'unauthorized-user',
      Password: 'NewPassword123!',
    }, userCookie)
    assert.equal(userCreateAttempt.status, 201)

    const adminLogin = await postJson(loginUrl, {
      UserName: 'store-admin',
      Password: 'AdminPassword123!',
    })
    assert.equal(adminLogin.status, 200)
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0]

    const meResponse = await fetch(registerUrl.replace('/register', '/me'), {
      headers: { Cookie: adminCookie },
    })
    assert.equal(meResponse.status, 200)
    assert.equal((await meResponse.json()).role, 'admin')

    const invalidAccount = await postJson(registerUrl, {
      UserName: 'new-user',
      Password: 'short',
    }, adminCookie)
    assert.equal(invalidAccount.status, 400)

    const createResponse = await postJson(registerUrl, {
      UserName: ' admin-created-user ',
      Password: 'NewPassword123!',
      role: 'admin',
    }, adminCookie)
    assert.equal(createResponse.status, 201)
    assert.deepEqual(await createResponse.json(), {
      id: 'user-5',
      UserName: 'admin-created-user',
    })

    const createdUser = UserModel.users.find((user) => user.UserName === 'admin-created-user')
    assert.equal(createdUser.role, 'user')
    assert.notEqual(createdUser.PasswordHash, 'NewPassword123!')
    assert.equal(await bcrypt.compare('NewPassword123!', createdUser.PasswordHash), true)

    const duplicateCreate = await postJson(registerUrl, {
      UserName: 'admin-created-user',
      Password: 'AnotherPassword123!',
    }, adminCookie)
    assert.equal(duplicateCreate.status, 409)

    const publicApi = await fetch(registerUrl.replace('/api/users/register', '/api/health'))
    assert.ok([200, 503].includes(publicApi.status))

    const logoutResponse = await fetch(registerUrl.replace('/register', '/logout'), {
      method: 'POST',
      headers: { Cookie: adminCookie },
    })
    assert.equal(logoutResponse.status, 200)
    assert.match(logoutResponse.headers.get('set-cookie'), /Expires=Thu, 01 Jan 1970/i)

    const roleEscalationAttempt = await postJson(registerUrl, {
      UserName: 'role-escalation',
      Password: 'AnotherPassword123!',
      role: 'admin',
    })
    assert.equal(roleEscalationAttempt.status, 201)
    assert.equal(UserModel.users.find((user) => user.UserName === 'role-escalation').role, 'user')
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
})
