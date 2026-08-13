import express from 'express';
import { config } from 'dotenv';

config();

const app = express();

app.use(express.json());

// Express 4 swallows a rejected promise here; Express 5 forwards it to the
// error handler. This is the kind of usage an upgrade has to account for.
app.get('/users/:id', async (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: 'invalid id' });
  }
  return res.json({ id, name: `user-${id}` });
});

export { app };
