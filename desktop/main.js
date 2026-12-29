const { app, BrowserWindow, dialog } = require('electron');
const { fork, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

let backendProcess;
let mongoProcess;
let isQuitting = false;
let mongoStartupError;
const hasSingleInstanceLock = app.requestSingleInstanceLock();

const getRuntimePaths = () => {
    if (app.isPackaged) {
        return {
            backendScript: path.join(process.resourcesPath, 'backend', 'Server.js'),
            backendDirectory: path.join(process.resourcesPath, 'backend'),
            frontendDist: path.join(process.resourcesPath, 'frontend'),
            mongoBinary: path.join(process.resourcesPath, 'mongodb', 'mongod.exe')
        };
    }

    return {
        backendScript: path.join(__dirname, '..', 'Backend', 'Server.js'),
        backendDirectory: path.join(__dirname, '..', 'Backend'),
        frontendDist: path.join(__dirname, '..', 'Frontend', 'dist'),
        mongoBinary: findDevelopmentMongoBinary()
    };
};

const findDevelopmentMongoBinary = () => {
    const configuredDirectory = process.env.MONGODB_SERVER_DIR;
    if (configuredDirectory) {
        const configuredBinary = path.basename(configuredDirectory).toLowerCase() === 'mongod.exe'
            ? configuredDirectory
            : path.join(configuredDirectory, 'mongod.exe');
        if (fs.existsSync(configuredBinary)) return configuredBinary;
    }

    const serverRoot = path.join(
        process.env.ProgramFiles || 'C:\\Program Files',
        'MongoDB',
        'Server'
    );
    if (!fs.existsSync(serverRoot)) return null;

    const versions = fs.readdirSync(serverRoot)
        .map((version) => path.join(serverRoot, version, 'bin', 'mongod.exe'))
        .filter((binary) => fs.existsSync(binary));
    versions.sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
    return versions[0] || null;
};

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const getMongoLogTail = (logPath) => {
    try {
        if (!fs.existsSync(logPath)) return 'The MongoDB log file was not created.';
        const lines = fs.readFileSync(logPath, 'utf8').trim().split(/\r?\n/);
        if (!lines[0]) return 'The MongoDB log file is empty.';
        return lines.slice(-20).join('\n').slice(-8000);
    } catch (error) {
        return `Could not read the MongoDB log: ${error.message}`;
    }
};

const createMongoExitError = (exitCode, logPath) => new Error(
    `The bundled MongoDB server exited (${exitCode ?? 'unknown'}).\n\n` +
    `MongoDB log (last 20 lines):\n${getMongoLogTail(logPath)}\n\n` +
    `Full log: ${logPath}`
);

const waitForManagedMongo = async (mongoUri, backendDirectory, logPath) => {
    const { MongoClient } = require(path.join(backendDirectory, 'node_modules', 'mongoose')).mongo;
    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
        if (mongoStartupError) throw mongoStartupError;
        if (mongoProcess.exitCode !== null || mongoProcess.signalCode !== null) {
            throw createMongoExitError(mongoProcess.exitCode ?? mongoProcess.signalCode, logPath);
        }

        const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 1000 });
        try {
            await client.connect();
            await client.db('admin').command({ ping: 1 });
            return;
        } catch {
            await delay(500);
        } finally {
            await client.close();
        }
    }

    throw new Error(
        `The bundled MongoDB server did not become ready in time.\n\n` +
        `MongoDB log (last 20 lines):\n${getMongoLogTail(logPath)}\n\n` +
        `Full log: ${logPath}`
    );
};

const startManagedMongo = async () => {
    const { mongoBinary, backendDirectory } = getRuntimePaths();
    if (!mongoBinary || !fs.existsSync(mongoBinary)) {
        throw new Error(
            'The MongoDB server binary is missing. Build the installer with MongoDB Community Server installed.'
        );
    }

    const userDataDirectory = app.getPath('userData');
    const dataDirectory = path.join(userDataDirectory, 'mongodb-data');
    const logDirectory = path.join(userDataDirectory, 'logs');
    const logPath = path.join(logDirectory, 'mongod.log');
    const mongoUri = 'mongodb://127.0.0.1:27018/BIStoremanagement';
    fs.mkdirSync(dataDirectory, { recursive: true });
    fs.mkdirSync(logDirectory, { recursive: true });

    mongoProcess = spawn(mongoBinary, [
        '--dbpath', dataDirectory,
        '--bind_ip', '127.0.0.1',
        '--port', '27018',
        '--logpath', logPath,
        '--logappend'
    ], { windowsHide: true, stdio: 'ignore' });

    let mongoReady = false;
    mongoProcess.once('error', (error) => {
        mongoStartupError = error;
    });
    mongoProcess.once('exit', (code) => {
        if (mongoReady && !isQuitting) {
            dialog.showErrorBox(
                'MongoDB stopped',
                createMongoExitError(code, logPath).message
            );
            app.quit();
        }
    });

    await waitForManagedMongo(mongoUri, backendDirectory, logPath);
    mongoReady = true;
    return mongoUri;
};

