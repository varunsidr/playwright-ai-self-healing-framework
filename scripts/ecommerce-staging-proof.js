'use strict';
const fs = require('node:fs');
const { hash } = require('./ecommerce-repair/core');
const { safeOrigin } = require('./ecommerce-staging-readiness');
const project = require('./ecommerce-project');

function readyForStaging(baseURL, env = process.env) {
  try {
    const origin = safeOrigin(baseURL);
    if (
      env.ECOMMERCE_STAGING_CONFIRMED !== 'true' ||
      !origin ||
      origin === project.publicOrigin ||
      !env.ECOMMERCE_STAGING_CONFIG ||
      !env.ECOMMERCE_STAGING_READINESS_REPORT
    )
      return false;
    const read = (file) => {
      if (fs.statSync(file).size > 65536) throw new Error('Oversized staging metadata');
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    };
    const config = read(env.ECOMMERCE_STAGING_CONFIG),
      report = read(env.ECOMMERCE_STAGING_READINESS_REPORT);
    const age = Date.now() - Date.parse(report.generatedAt);
    return (
      report.schemaVersion === 1 &&
      report.status === 'ready-for-operator-review' &&
      report.probeRequested === true &&
      report.blockers?.length === 0 &&
      Number.isFinite(age) &&
      age >= -300000 &&
      age <= 3600000 &&
      report.configurationSha256 === hash(JSON.stringify(config)) &&
      report.target?.origin === origin &&
      safeOrigin(config.deployment.origin) === origin &&
      report.target.websiteRevision === project.websiteRevision &&
      config.deployment.websiteRevision === project.websiteRevision &&
      config.attestation.confirmed === true &&
      report.checks.some(
        (c) => c.id === 'deployment.identity' && c.status === 'independently-checked',
      ) &&
      report.checks.some(
        (c) => c.id === 'deployment.health' && c.status === 'independently-checked',
      )
    );
  } catch {
    return false;
  }
}
module.exports = { readyForStaging };
