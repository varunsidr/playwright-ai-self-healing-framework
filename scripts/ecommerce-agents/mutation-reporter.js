'use strict';

module.exports = async function* report(events) {
  for await (const { type, data } of events) {
    if (type === 'test:summary' && data.file === undefined) {
      yield JSON.stringify({ type, success: data.success, counts: data.counts }) + '\n';
    }
    if (type !== 'test:pass' && type !== 'test:fail') continue;
    const error = data.details.error;
    const assertion = error?.cause?.code === 'ERR_ASSERTION' ? error.cause : null;
    yield JSON.stringify({
      type,
      name: data.name,
      file: data.file,
      line: data.line,
      nesting: data.nesting,
      failureType: error?.failureType,
      assertion: assertion && {
        operator: assertion.operator,
        expected: assertion.expected,
        actual: assertion.actual,
      },
    }) + '\n';
  }
};
