'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { app } = require('../src/server.js');

test('the application exposes a request handler', () => {
  assert.equal(typeof app, 'function');
});
