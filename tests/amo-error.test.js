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
  const agreement = 'Before starting, please read and accept our Firefox Add-on Distribution Agreement as well as our Review Policies and Rules. The Firefox Add-on Distribution Agreement also links to our Privacy Notice which explains how we handle your information.';
  await assert.rejects(refusing({detail: agreement})('/addons/upload/', {method: 'POST'}),
    {message: `AMO /addons/upload/: HTTP 403 (${agreement})`});
  const html = createAmoRequest({token: () => 'jwt', log() {}, fetchImpl: async () => new Response('<html>blocked</html>', {status: 403, headers: {'content-type': 'text/html; charset=utf-8'}})});
  await assert.rejects(html('/addons/upload/', {method: 'POST'}), {message: 'AMO /addons/upload/: HTTP 403 (text/html response, not JSON)'});
  console.log('amo error tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
