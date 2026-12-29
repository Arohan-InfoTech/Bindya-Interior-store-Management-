const fs = require('node:fs');
const path = require('node:path');

const findMongoServerDirectory = () => {
    const configuredDirectory = process.env.MONGODB_SERVER_DIR;
    if (configuredDirectory) {
        const binDirectory = path.basename(configuredDirectory).toLowerCase() === 'bin'
            ? configuredDirectory
            : path.join(configuredDirectory, 'bin');
        if (fs.existsSync(path.join(binDirectory, 'mongod.exe'))) return binDirectory;
        throw new Error(`mongod.exe was not found in MONGODB_SERVER_DIR: ${configuredDirectory}`);
    }

    const serverRoot = path.join(
        process.env.ProgramFiles || 'C:\\Program Files',
        'MongoDB',
        'Server'
    );
    if (!fs.existsSync(serverRoot)) return null;

    const versions = fs.readdirSync(serverRoot)
        .map((version) => path.join(serverRoot, version, 'bin'))
        .filter((directory) => fs.existsSync(path.join(directory, 'mongod.exe')));
    versions.sort((left, right) => right.localeCompare(left, undefined, { numeric: true }));
    return versions[0] || null;
};

const serverDirectory = findMongoServerDirectory();
if (!serverDirectory) {
    throw new Error(
        'MongoDB Community Server is required to build the desktop installer. Install it or set MONGODB_SERVER_DIR.'
    );
}

const distributionDirectory = path.dirname(serverDirectory);
const outputDirectory = path.join(__dirname, '..', '.build', 'mongodb');
fs.mkdirSync(outputDirectory, { recursive: true });
fs.copyFileSync(
    path.join(serverDirectory, 'mongod.exe'),
    path.join(outputDirectory, 'mongod.exe')
);

for (const fileName of ['LICENSE-Community.txt', 'MPL-2', 'THIRD-PARTY-NOTICES']) {
    const sourcePath = path.join(distributionDirectory, fileName);
    if (!fs.existsSync(sourcePath)) {
        throw new Error(`MongoDB distribution file is missing: ${sourcePath}`);
    }
    fs.copyFileSync(sourcePath, path.join(outputDirectory, fileName));
}

console.log(`Prepared MongoDB server from ${serverDirectory}`);
