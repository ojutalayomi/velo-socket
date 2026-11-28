import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bearerMatches } from '../../lib/internalAuth.js';

describe('bearerMatches', () => {
  it('accepts the exact secret', () => {
    assert.equal(bearerMatches('Bearer s3cret', 's3cret'), true);
  });
  it('rejects a wrong, shorter, longer or differently-cased secret', () => {
    for (const header of ['Bearer s3cre', 'Bearer s3cret!', 'Bearer S3CRET', 'Bearer ']) {
      assert.equal(bearerMatches(header, 's3cret'), false);
    }
  });
  it('rejects a missing header or a different scheme', () => {
    for (const header of [undefined, '', 's3cret', 'Basic s3cret', 'bearer s3cret']) {
      assert.equal(bearerMatches(header, 's3cret'), false);
    }
  });
  it('never matches when no secret is configured, even an empty bearer', () => {
    for (const secret of [undefined, '']) {
      assert.equal(bearerMatches('Bearer ', secret), false);
      assert.equal(bearerMatches(undefined, secret), false);
      assert.equal(bearerMatches('Bearer x', secret), false);
    }
  });
});
