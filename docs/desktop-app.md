# Windows desktop app

The Electron app starts the local Express API, waits for it to connect to MongoDB,
and then opens the React interface in a desktop window. The installer includes the
MongoDB Community Server executable used by the build and stores the app database
under Electron's per-user application data directory. This database is separate
from the installation folder, so app upgrades do not replace it.

On its first launch, the desktop app copies every application collection from
`mongodb://127.0.0.1:27017/BIStoremanagement` into its managed database, including
documents, indexes, collection options, views, and stored user accounts. The old
database is not modified or deleted. If the previous MongoDB service is unavailable,
the app asks whether to retry or deliberately start with an empty database.
`mongosh` is not required for the app to run.

## Requirements

- Windows 10 or later
- MongoDB Community Server installed on the development machine to build the installer
- Node.js and npm for development or building the installer

## Run from the project

Install dependencies once:

```powershell
npm ci
npm ci --prefix Backend
npm ci --prefix Frontend
```

Build the frontend and open the desktop app:

```powershell
npm run desktop:dev
```

## Build the Windows installer

```powershell
npm run desktop:build
```

The installer is written to `release`. The build stages `mongod.exe` and its
required license notices from the newest MongoDB server under
`C:\Program Files\MongoDB\Server`. To use another installation, set
`MONGODB_SERVER_DIR` to its `bin` directory before building. The resulting app
does not require clients to install MongoDB or `mongosh`.

For development, the desktop app uses the newest MongoDB server in the same
default location. Set `MONGODB_SERVER_DIR` to the server's `bin` directory if
MongoDB is installed elsewhere. Its persistent database files are stored under
`%APPDATA%\store-management-software` (the exact folder follows Electron's
application name and user profile).

## Troubleshooting startup

If MongoDB cannot start, the error dialog includes the last lines from its log.
The full log is stored at `<app user data>\logs\mongod.log` (typically
`%APPDATA%\Store Management\logs\mongod.log` for the installed app). Check that
log before changing or removing anything under `mongodb-data`; it contains the
specific reason the bundled server exited and the database directory may
contain user data.
