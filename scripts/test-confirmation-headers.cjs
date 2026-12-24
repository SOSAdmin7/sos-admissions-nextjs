// Run against a local production build only. No user data, form or tag requests.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
(async()=>{
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '--hostname', '127.0.0.1', '--port', String(port)],
    {env:{ PATH:process.env.PATH, NODE_ENV:'production', NEXT_TELEMETRY_DISABLED:'1' },stdio:'ignore'});
  const exit=once(child,'exit');
  try {
    for (let i=0;i<100;i++){
      try {await fetch(base+'/thank-you/',{method:'HEAD',redirect:'error'});break;}
      catch {await new Promise(resolve=>setTimeout(resolve,100));}
    }
    for(const path of ['/thank-you/','/contact-us/','/info-form/','/purchase/','/thank-you-payment/','/']){
      const res=await fetch(base+path,{method:'HEAD',redirect:'manual'});
      assert.equal(res.status,200,path);
      assert.equal(res.headers.get('x-frame-options'),path==='/thank-you/'?'SAMEORIGIN':'DENY',path);
      assert.equal(res.headers.get('x-content-type-options'),'nosniff',path);
      if(path==='/thank-you/')assert.equal(res.headers.get('content-security-policy'),"frame-ancestors 'self'");
      console.log(path,res.status,res.headers.get('x-frame-options'));
    }
  }finally{child.kill('SIGTERM');await exit;}
})().catch(err=>{console.error(err);process.exitCode=1;});
