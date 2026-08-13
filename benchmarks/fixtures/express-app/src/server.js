'use strict';

const express = require('express');

const app = express();

app.use(express.json());

// Express 4 accepts a rejected promise silently; Express 5 forwards it.
app.get('/users/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'invalid id' });
  }
  return res.json({ id, name: `user-${id}` });
});

app.use((err, _req, res, _next) => {
  res.status(500).json({ error: err.message });
});

module.exports = { app };
