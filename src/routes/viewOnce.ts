import { Router } from 'express';
import { pipeline } from 'node:stream';

import { redis } from '../redis.js';
import * as S3 from '../s3.js';
import { redeemViewOnceToken, servedContentType } from '../lib/viewOnceToken.js';

const router = Router();
const BUCKET = 'files-for-chat';

router.get('/:token', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const grant = await redeemViewOnceToken(redis, req.params.token);
    if (!grant) {
      res.status(410).json({ error: 'This link has already been used or has expired' });
      return;
    }
    const object = await S3.getObjectStream(BUCKET, grant.key);
    if (!object.body) {
      res.status(404).json({ error: 'This is no longer available' });
      return;
    }
    res.setHeader('Content-Type', servedContentType(grant.type || object.contentType));
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (object.contentLength) res.setHeader('Content-Length', String(object.contentLength));
    pipeline(object.body, res, (error) => {
      if (error) console.error('view once: stream failed', error.message);
    });
  } catch (error) {
    console.error('view once: could not serve', error);
    if (!res.headersSent) res.status(502).json({ error: 'Could not load this right now' });
  }
});

export default router;
