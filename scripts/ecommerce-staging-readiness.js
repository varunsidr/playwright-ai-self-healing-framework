'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Ajv = require('ajv');
const project = require('./ecommerce-project');
const { hash } = require('./ecommerce-repair/core');
const { inspectHealthResponse } = require('./ecommerce-repair/deployment');
const validate = new Ajv({ allErrors: true }).compile(
  require('../config/ecommerce-staging.schema.json'),
);
const root = path.resolve(__dirname, '..');
const kinds = [
  'databaseIsolation',
  'migrations',
  'permissions',
  'inboxDelivery',
  'fixtures',
  'cleanup',
];

function safeOrigin(text) {
  try {
    const url = new URL(text);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    )
      return null;
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function readEvidence(reference, directory, config, kind) {
  if (!reference) return { status: 'missing', reason: 'Supply a hash-bound evidence file' };
  try {
    if (
      path.isAbsolute(reference.file) ||
      reference.file.split(/[\\/]/).some((p) => p === '..' || p.startsWith('.'))
    )
      throw new Error();
    const base = fs.realpathSync(directory),
      file = fs.realpathSync(path.resolve(base, reference.file));
    if (
      !file.startsWith(base + path.sep) ||
      !fs.statSync(file).isFile() ||
      fs.statSync(file).size > 1024 * 1024
    )
      throw new Error();
    const bytes = fs.readFileSync(file);
    if (hash(bytes) !== reference.sha256)
      return { status: 'missing', reason: 'Evidence digest mismatch' };
    const evidence = JSON.parse(bytes);
    if (
      evidence.schemaVersion !== 1 ||
      evidence.kind !== kind ||
      evidence.passed !== true ||
      evidence.websiteRevision !== config.deployment.websiteRevision ||
      evidence.databaseProjectRef !== config.database.projectRef ||
      evidence.runNamespace !== config.runNamespace ||
      typeof evidence.checkedAt !== 'string' ||
      !Number.isFinite(Date.parse(evidence.checkedAt)) ||
      Date.parse(evidence.checkedAt) > Date.now() + 300000
    )
      return {
        status: 'missing',
        reason: 'Evidence is not bound to this build, database, namespace and prerequisite',
      };
    // A document's digest proves integrity, not the truth of the supplied observation.
    return {
      status: 'operator-attested',
      reason: 'Supplied evidence retained; observation not independently repeated',
      sha256: reference.sha256,
    };
  } catch {
    return {
      status: 'missing',
      reason: 'Evidence must be bounded JSON inside the configuration directory',
    };
  }
}

async function githubJSON(endpoint, request, env) {
  const response = await request(
    `https://api.github.com/repos/${project.websiteRepository}${endpoint}`,
    {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'zeouf-staging-readiness',
        ...(env.GITHUB_TOKEN ? { Authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
      },
    },
  );
  if (response.status !== 200) throw new Error('Deployment identity lookup unavailable');
  return response.json();
}

async function checkDeployment(config, request, env) {
  const d = config.deployment;
  try {
    const deployment = await githubJSON(`/deployments/${d.deploymentId}`, request, env);
    const statuses = await githubJSON(
      `/deployments/${d.deploymentId}/statuses?per_page=100`,
      request,
      env,
    );
    const status = Array.isArray(statuses) ? statuses[0] : null;
    if (
      deployment.id !== d.deploymentId ||
      deployment.sha !== d.websiteRevision ||
      deployment.environment !== d.environment ||
      deployment.creator?.login !== 'vercel[bot]' ||
      status?.creator?.login !== 'vercel[bot]' ||
      status?.state !== 'success' ||
      safeOrigin(status.environment_url) !== safeOrigin(d.origin)
    )
      return {
        status: 'missing',
        reason: 'Deployment build, environment or origin differs from GitHub',
      };
    return {
      status: 'independently-checked',
      reason: 'Non-production deployment identity matches GitHub',
      deploymentId: d.deploymentId,
      statusId: status.id,
    };
  } catch {
    return { status: 'missing', reason: 'Cannot independently verify the deployment identity' };
  }
}

async function assess(
  config,
  {
    directory = root,
    env = process.env,
    probe = false,
    previewProbe = false,
    request = fetch,
  } = {},
) {
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status: 'blocked',
    hostedAcceptance: 'not-assessed',
    writesAuthorized: false,
    probeRequested: probe || previewProbe,
    checks: [],
    blockers: [],
  };
  const add = (id, status, reason, details = {}) => {
    report.checks.push({ id, status, reason, ...details });
    if (status === 'missing') report.blockers.push(id + ': ' + reason);
  };
  if (!validate(config)) {
    // Do not echo rejected values, extra keys or schema error paths into logs.
    add('configuration', 'missing', 'Configuration does not match staging schema version 1');
    return report;
  }
  report.configurationSha256 = hash(JSON.stringify(config));
  const origin = safeOrigin(config.deployment.origin);
  report.target = { origin, websiteRevision: config.deployment.websiteRevision };
  const originSafe = origin && origin !== project.publicOrigin;
  add(
    'deployment.origin',
    originSafe ? 'configured' : 'missing',
    originSafe
      ? 'Separate credential-free HTTPS origin configured'
      : 'Supply a separate credential-free HTTPS origin',
  );
  const reviewedBuild = config.deployment.websiteRevision === project.websiteRevision;
  add(
    'deployment.build',
    reviewedBuild ? 'configured' : 'missing',
    reviewedBuild
      ? 'Build matches reviewed source baseline'
      : 'Build must match reviewed source baseline; review source changes before updating it',
  );
  add(
    'deployment.id',
    config.deployment.deploymentId ? 'configured' : 'missing',
    config.deployment.deploymentId
      ? 'Deployment ID configured'
      : 'Supply the non-production GitHub deployment ID',
  );
  const distinctDatabase =
    !!config.database.projectRef &&
    !!config.database.productionProjectRef &&
    config.database.projectRef !== config.database.productionProjectRef;
  add(
    'database.isolation',
    distinctDatabase ? 'configured' : 'missing',
    distinctDatabase
      ? 'Distinct project references declared; live deployment database binding is unverified'
      : 'Supply distinct staging and production Supabase project references',
  );
  const databaseOrigin = safeOrigin(config.database.origin);
  add(
    'database.origin',
    databaseOrigin && databaseOrigin === `https://${config.database.projectRef}.supabase.co`
      ? 'configured'
      : 'missing',
    'Supabase origin must match the declared staging project reference',
  );
  const emails = [];
  for (const [role, refs] of Object.entries(config.identities)) {
    const email = refs.emailEnv && env[refs.emailEnv],
      password = refs.passwordEnv && env[refs.passwordEnv];
    const present =
      typeof email === 'string' &&
      !!email.trim() &&
      typeof password === 'string' &&
      !!password.trim();
    if (present) emails.push(email.trim().toLowerCase());
    add(
      `identities.${role}`,
      present ? 'configured' : 'missing',
      present
        ? 'Referenced credentials are present; login/role not verified'
        : 'Referenced email/password environment variables must be populated',
    );
  }
  add(
    'identities.distinct',
    emails.length === 3 && new Set(emails).size === 3 ? 'configured' : 'missing',
    'Customer, other customer and admin must be distinct identities',
  );
  add(
    'inbox',
    safeOrigin(config.inbox.origin) && config.inbox.tokenEnv && env[config.inbox.tokenEnv]?.trim()
      ? 'configured'
      : 'missing',
    'Controlled inbox origin and referenced credential must be configured; delivery is not inferred',
  );
  add(
    'fixtures.namespace',
    config.runNamespace ? 'configured' : 'missing',
    config.runNamespace
      ? 'Run namespace configured; ownership cleanup still requires evidence'
      : 'Supply a run-owned zeouf-staging namespace',
  );
  const attested =
    config.attestation.confirmed &&
    config.attestation.reviewer?.trim() &&
    config.attestation.reviewedAt &&
    Date.parse(config.attestation.reviewedAt) <= Date.now() + 300000;
  add(
    'operator.confirmation',
    attested ? 'operator-attested' : 'missing',
    attested
      ? 'Operator attests database isolation and disposable data; not independently proven'
      : 'Supply explicit reviewer confirmation and a valid review timestamp',
  );
  for (const kind of kinds) {
    const evidence = readEvidence(config.evidence[kind], directory, config, kind);
    add(
      `evidence.${kind}`,
      evidence.status,
      evidence.reason,
      evidence.sha256 ? { sha256: evidence.sha256 } : {},
    );
  }
  // Offline reports never authorize writes or silently perform network requests.
  const previewTarget =
    previewProbe &&
    originSafe &&
    /^https:\/\/zeouf-luxury-fashion-ecommerce-[a-z0-9]+\.vercel\.app$/.test(origin) &&
    config.deployment.environment === 'Preview' &&
    config.deployment.deploymentId &&
    config.deployment.websiteRevision &&
    config.database.projectRef &&
    config.database.projectRef !== config.database.productionProjectRef &&
    databaseOrigin === `https://${config.database.projectRef}.supabase.co`;
  if (!probe && !previewProbe) {
    add(
      'deployment.identity',
      'missing',
      'Run with --probe to verify the deployment identity and health',
    );
  } else if (previewProbe ? previewTarget : !report.blockers.length) {
    const identity = await checkDeployment(config, request, env);
    add(
      'deployment.identity',
      identity.status,
      identity.reason,
      identity.deploymentId
        ? { deploymentId: identity.deploymentId, statusId: identity.statusId }
        : {},
    );
    if (identity.status === 'independently-checked') {
      try {
        const response = await request(origin + '/api/health', {
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
          ...(previewProbe &&
            env.VERCEL_AUTOMATION_BYPASS_SECRET && {
              headers: { 'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET },
            }),
        });
        const health = await inspectHealthResponse(
          response,
          origin,
          previewProbe
            ? {
                revision: config.deployment.websiteRevision,
                catalogProject: config.database.projectRef,
              }
            : undefined,
        );
        add(
          'deployment.health',
          health.accessible ? 'independently-checked' : 'missing',
          health.reason,
          { health },
        );
      } catch {
        add('deployment.health', 'missing', 'Health request failed');
      }
    }
  } else
    add(
      'deployment.identity',
      'missing',
      'Resolve configuration prerequisites before probing a deployment',
    );
  if (!report.blockers.length) report.status = 'ready-for-operator-review';
  return report;
}

async function main(args = process.argv.slice(2), request = fetch) {
  if (
    args.length < 2 ||
    args.length > 3 ||
    (args[2] && !['--probe', '--preview-probe'].includes(args[2]))
  )
    throw new Error('Use <configuration.json> <new-report-directory> [--probe | --preview-probe]');
  const file = path.resolve(args[0]),
    output = path.resolve(args[1]);
  if (fs.existsSync(output))
    throw new Error('Use a new report directory; existing evidence is preserved');
  let config;
  try {
    if (fs.statSync(file).size > 65536) throw new Error();
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new Error('Configuration must be a bounded readable JSON file');
  }
  const record = await assess(config, {
    directory: path.dirname(file),
    probe: args[2] === '--probe',
    previewProbe: args[2] === '--preview-probe',
    request,
  });
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'readiness.json'), JSON.stringify(record, null, 2) + '\n', {
    flag: 'wx',
  });
  fs.writeFileSync(
    path.join(output, 'readiness.md'),
    [
      '# Zeouf staging readiness',
      '',
      `Status: **${record.status}**. Hosted acceptance: **not assessed**. Writes authorized: **false**.`,
      '',
      ...record.checks.map((c) => `- ${c.id}: ${c.status} — ${c.reason}`),
      '',
    ].join('\n'),
    { flag: 'wx' },
  );
  console.log(
    `Staging readiness: ${record.status}; ${record.blockers.length} blockers. No writes authorized.`,
  );
  if (args[2] === '--preview-probe' && process.env.GITHUB_OUTPUT) {
    const healthy = record.checks.some(
      (check) => check.id === 'deployment.health' && check.status === 'independently-checked',
    );
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `health_verified=${healthy}\n`);
  }
  if (record.blockers.length) process.exitCode = 1;
  return record;
}

if (require.main === module)
  main().catch(() => {
    console.error(
      'Staging readiness failed. Check arguments, schema and report-directory permissions; secret values are not logged.',
    );
    process.exitCode = 1;
  });
module.exports = { safeOrigin, readEvidence, checkDeployment, assess, main };
