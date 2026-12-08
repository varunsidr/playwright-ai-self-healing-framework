'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { command } = require('../ecommerce-repair/runtime');

const sourceDirectories = [
  'fixtures',
  'flows',
  'pages',
  'scripts',
  'specs/ecommerce/requirements',
  'tests/ecommerce',
  'utils',
];
const requiredFiles = [
  '.nvmrc',
  'config/ecommerce-project.json',
  'config/ecommerce-staging.schema.json',
  'config/project.schema.json',
  'package-lock.json',
  'package.json',
  'playwright.config.ts',
  'tsconfig.json',
];
const catalogFile = 'specs/ecommerce/requirements/case-catalog.json';
const linksFile = 'specs/ecommerce/requirements/check-links.json';
const digestPattern = /^[a-f0-9]{64}$/;
const casePattern = /^TC-[A-Z0-9]+-\d+-\d+$/;
const digest = (content) => createHash('sha256').update(content).digest('hex');

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(value[key]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(value);
}

function sourceFile(file) {
  return (
    requiredFiles.includes(file) ||
    (typeof file === 'string' &&
      sourceDirectories.some((directory) => file.startsWith(directory + '/')) &&
      file.split('/').every((part) => /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(part)) &&
      /\.(?:ts|js|json|md|csv)$/.test(file))
  );
}

function safeRead(root, relative) {
  const file = path.join(root, relative);
  if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file)
    throw new Error(`Revision path is not a regular local file: ${relative}`);
  return fs.readFileSync(file);
}

function readContent(directory, id) {
  if (typeof id !== 'string' || !digestPattern.test(id)) throw new Error('Invalid revision digest');
  const bytes = safeRead(fs.realpathSync(directory), id);
  if (digest(bytes) !== id) throw new Error(`Revision content failed digest verification: ${id}`);
  return bytes;
}

function saveContent(directory, bytes) {
  const id = digest(bytes);
  fs.mkdirSync(directory, { recursive: true });
  if (fs.existsSync(path.join(directory, id))) {
    readContent(directory, id);
    return id;
  }
  const temporary = path.join(directory, '.' + randomUUID());
  fs.writeFileSync(temporary, bytes, { flag: 'wx' });
  try {
    try {
      fs.linkSync(temporary, path.join(directory, id));
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      readContent(directory, id);
    }
  } finally {
    fs.unlinkSync(temporary);
  }
  return id;
}

function loadRevision(store, id) {
  const manifest = JSON.parse(readContent(path.join(store, 'cases'), id));
  const { caseId, files, runFiles, parent, restoredFrom } = manifest;
  if (
    manifest.schemaVersion !== 1 ||
    typeof caseId !== 'string' ||
    !casePattern.test(caseId) ||
    !files ||
    Array.isArray(files) ||
    typeof files !== 'object' ||
    !Array.isArray(runFiles) ||
    !runFiles.length ||
    new Set(runFiles).size !== runFiles.length ||
    runFiles.some(
      (file) =>
        !/^tests\/ecommerce\/[a-z0-9-]+\.spec\.ts$/.test(file) || !Object.hasOwn(files, file),
    ) ||
    [parent, restoredFrom].some(
      (value) => value !== null && (typeof value !== 'string' || !digestPattern.test(value)),
    ) ||
    [...requiredFiles, catalogFile, linksFile].some((file) => !Object.hasOwn(files, file)) ||
    Object.entries(files).some(
      ([file, sha]) => !sourceFile(file) || typeof sha !== 'string' || !digestPattern.test(sha),
    )
  )
    throw new Error('Invalid case revision manifest');
  return manifest;
}

