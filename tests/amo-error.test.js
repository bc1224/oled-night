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
  const crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path');
  const {publicKey, privateKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
  process.env.CWS_DIAGNOSTIC_PUBLIC_KEY = Buffer.from(publicKey.export({type: 'spki', format: 'pem'})).toString('base64');
  const saved = path.join(__dirname, '..', 'dist', 'amo-error.encrypted.json');
  fs.rmSync(saved, {force: true});
  const quiet = console.log; console.log = () => {};
  const refused = {detail: 'You can’t submit: see https://addons.mozilla.org/developers/'};
  try { await assert.rejects(refusing(refused)('/addons/upload/', {method: 'POST'}), /HTTP 403/); } finally { console.log = quiet; }
  const box = JSON.parse(fs.readFileSync(saved, 'utf8'));
  const key = crypto.privateDecrypt({key: privateKey, oaepHash: 'sha256'}, Buffer.from(box.key, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
  const plain = JSON.parse(Buffer.concat([decipher.update(Buffer.from(box.data, 'base64')), decipher.final()]).toString('utf8'));
  assert.deepEqual(plain, {label: 'AMO /addons/upload/', status: 403, body: refused});
  fs.rmSync(saved, {force: true});
  delete process.env.CWS_DIAGNOSTIC_PUBLIC_KEY;
  console.log('amo error tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
