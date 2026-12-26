// Non-blocking production deployment check. No prompts, images or account data.
import Anthropic from '@anthropic-ai/sdk';
import {verifyVision} from '../lib/server/photoAccess.mjs';
if (process.env.VERCEL_ENV === 'production') {
  const apiKey=process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) console.warn('Vision access check: missing key');
  else {
    try {
      await verifyVision(new Anthropic({apiKey}));
      console.info('Vision access check: model accessible');
    } catch (err) {
      console.warn('Vision access check: HTTP', Number(err?.status) || 'unavailable');
    }
  }
}
