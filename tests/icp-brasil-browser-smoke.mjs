import { createServer } from "node:http";
import { readFileSync,readdirSync,mkdtempSync,rmSync,existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join,resolve,sep,basename } from "node:path";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export async function testarWorkersBrowser(fixture){
  const dir=mkdtempSync(join(tmpdir(),"oricse-icp-browser-"));
  const assets=resolve(".output","public","assets");
  const files=readdirSync(assets);
  const cadastro=files.find(n=>/^icp-brasil\.worker-.*\.js$/.test(n)&&readFileSync(join(assets,n)).length>10000);
  const emissao=files.find(n=>/^icp-brasil-emissao\.worker-.*\.js$/.test(n)&&readFileSync(join(assets,n)).length>10000);
  const wasm=files.find(n=>/^pdf-core-.*\.wasm$/.test(n));
  assert.ok(cadastro&&emissao&&wasm,"Workers e WASM compilados");
  const requests=[];
  const script=`
    const fixture=await fetch("/fixture.json").then(r=>r.json());
    const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
    function chamar(path,p,transfer=[]){return new Promise((resolve,reject)=>{const w=new Worker(path);const timer=setTimeout(()=>{w.terminate();reject(Error("timeout"))},35000);w.onmessage=e=>{clearTimeout(timer);w.terminate();resolve(e.data)};w.onerror=()=>{clearTimeout(timer);w.terminate();reject(Error("worker"))};w.postMessage(p,transfer)})}
    try{
      const bytes=bin(fixture.pfx).buffer;
      const a=await chamar("/assets/${cadastro}",{modo:"cadastro",bytes,senha:fixture.senha,identidade:fixture.identidade,material:fixture.material},[bytes]);
      if(!a.ok||!a.envelope)throw Error("cadastro");
      const b=await chamar("/assets/${cadastro}",{modo:"abrir",envelope:a.envelope,senha:fixture.senha,identidade:fixture.identidade});
      if(!b.ok)throw Error("abertura");
      const pdf=bin(fixture.pdf).buffer;
      const c=await chamar("/assets/${emissao}",{pdf,envelope:a.envelope,senha:fixture.senha,identidade:fixture.identidade,material:fixture.material,verificacao:fixture.verificacao},[pdf]);
      if(!c.ok||!c.pdf||new Uint8Array(c.pdf).length<5000)throw Error("assinatura");
      window.result="OK";
    }catch(e){window.result="FAIL:"+e.message}
  `;
  const server=createServer((req,res)=>{
    requests.push([req.method,req.url]);
    const p=new URL(req.url,"http://localhost").pathname;
    res.setHeader("Cache-Control","no-store");
    if(req.method!=="GET"){res.writeHead(405);res.end();return;}
    if(p==="/"){res.setHeader("Content-Type","text/html");res.setHeader("Content-Security-Policy","default-src 'none';script-src 'self';worker-src 'self';connect-src 'self'");res.end('<!doctype html><script type="module" src="/test.js"></script>');return;}
    if(p==="/test.js"){res.setHeader("Content-Type","application/javascript");res.end(script);return;}
    if(p==="/fixture.json"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify(fixture));return;}
    const nome=p.split("/").at(-1);
    if([cadastro,emissao,wasm].includes(nome)){
      res.setHeader("Content-Type",nome.endsWith(".wasm")?"application/wasm":"application/javascript");
      res.setHeader("Content-Security-Policy","default-src 'none';script-src 'self' 'wasm-unsafe-eval';connect-src 'self'");
      res.end(readFileSync(join(assets,nome)));return;
    }
    res.writeHead(404);res.end();
  });
  let browser,socket;
  try{
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const chrome=process.env.ORICSE_CHROME_PATH||"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    assert.ok(existsSync(chrome),"Chrome de teste disponível");
    browser=spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-background-networking","--remote-debugging-port=0","--user-data-dir="+dir,"about:blank"],{windowsHide:true,stdio:["ignore","ignore","pipe"]});
    const ws=await new Promise((resolve,reject)=>{let buf="";const t=setTimeout(()=>reject(Error("Chrome não iniciou")),15000);browser.stderr.on("data",s=>{buf+=s;const m=buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(t);resolve(m[1]);}});browser.on("error",reject);});
    const u=new URL(ws);const pages=await fetch("http://"+u.host+"/json/list").then(r=>r.json());const page=pages.find(p=>p.type==="page");
    assert.ok(page);
    socket=new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res,rej)=>{socket.addEventListener("open",res,{once:true});socket.addEventListener("error",rej,{once:true});});
    let id=0;const pending=new Map();
    socket.addEventListener("message",e=>{const r=JSON.parse(e.data);if(r.id&&pending.has(r.id)){pending.get(r.id)(r);pending.delete(r.id);}});
    function cmd(method,params={}){const n=++id;return new Promise(resolve=>{pending.set(n,resolve);socket.send(JSON.stringify({id:n,method,params}));});}
    await cmd("Page.navigate",{url:"http://127.0.0.1:"+server.address().port});
    let result;
    for(let i=0;i<90;i++){await delay(400);const r=await cmd("Runtime.evaluate",{expression:"window.result||''",returnByValue:true});result=r.result?.result?.value;if(result)break}
    assert.equal(result,"OK");
    assert.ok(requests.every(([m])=>m==="GET"));
  }finally{
    socket?.close();if(browser){browser.kill();await delay(600);}
    await new Promise(r=>server.close(r));
    const alvo=resolve(dir),raiz=resolve(tmpdir())+sep;
    if(alvo.startsWith(raiz)&&basename(alvo).startsWith("oricse-icp-browser-")){try{rmSync(alvo,{recursive:true,force:true,maxRetries:3,retryDelay:300})}catch{}}
  }
}
