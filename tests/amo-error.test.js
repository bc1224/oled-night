const assert = require('node:assert/strict');

(async () => {
  const {createAmoRequest} = await import('../tools/submit-stores.mjs');
  const refusing = body => createAmoRequest({token: () => 'jwt', log() {}, fetchImpl: async () => new Response(JSON.stringify(body), {status: 403})});
  await assert.rejects(refusing({detail: 'Please read and accept the developer agreement.'})('/addons/upload/', {method: 'POST'}),
    {message: 'AMO /addons/upload/: HTTP 403 (Please read and accept the developer agreement.)'});
  await assert.rejects(refusing({detail: 'Contact someone@example.com about key abcdef0123456789abcdef'})('/addons/upload/', {method: 'POST'}),
    {message: 'AMO /addons/upload/: HTTP 403'});
  await assert.rejects(refusing({detail: 'x'.repeat(400)})('/addons/upload/', {method: 'POST'}),
    {message: 'AMO /addons/upload/: HTTP 403'});
  await assert.rejects(refusing({error: {message: 'Not for AMO'}})('/addons/upload/', {method: 'POST'}),
    {message: 'AMO /addons/upload/: HTTP 403'});
  console.log('amo error tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
