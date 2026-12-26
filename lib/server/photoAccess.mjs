export const visionModel = (process.env.PENDANT_VISION_MODEL || process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5').trim();

// Never include provider response bodies, credentials or image data in logs or UI.
export function photoFailure(err) {
  switch (err?.status) {
    case 401: return 'Claude rejected the website’s API key. The site owner needs to update it in Vercel. Your photo is still saved.';
    case 403: return 'The website’s Claude account lacks permission for this model. Contact the site owner.';
    case 404: return 'The configured Claude model is unavailable. The site owner needs to check the model setting.';
    case 429: case 529: return 'Claude is busy or rate limited. Try again later.';
    default: return 'Claude could not complete this comparison. Your photo is saved. Try again later.';
  }
}

const verified=new WeakMap();
export function invalidateVision(client){verified.delete(client);}
export async function verifyVision(client,signal) {
  if(verified.get(client)>Date.now()) return;
  await client.models.retrieve(visionModel,{}, {signal, timeout:6000, maxRetries:0});
  verified.set(client,Date.now()+60000);
}