function captureRevision(source, store, caseId, selectFiles) {
  if (!casePattern.test(caseId)) throw new Error('Invalid case ID');
  const root = fs.realpathSync(source);
  const files = [
    ...new Set(
      command('git', ['ls-files', '-z', '--', ...requiredFiles, ...sourceDirectories], root, {
        raw: true,
      })
        .split('\0')
        .filter(Boolean),
    ),
  ].sort();
  const contents = new Map(files.filter(sourceFile).map((file) => [file, safeRead(root, file)]));
  if ([...requiredFiles, catalogFile, linksFile].some((file) => !contents.has(file)))
    throw new Error('Workspace revisions require the tracked configuration and case inventory');
  const runFiles = selectFiles(
    caseId,
    JSON.parse(contents.get(catalogFile)),
    JSON.parse(contents.get(linksFile)),
  );
  if (runFiles.some((file) => !contents.has(file)))
    throw new Error('Workspace revisions require tracked test inputs');
  for (const [file, bytes] of contents) {
    if (!bytes.equals(safeRead(root, file)))
      throw new Error(`Workspace input changed during capture: ${file}`);
  }
  const manifest = {
    schemaVersion: 1,
    caseId,
    runFiles,
    parent: null,
    restoredFrom: null,
    files: Object.fromEntries(
      [...contents].map(([file, bytes]) => [file, saveContent(path.join(store, 'blobs'), bytes)]),
    ),
  };
  return { id: saveContent(path.join(store, 'cases'), canonical(manifest)), manifest };
}

function restoreRevision(store, currentId, archivedId) {
  const current = loadRevision(store, currentId);
  const archived = loadRevision(store, archivedId);
  if (current.caseId !== archived.caseId) throw new Error('Revisions must belong to the same case');
  for (const sha of new Set(Object.values(archived.files)))
    readContent(path.join(store, 'blobs'), sha);
  return saveContent(
    path.join(store, 'cases'),
    canonical({ ...archived, parent: currentId, restoredFrom: archivedId }),
  );
}

function hydrateRevision(store, id, destination) {
  const manifest = loadRevision(store, id);
  const contents = Object.entries(manifest.files).map(([file, sha]) => [
    file,
    readContent(path.join(store, 'blobs'), sha),
  ]);
  fs.mkdirSync(destination);
  for (const [file, bytes] of contents) {
    const target = path.join(destination, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes, { flag: 'wx' });
  }
  return manifest;
}

function verifyHydratedRevision(source, manifest) {
  const root = fs.realpathSync(source);
  for (const [file, sha] of Object.entries(manifest.files)) {
    if (digest(safeRead(root, file)) !== sha)
      throw new Error(`Run source changed after capture: ${file}`);
  }
}

function retainRun(store, folder, job) {
  const artifacts = {};
  for (const file of ['browser.log', 'results.json', 'junit.xml']) {
    if (fs.existsSync(path.join(folder, file)))
      artifacts[file] = digest(safeRead(fs.realpathSync(folder), file));
  }
  return saveContent(
    path.join(store, 'runs'),
    canonical({
      schemaVersion: 1,
      id: job.id,
      caseId: job.caseId,
      caseRevision: job.provenance.caseRevision,
      origin: job.origin,
      websiteRevision: job.websiteRevision,
      environment: 'public-read-only',
      dependencyMode: 'workspace-installed',
      nodeVersion: process.version,
      playwrightVersion: job.provenance.playwrightVersion,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      outcome: job.status,
      exitCode: job.exitCode ?? null,
      artifacts,
    }),
  );
}

if (require.main === module) {
  try {
    const [action, store, first, second, ...extra] = process.argv.slice(2);
    if (!store || !first || !second || extra.length || !['hydrate', 'restore'].includes(action))
      throw new Error(
        'Use case:revision -- hydrate <store> <revision> <new-directory> or restore <store> <current-revision> <archived-revision>',
      );
    if (action === 'hydrate') {
      const manifest = hydrateRevision(path.resolve(store), first, path.resolve(second));
      console.log(
        JSON.stringify({ caseId: manifest.caseId, revision: first, runFiles: manifest.runFiles }),
      );
    } else console.log(restoreRevision(path.resolve(store), first, second));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  captureRevision,
  hydrateRevision,
  loadRevision,
  retainRun,
  restoreRevision,
  verifyHydratedRevision,
};