const startBackend = (mongoUri, allowEmptyDatabase = false) => new Promise((resolve, reject) => {
    const { backendScript, frontendDist } = getRuntimePaths();
    let startupFinished = false;
    let startupFailed = false;
    const legacyMongoUri = process.env.LEGACY_MONGODB_URI ||
        process.env.MONGODB_URI ||
        'mongodb://127.0.0.1:27017/BIStoremanagement';

    backendProcess = fork(backendScript, [], {
        cwd: path.dirname(backendScript),
        env: {
            ...process.env,
            DESKTOP_APP: 'true',
            ALLOW_EMPTY_DATABASE: String(allowEmptyDatabase),
            ELECTRON_RUN_AS_NODE: '1',
            FRONTEND_DIST_DIR: frontendDist,
            LEGACY_MONGODB_URI: legacyMongoUri,
            MONGODB_URI: mongoUri,
            JWT_SECRET: crypto.randomBytes(64).toString('hex'),
            NODE_ENV: 'development',
            PORT: '0'
        },
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        windowsHide: true
    });

    const finishStartup = (error, port) => {
        if (startupFinished) return;
        startupFinished = true;
        clearTimeout(startupTimeout);
        if (error) {
            backendProcess.kill();
            reject(error);
            return;
        }
        resolve(port);
    };

    const startupTimeout = setTimeout(() => {
        finishStartup(new Error('The local API did not become ready in time.'));
    }, 60000);

    backendProcess.stdout.on('data', (data) => process.stdout.write(data));
    backendProcess.stderr.on('data', (data) => process.stderr.write(data));
    backendProcess.on('message', (message) => {
        if (message?.type === 'ready' && Number.isInteger(message.port)) {
            finishStartup(null, message.port);
        } else if (message?.type === 'startup-error') {
            startupFailed = true;
            const error = new Error(message.message || 'The local API could not connect to MongoDB.');
            error.code = message.code;
            finishStartup(error);
        }
    });
    backendProcess.once('error', (error) => finishStartup(error));
    backendProcess.once('exit', (code) => {
        if (!startupFinished) {
            finishStartup(new Error(`The local API exited during startup (${code ?? 'unknown'}).`));
            return;
        }

        if (!isQuitting && !startupFailed) {
            isQuitting = true;
            dialog.showErrorBox(
                'Store Management stopped',
                'The local API stopped unexpectedly. Restart the app to continue.'
            );
            app.quit();
        }
    });
});

const createWindow = (port) => {
    const window = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1024,
        minHeight: 700,
        title: 'Store Management',
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true
        }
    });

    window.loadURL(`http://127.0.0.1:${port}`);
};

if (!hasSingleInstanceLock) {
    app.quit();
} else {
    app.whenReady().then(async () => {
        try {
            const mongoUri = await startManagedMongo();
            let port;
            try {
                port = await startBackend(mongoUri);
            } catch (error) {
                if (error.code !== 'LEGACY_MONGODB_UNAVAILABLE') throw error;

                const choice = await dialog.showMessageBox({
                    type: 'warning',
                    title: 'Previous database unavailable',
                    message: 'The previous MongoDB database could not be reached, so its data has not been copied.',
                    detail: 'Start the previous MongoDB service and retry to migrate all application collections and accounts. You can also start with an empty database; the previous database will remain unchanged.',
                    buttons: ['Try again', 'Start with an empty database', 'Exit'],
                    defaultId: 0,
                    cancelId: 2,
                    noLink: true
                });

                if (choice.response === 0) {
                    port = await startBackend(mongoUri);
                } else if (choice.response === 1) {
                    port = await startBackend(mongoUri, true);
                } else {
                    isQuitting = true;
                    app.quit();
                    return;
                }
            }
            createWindow(port);
        } catch (error) {
            isQuitting = true;
            dialog.showErrorBox(
                'Store Management could not start',
                error.message
            );
            app.quit();
        }
    });
}

app.on('before-quit', () => {
    isQuitting = true;
    if (backendProcess && !backendProcess.killed) backendProcess.kill();
    if (mongoProcess && !mongoProcess.killed) mongoProcess.kill();
});
