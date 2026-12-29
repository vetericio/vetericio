import "./icp-verificacao-codigo-curto.test.mjs";
import "./icp-verificacao-codigo-curto-route.test.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join,resolve,sep,basename } from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { PDFDocument, PDFName, PDFNull, PDFNumber, PDFString, degrees } from "pdf-lib";
import { validarArquivoA1, validarCpfTitular, conferirA1Local, prepararCadastroA1Local, conferirCofreA1Local, assinarPdfA1Homologacao, assinarPdfComCofreA1 } from "../src/lib/icp-brasil-local.ts";
import { verificarConfiancaA1, decodificarLcrA1 } from "../src/lib/icp-brasil-confianca.ts";
import { cifrarA1, abrirA1 } from "../src/lib/icp-brasil-envelope.ts";
import { gerarVerificacaoA1, urlVerificacaoA1, cifrarPdfVerificacaoA1, bytesEnvelopeVerificacaoA1, abrirPdfVerificacaoA1, autorizarConsultaA1, A1_VERIFICACAO_PRAZO_MS, prazoVerificacaoA1 } from "../src/lib/icp-brasil-verificacao.ts";
import { geometriaPaginaA4,A4_CURTO,A4_LONGO,MARGEM_A4,ESPACO_SELO_A4 } from "../src/lib/icp-brasil-pdf-visivel.ts";
import { lacrarEnvelopeA1, abrirEnvelopeCofreA1, statusCofre, gravarCofre, lerCofre, excluirCofre, excluirCofreVencido } from "../src/lib/icp-brasil-cofre.server.ts";

const id={userId:"11111111-1111-4111-8111-111111111111",nome:"Pessoa Fictícia",cpf:"12345678909",crmv:"CRMV-ZZ 0000"};
const senha="senha-ficticia-exclusiva-teste-2026";
const validadeTeste=new Date(Date.now()+86400000).toISOString();
const other={...id,userId:"22222222-2222-4222-8222-222222222222",cpf:"11111111111"};
test("arquivo, titular e envelope: tamanho, vínculo, cifra e autenticação",async()=>{
  assert.equal(validarArquivoA1("exemplo.pfx",400),true);assert.equal(validarArquivoA1("exemplo.pdf",400),false);
  assert.equal(validarArquivoA1("x.p12",3*1024*1024),false);
  assert.equal(validarCpfTitular(id.cpf,"CPF=12345678909"),true);
  assert.equal(validarCpfTitular(id.cpf,"CPF=12345678909, CNPJ=12345678901234"),false);
  assert.equal(validarCpfTitular(other.cpf,"CPF=12345678909"),false);
  const dados=new Uint8Array([1,2,3,4,5]),envelope=await cifrarA1(dados,senha,id.userId,validadeTeste);
  assert.deepEqual(await abrirA1(envelope,senha,id.userId),dados);
  await assert.rejects(()=>abrirA1(envelope,"senha-incorreta",id.userId));
  await assert.rejects(()=>abrirA1(envelope,senha,other.userId));
  const before=process.env.ORICSE_A1_VAULT_KEY;
  try{
    process.env.ORICSE_A1_VAULT_KEY=randomBytes(32).toString("base64");
    const ext=await lacrarEnvelopeA1(id.userId,envelope);
    assert.notEqual(ext.cifrado,envelope.cifrado);
    assert.deepEqual(await abrirEnvelopeCofreA1(id.userId,ext),envelope);
    await assert.rejects(()=>abrirEnvelopeCofreA1(other.userId,ext));
    const invalid={...ext,cifrado:(ext.cifrado[0]==="A"?"B":"A")+ext.cifrado.slice(1)};
    await assert.rejects(()=>abrirEnvelopeCofreA1(id.userId,invalid));
    delete process.env.ORICSE_A1_VAULT_KEY;
    await assert.rejects(()=>lacrarEnvelopeA1(id.userId,envelope));
  }finally{if(before===undefined)delete process.env.ORICSE_A1_VAULT_KEY;else process.env.ORICSE_A1_VAULT_KEY=before;}
});
test("PFX e PDF fictícios: senha, CPF, envelope e assinatura criptográfica",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"oricse-icp-fixture-"));
  const exe=process.platform==="win32"&&existsSync("C:\\Program Files\\Git\\usr\\bin\\openssl.exe")?"C:\\Program Files\\Git\\usr\\bin\\openssl.exe":"openssl";
  const run=(args)=>execFileSync(exe,args,{cwd:dir,stdio:"ignore"});
  try{
    run(["req","-x509","-newkey","rsa:2048","-nodes","-keyout","root.key","-out","root.pem","-days","2","-subj","/CN=CA FICTICIA TESTE ORICSE","-addext","basicConstraints=critical,CA:TRUE","-addext","keyUsage=critical,keyCertSign,cRLSign"]);
    run(["req","-new","-newkey","rsa:2048","-nodes","-keyout","leaf.key","-out","leaf.csr","-subj","/CN=PESSOA FICTICIA TESTE ORICSE"]);
    writeFileSync(join(dir,"ext.cnf"),"basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,nonRepudiation\ncertificatePolicies=2.16.76.1.2.1.1\nsubjectAltName=otherName:2.16.76.1.3.1;PRINTABLE:010119901234567890900000000000000000000000000000000000000000000000\n");
    run(["x509","-req","-in","leaf.csr","-CA","root.pem","-CAkey","root.key","-CAcreateserial","-out","leaf.pem","-days","1","-sha256","-extfile","ext.cnf"]);
    run(["pkcs12","-export","-inkey","leaf.key","-in","leaf.pem","-certfile","root.pem","-out","fixture.p12","-passout","pass:"+senha]);
    run(["x509","-in","root.pem","-outform","DER","-out","root.der"]);
    const fixture=()=>new Uint8Array(readFileSync(join(dir,"fixture.p12")));
    await assert.rejects(()=>conferirA1Local(fixture(),"senha-errada",id));
    await assert.rejects(()=>conferirA1Local(fixture(),senha,other));
    assert.equal((await conferirA1Local(fixture(),senha,id)).identificacaoConferida,true);
    const reg=await prepararCadastroA1Local(fixture(),senha,id);
    assert.equal((await conferirCofreA1Local(reg.envelope,senha,id)).identificacaoConferida,true);
    await assert.rejects(()=>conferirCofreA1Local(reg.envelope,senha,other));
    const doc=await PDFDocument.create();const page=doc.addPage();page.drawText("HOMOLOGACAO SEM VALIDADE CLINICA");
    doc.catalog.set(PDFName.of("OpenAction"),doc.context.obj([page.ref,PDFName.of("XYZ"),PDFNull,PDFNull,PDFNumber.of(0)]));
    const pdf=await doc.save({useObjectStreams:false});
    const wasm=readFileSync(new URL("../node_modules/@signature-kit/pdf-core/dist/pdf-core.wasm",import.meta.url));
    const moduloPdf=await WebAssembly.compile(wasm);
    const result=await assinarPdfA1Homologacao({pdf,pfx:fixture(),senha,identidade:id,moduloPdf,raizesTeste:[new Uint8Array(readFileSync(join(dir,"root.der")))]});
    assert.deepEqual(result.pdf.subarray(0,pdf.length),pdf);
    assert.equal(result.verificacoes.length,1);
    assert.equal(result.verificacoes[0].cryptographicValid,true);
    assert.equal(result.verificacoes[0].chainValid,true);
    assert.equal(result.verificacoes[0].revocationStatus,"not_checked");
    // Verificação criptográfica independente da biblioteca de geração.
    const br=result.verificacoes[0].byteRange;
    const content=Buffer.concat([Buffer.from(result.pdf.slice(br[0],br[0]+br[1])),Buffer.from(result.pdf.slice(br[2],br[2]+br[3]))]);
    const hex=Buffer.from(result.pdf.slice(br[1]+1,br[2]-1)).toString("ascii");
    const cms=Buffer.from(hex,"hex");let n=cms[1],h=2;if(n&128){const k=n&127;n=0;for(let i=0;i<k;i++)n=n*256+cms[2+i];h+=k;}
    writeFileSync(join(dir,"cms.der"),cms.subarray(0,h+n));writeFileSync(join(dir,"byterange.bin"),content);
    run(["cms","-verify","-binary","-inform","DER","-in","cms.der","-content","byterange.bin","-CAfile","root.pem","-purpose","any","-out","conteudo-verificado.bin"]);
    // CRL sintética assinada pela mesma CA de teste, sem revogações.
    writeFileSync(join(dir,"index.txt"),"");
    writeFileSync(join(dir,"serial"),"1000\n");
    writeFileSync(join(dir,"crlnumber"),"1000\n");
    writeFileSync(join(dir,"ca.cnf"),"[ca]\ndefault_ca=teste\n[teste]\ndatabase=index.txt\ncertificate=root.pem\nprivate_key=root.key\nserial=serial\ncrlnumber=crlnumber\ndefault_md=sha256\ndefault_crl_days=1\n");
    run(["ca","-config","ca.cnf","-gencrl","-out","root.crl"]);
    run(["crl","-in","root.crl","-outform","DER","-out","root-crl.der"]);
    const material={raizes:[readFileSync(join(dir,"root.der")).toString("base64")],intermediarias:[],lcrs:[readFileSync(join(dir,"root-crl.der")).toString("base64")]};
    assert.ok(decodificarLcrA1(material.lcrs[0]).nextUpdate);
    assert.throws(()=>decodificarLcrA1(Buffer.concat([readFileSync(join(dir,"root-crl.der")),Buffer.from([0])]).toString("base64")));
    assert.throws(()=>decodificarLcrA1("A".repeat(4_000_004)));
    const verificacao=gerarVerificacaoA1();const final=await assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material,verificacao});
    assert.deepEqual(final.subarray(0,pdf.length),pdf);
    assert.ok(final.length>pdf.length);
    const finalDoc=await PDFDocument.load(final,{updateMetadata:false});
    assert.equal(finalDoc.getPageCount(),doc.getPageCount());
    function conferirA4(p){
      const {width,height}=p.getMediaBox(),crop=p.getCropBox();
      assert.ok(Math.abs(Math.min(width,height)-A4_CURTO)<0.001&&Math.abs(Math.max(width,height)-A4_LONGO)<0.001);
      assert.deepEqual(crop,p.getMediaBox());
    }
    conferirA4(finalDoc.getPage(finalDoc.getPageCount()-1));
    assert.ok(finalDoc.catalog.lookup(PDFName.of("ViewerPreferences")).get(PDFName.of("PrintScaling"))===PDFName.of("None"));
    const rawFinal=Buffer.from(final).toString("latin1");
    assert.ok(rawFinal.includes(urlVerificacaoA1(verificacao.id)));
    assert.ok(rawFinal.toLowerCase().includes(Buffer.from("Acesso protegido por 180 dias.", "latin1").toString("hex")), "Prazo visível no selo assinado");
    // A4, página estreita e rotações preservam os bytes do PDF e a mesma página.
    for(const [w,h,rot] of [[595,842,90],[595,842,180],[595,842,270],[260,500,0]]){
      const modelo=await PDFDocument.create();
      const pagina=modelo.addPage([w,h]);pagina.setRotation(degrees(rot));
      pagina.drawText("FIXTURE - SEM VALIDADE",{x:18,y:35,size:12});
      const original=await modelo.save({useObjectStreams:false});
      const resultado=await assinarPdfComCofreA1({pdf:original,envelope:reg.envelope,senha,identidade:{...id,nome:"Pessoa Fictícia com nome extenso de teste para validação de quebra de linhas e de impressão"},moduloPdf,material,verificacao});
      assert.deepEqual(resultado.subarray(0,original.length),original);
      const documento=await PDFDocument.load(resultado,{updateMetadata:false});
      assert.equal(documento.getPageCount(),1);
      const novo=documento.getPage(0);
      assert.equal(novo.getRotation().angle,rot);
      conferirA4(novo);
      const raw=Buffer.from(resultado).toString("latin1");
      assert.ok(raw.includes(urlVerificacaoA1(verificacao.id)));
      if(process.env.ORICSE_A1_FIXTURE_VISIVEL==="1")writeFileSync(join(tmpdir(),"oricse-selo-fixture-"+rot+"-"+w+".pdf"),resultado);
    }
    // Documento importado multipágina: A4, carta, página grande e crop excêntrico, URI e destino estático.
    const multiplo=await PDFDocument.create();
    const p1=multiplo.addPage([612,792]),p2=multiplo.addPage([1000,1500]),p3=multiplo.addPage([842,595]);
    p2.setCropBox(22,33,900,1400);p3.setRotation(degrees(270));
    p1.drawText("PAGINA UM TOPO",{x:20,y:760});p1.drawText("PAGINA UM RODAPE",{x:20,y:15});
    p2.drawText("PAGINA DOIS TOPO",{x:33,y:1410});p2.drawText("PAGINA DOIS RODAPE",{x:33,y:42});
    p3.drawText("PAGINA TRES",{x:25,y:40});
    const linkOriginal=multiplo.context.register(multiplo.context.obj({Type:"Annot",Subtype:"Link",Rect:[35,40,180,65],Border:[0,0,0],A:{S:"URI",URI:PDFString.of("https://example.invalid/")}}));
    p2.node.set(PDFName.of("Annots"),multiplo.context.obj([linkOriginal]));
    multiplo.catalog.set(PDFName.of("OpenAction"),multiplo.context.obj([p2.ref,PDFName.of("XYZ"),PDFNumber.of(50),PDFNumber.of(900),PDFNumber.of(0)]));
    const multBytes=await multiplo.save({useObjectStreams:false});
    const multSigned=await assinarPdfComCofreA1({pdf:multBytes,envelope:reg.envelope,senha,identidade:id,moduloPdf,material,verificacao});
    assert.deepEqual(multSigned.subarray(0,multBytes.length),multBytes);
    const multFinal=await PDFDocument.load(multSigned,{updateMetadata:false});
    assert.equal(multFinal.getPageCount(),3);for(const p of multFinal.getPages())conferirA4(p);
    const esperado=geometriaPaginaA4(p2.getCropBox(),0);
    const rect=multFinal.context.lookup(linkOriginal).lookup(PDFName.of("Rect")).asArray().map(x=>x.asNumber());
    const [sc,,,,tx,ty]=esperado.transformacao;
    assert.ok(Math.abs(rect[0]-(35*sc+tx))<0.01&&Math.abs(rect[1]-(40*sc+ty))<0.01);
    const destino=multFinal.catalog.lookup(PDFName.of("OpenAction")).asArray();
    assert.ok(Math.abs(destino[2].asNumber()-(50*sc+tx))<0.01&&Math.abs(destino[3].asNumber()-(900*sc+ty))<0.01);
    if(process.env.ORICSE_A1_FIXTURE_VISIVEL==="1")writeFileSync(join(tmpdir(),"oricse-a4-multiplo-fixture.pdf"),multSigned);
    const verificacaoCurta=gerarVerificacaoA1(true);
    const pdfCurto=await assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material,verificacao:verificacaoCurta});
    assert.deepEqual(pdfCurto.subarray(0,pdf.length),pdf);
    const rawCurto=Buffer.from(pdfCurto).toString("latin1");
    assert.ok(rawCurto.toLowerCase().includes(Buffer.from("Código: "+verificacaoCurta.codigo,"latin1").toString("hex")),"Código curto no PDF PAdES");
    assert.ok(rawCurto.includes(urlVerificacaoA1(verificacaoCurta.id)));
    if(process.env.ORICSE_A1_FIXTURE_VISIVEL==="1")writeFileSync(join(tmpdir(),"oricse-selo-codigo-curto.pdf"),pdfCurto);
    const legado=await assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material,verificacao:{id:verificacao.id,codigo:verificacao.codigo}});
    assert.ok(Buffer.from(legado).toString("latin1").toLowerCase().includes(Buffer.from("Acesso protegido por 30 dias.", "latin1").toString("hex")), "Compatibilidade com o prazo anterior");
    assert.ok(/\/TransformMethod\s*\/DocMDP/.test(rawFinal));
    assert.ok(/\/TransformParams\s+\d+\s+0\s+R/.test(rawFinal));
    assert.ok(/\/P\s+2\s*\/V\s*\/1\.2/.test(rawFinal));
    const brFinal=rawFinal.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/)?.slice(1).map(Number);
    assert.ok(brFinal);assert.equal(brFinal[0],0);assert.equal(brFinal[2]+brFinal[3],final.length);
    const contentFinal=Buffer.concat([Buffer.from(final.subarray(0,brFinal[1])),Buffer.from(final.subarray(brFinal[2],brFinal[2]+brFinal[3]))]);
    const cmsFinal=Buffer.from(Buffer.from(final.subarray(brFinal[1]+1,brFinal[2]-1)).toString("ascii"),"hex");
    let tamanho=cmsFinal[1],cabecalho=2;if(tamanho&128){const k=tamanho&127;tamanho=0;for(let j=0;j<k;j++)tamanho=tamanho*256+cmsFinal[2+j];cabecalho+=k;}
    writeFileSync(join(dir,"cms-final.der"),cmsFinal.subarray(0,cabecalho+tamanho));writeFileSync(join(dir,"byterange-final.bin"),contentFinal);
    run(["cms","-verify","-binary","-inform","DER","-in","cms-final.der","-content","byterange-final.bin","-CAfile","root.pem","-purpose","any","-out","verificado-final.bin"]);
    if(process.env.ORICSE_A1_FIXTURE_VISIVEL==="1")writeFileSync(join(tmpdir(),"oricse-fixture-a1-visivel.pdf"),final);
    if(process.env.ORICSE_A1_BROWSER_TEST==="1"){
      const {testarWorkersBrowser}=await import("./icp-brasil-browser-smoke.mjs");
      await testarWorkersBrowser({pfx:Buffer.from(fixture()).toString("base64"),pdf:Buffer.from(pdf).toString("base64"),senha,identidade:id,material,verificacao});
    }
    await assert.rejects(()=>assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha:"senha-fixture-errada",identidade:id,moduloPdf,material}),{name:"FalhaEmissaoA1",etapa:"senha"});
    await assert.rejects(()=>assinarPdfComCofreA1({pdf:Uint8Array.from([1,2,3]),envelope:reg.envelope,senha,identidade:id,moduloPdf,material}),{name:"FalhaEmissaoA1",etapa:"pdf"});
    await assert.rejects(()=>assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material:{...material,lcrs:[]}}),{name:"FalhaEmissaoA1",etapa:"confianca"});
    await assert.rejects(()=>assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material:{...material,raizes:[]}}));
    run(["ca","-batch","-config","ca.cnf","-revoke","leaf.pem"]);
    run(["ca","-config","ca.cnf","-gencrl","-out","revoked.crl"]);
    run(["crl","-in","revoked.crl","-outform","DER","-out","revoked.der"]);
    await assert.rejects(()=>assinarPdfComCofreA1({pdf,envelope:reg.envelope,senha,identidade:id,moduloPdf,material:{...material,lcrs:[readFileSync(join(dir,"revoked.der")).toString("base64")]}}));
  }finally{const alvo=resolve(dir),raiz=resolve(tmpdir())+sep;if(alvo.startsWith(raiz)&&basename(alvo).startsWith("oricse-icp-fixture-"))rmSync(alvo,{recursive:true,force:true});}
});

test("cofre Drive simulado: autenticação do envelope, espaços isolados e operações sem senha",async()=>{
  const flags=["ORICSE_A1_VAULT_KEY","ORICSE_A1_PILOT_USER_ID","ORICSE_A1_VAULT_ENABLED","GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL","GOOGLE_DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY","ORICSE_A1_DRIVE_CLIENT_ID","ORICSE_A1_DRIVE_CLIENT_SECRET","ORICSE_A1_DRIVE_REFRESH_TOKEN"];
  const before=Object.fromEntries(flags.map(k=>[k,process.env[k]])),originalFetch=globalThis.fetch;
  const files=new Map();let seq=0;
  try{
    process.env.ORICSE_A1_VAULT_KEY=randomBytes(32).toString("base64");
    process.env.ORICSE_A1_PILOT_USER_ID=id.userId;process.env.ORICSE_A1_VAULT_ENABLED="true";
    delete process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_EMAIL;delete process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_PRIVATE_KEY;
    process.env.ORICSE_A1_DRIVE_CLIENT_ID="simulado";process.env.ORICSE_A1_DRIVE_CLIENT_SECRET="simulado";process.env.ORICSE_A1_DRIVE_REFRESH_TOKEN="simulado";
    globalThis.fetch=async(input,init={})=>{
      const url=new URL(String(input)),path=url.pathname,method=init.method||"GET";
      if(url.hostname==="oauth2.googleapis.com")return Response.json({access_token:"simulado",token_type:"Bearer",expires_in:3600,scope:"https://www.googleapis.com/auth/drive.appdata"});
      assert.equal(url.hostname,"www.googleapis.com");
      assert.equal(new Headers(init.headers).get("authorization"),"Bearer simulado");
      if(path==="/drive/v3/files"&&method==="GET"){
        assert.equal(url.searchParams.get("spaces"),"appDataFolder");
        const q=url.searchParams.get("q");assert.match(q,/'appDataFolder' in parents/);
        const name=q.match(/name='([^']+)'/)[1];
        return Response.json({files:[...files.values()].filter(x=>x.name===name).map(x=>({id:x.id,size:String(x.data.length)}))});
      }
      if(path==="/upload/drive/v3/files"&&method==="POST"){
        assert.equal(url.searchParams.get("uploadType"),"multipart");
        const contentType=new Headers(init.headers).get("content-type");
        assert.match(contentType,/^multipart\/related; boundary=oricse-a1-[a-f0-9-]+$/);
        const boundary=contentType.split("boundary=")[1],parts=String(init.body).split("--"+boundary);
        assert.equal(parts.length,4);
        assert.equal(parts[0],"");assert.equal(parts[3],"--\r\n");
        const unpack=(part)=>{assert.match(part,/^\r\nContent-Type: application\/json(?:; charset=UTF-8)?\r\n\r\n/);assert.ok(part.endsWith("\r\n"));return part.slice(part.indexOf("\r\n\r\n")+4,-2);};
        const meta=JSON.parse(unpack(parts[1]));assert.deepEqual(meta.parents,["appDataFolder"]);
        const data=unpack(parts[2]);assert.doesNotMatch(data,/senha-ficticia|12345678909|simulado/);
        const id="fixture-"+(++seq);files.set(id,{id,name:meta.name,data});return Response.json({id});
      }
      const f=files.get(path.split("/").at(-1));
      if(!f)return new Response(null,{status:404});
      if(method==="PATCH"){f.data=String(init.body);return Response.json({id:f.id});}
      if(method==="DELETE"){files.delete(f.id);return new Response(null,{status:204});}
      assert.equal(url.searchParams.get("alt"),"media");return new Response(f.data);
    };
    const detalheCofre={titular:"Pessoa fictícia",cpfFinal:"8909",crmv:"CRMV-MG 12345",emissor:"AC fictícia",organizacao:"Organização fictícia",pais:"BR",serial:"1234",inicio:new Date(Date.now()-86400000).toISOString(),fim:validadeTeste,fingerprintSha256:"A".repeat(64),algoritmoChave:"RSA",algoritmoCertificado:"SHA-256 com RSA",politicas:["2.16.76.1.2.1.1"]};
    const a=await cifrarA1(new Uint8Array([1,2,3]),senha,id.userId,validadeTeste,detalheCofre),b=await cifrarA1(new Uint8Array([4,5,6]),senha,other.userId,validadeTeste);
    assert.deepEqual(await statusCofre(id.userId),{cadastrado:false,validade:null,valido:false,detalhes:null});
    await gravarCofre(id.userId,a,false);
    assert.deepEqual(await statusCofre(id.userId),{cadastrado:true,validade:validadeTeste,valido:true,detalhes:detalheCofre});
    assert.deepEqual(await lerCofre(id.userId),a);
    await assert.rejects(()=>gravarCofre(id.userId,a,false));
    await assert.rejects(()=>lerCofre(other.userId));
    process.env.ORICSE_A1_PILOT_USER_ID=other.userId;
    assert.deepEqual(await statusCofre(other.userId),{cadastrado:false,validade:null,valido:false,detalhes:null});
    await gravarCofre(other.userId,b,false);
    assert.deepEqual(await lerCofre(other.userId),b);
    const arr=[...files.values()];assert.equal(arr.length,2);assert.notEqual(arr[0].name,arr[1].name);
    const anterior=arr[1].data;arr[1].data=arr[0].data;
    await assert.rejects(()=>lerCofre(other.userId));await assert.rejects(()=>statusCofre(other.userId));arr[1].data=anterior;
    await excluirCofre(other.userId);
    process.env.ORICSE_A1_PILOT_USER_ID=id.userId;
    assert.deepEqual(await lerCofre(id.userId),a);
    assert.equal(files.size,1);
    assert.deepEqual(await excluirCofreVencido(id.userId),{excluido:false});
    await assert.rejects(()=>excluirCofreVencido(other.userId));
    const entry=[...files.values()][0], saved=entry.data, now=Date.now;
    try{
      Date.now=()=>Date.parse(validadeTeste)+1;
      await assert.rejects(()=>lerCofre(id.userId));
      assert.deepEqual(await statusCofre(id.userId),{cadastrado:true,validade:validadeTeste,valido:false,detalhes:detalheCofre});
      const outer=JSON.parse(saved);
      outer.cifrado=(outer.cifrado[0]==="A"?"B":"A")+outer.cifrado.slice(1);
      entry.data=JSON.stringify(outer);
      await assert.rejects(()=>excluirCofreVencido(id.userId));await assert.rejects(()=>statusCofre(id.userId));
      assert.equal(files.size,1);
      entry.data=saved;
      assert.deepEqual(await excluirCofreVencido(id.userId),{excluido:true});
      assert.equal(files.size,0);
      assert.deepEqual(await excluirCofreVencido(id.userId),{excluido:false});
    }finally{Date.now=now;}
  }finally{globalThis.fetch=originalFetch;for(const k of flags){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k];}}
});
test("OAuth exclusivo do cofre rejeita falta de credencial, escopo amplo e redirecionamento",async()=>{
  const {tokenCofreA1,driveCofreA1}=await import("../src/lib/icp-brasil-drive-oauth.server.ts");
  const keys=["ORICSE_A1_DRIVE_CLIENT_ID","ORICSE_A1_DRIVE_CLIENT_SECRET","ORICSE_A1_DRIVE_REFRESH_TOKEN"];
  const old=Object.fromEntries(keys.map(k=>[k,process.env[k]])),original=globalThis.fetch;
  let calls=0;
  const scope="https://www.googleapis.com/auth/drive.appdata";
  try{
    for(const k of keys)delete process.env[k];
    globalThis.fetch=async()=>{calls++;throw Error("rede inesperada")};
    await assert.rejects(()=>tokenCofreA1());assert.equal(calls,0);
    for(const k of keys)process.env[k]="fixture";
    globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,"https://oauth2.googleapis.com/token");assert.equal(init.redirect,"error");return Response.json({access_token:"fixture",token_type:"Bearer",expires_in:3600,scope:"https://www.googleapis.com/auth/drive"})};
    await assert.rejects(()=>tokenCofreA1());assert.equal(calls,1);
    globalThis.fetch=async()=>Response.json({access_token:"fixture",token_type:"Bearer",expires_in:3600});
    await assert.rejects(()=>tokenCofreA1());
    globalThis.fetch=async()=>Response.json({access_token:"fixture",token_type:"Bearer",expires_in:3600,scope});
    assert.equal(await tokenCofreA1(),"fixture");
    globalThis.fetch=async()=>{throw Error("rede inesperada")};
    await assert.rejects(()=>driveCofreA1("fixture","https://example.org/drive/v3/files"));
  }finally{globalThis.fetch=original;for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}}
});

test("piloto online local: somente titular, cofre desativado e acesso restrito",async()=>{
  const {modoA1Piloto,assinaturaA1Disponivel}=await import("../src/lib/icp-brasil-confianca.server.ts");
  const keys=["ORICSE_A1_PILOT_USER_ID","ORICSE_A1_VAULT_ENABLED","ORICSE_A1_LOCAL_SIGNING_ENABLED","ORICSE_A1_SIGNING_ENABLED","ORICSE_A1_VAULT_KEY","ORICSE_A1_DRIVE_CLIENT_ID","ORICSE_A1_DRIVE_CLIENT_SECRET","ORICSE_A1_DRIVE_REFRESH_TOKEN"];
  const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  try{
    for(const k of keys)delete process.env[k];
    assert.equal(modoA1Piloto(id.userId),"restrito");
    process.env.ORICSE_A1_PILOT_USER_ID=id.userId;process.env.ORICSE_A1_LOCAL_SIGNING_ENABLED="true";
    assert.equal(modoA1Piloto(id.userId),"local");
    assert.equal(modoA1Piloto(other.userId),"restrito");
    assert.equal(assinaturaA1Disponivel(id.userId),false);
    await assert.rejects(()=>statusCofre(id.userId));
    process.env.ORICSE_A1_VAULT_ENABLED="true";process.env.ORICSE_A1_SIGNING_ENABLED="true";
    assert.equal(modoA1Piloto(id.userId),"local"); // config incompleta não interrompe piloto atual
    process.env.ORICSE_A1_VAULT_KEY=randomBytes(32).toString("base64");
    process.env.ORICSE_A1_DRIVE_CLIENT_ID="fixture";process.env.ORICSE_A1_DRIVE_CLIENT_SECRET="fixture";process.env.ORICSE_A1_DRIVE_REFRESH_TOKEN="fixture";
    assert.equal(modoA1Piloto(id.userId),"cofre"); assert.equal(modoA1Piloto(other.userId),"restrito");
    assert.equal(assinaturaA1Disponivel(id.userId),true);assert.equal(assinaturaA1Disponivel(other.userId),false);
    process.env.ORICSE_A1_VAULT_ENABLED="false";
    process.env.ORICSE_A1_LOCAL_SIGNING_ENABLED="false";
    assert.equal(modoA1Piloto(id.userId),"restrito");
  }finally{for(const k of keys){if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k]}}
});

test("cópia de verificação cifrada só abre com código e PDF exatos",async()=>{
  const pdf=Uint8Array.from(new TextEncoder().encode("%PDF-1.7 fixture"));
  const v=gerarVerificacaoA1(),u=gerarVerificacaoA1();
  const e=await cifrarPdfVerificacaoA1(pdf,v),envelope=bytesEnvelopeVerificacaoA1(e.cifrado,e.tamanho);
  assert.deepEqual(await abrirPdfVerificacaoA1(envelope,v,e.pdfSha256,e.tamanho),pdf);
  await assert.rejects(()=>abrirPdfVerificacaoA1(envelope,{id:v.id,codigo:u.codigo},e.pdfSha256,e.tamanho));
  await assert.rejects(()=>abrirPdfVerificacaoA1(envelope,{id:u.id,codigo:v.codigo},e.pdfSha256,e.tamanho));
  const adulterado=Uint8Array.from(envelope);adulterado[adulterado.length-1]^=1;
  await assert.rejects(()=>abrirPdfVerificacaoA1(adulterado,v,e.pdfSha256,e.tamanho));
  const agora=Date.now(),registro={id:v.id,categoria:"icp_verificacao",entidade_tipo:"profissional",visibilidade:"interno",
    mime_type:"application/octet-stream",tamanho_bytes:envelope.length,drive_file_id:"fixture",metadata:{origem:"icp_verificacao_v1",hashCodigo:e.hashCodigo,pdfSha256:e.pdfSha256,tamanhoOriginal:e.tamanho,prazoDias:v.prazoDias,expiraEm:new Date(agora+A1_VERIFICACAO_PRAZO_MS).toISOString()}};
  assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo,agora)).status,200);
  assert.equal((await autorizarConsultaA1(registro,v.id,u.codigo,agora)).status,401);
  assert.equal((await autorizarConsultaA1(registro,u.id,v.codigo,agora)).status,404);
  assert.equal((await autorizarConsultaA1({...registro,categoria:"receitas"},v.id,v.codigo,agora)).status,404);
  assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo,agora+A1_VERIFICACAO_PRAZO_MS)).status,404);
  assert.ok(!JSON.stringify(registro).includes(v.codigo));
  const dia=86400000;
  assert.equal(v.prazoDias,180);
  assert.equal(A1_VERIFICACAO_PRAZO_MS,180*dia);
  assert.equal(prazoVerificacaoA1(undefined),30);
  assert.equal(prazoVerificacaoA1(30),30);
  assert.equal(prazoVerificacaoA1(180),180);
  for(const invalido of [null,0,31,181,"180",360,Infinity])assert.equal(prazoVerificacaoA1(invalido),null);
  assert.equal((await autorizarConsultaA1(registro,v.id,v.codigo,agora+179*dia)).status,200);
  const legado={...registro,metadata:{...registro.metadata,expiraEm:new Date(agora+30*dia).toISOString()}};
  delete legado.metadata.prazoDias;
  assert.equal((await autorizarConsultaA1(legado,v.id,v.codigo,agora+29*dia)).status,200);
  assert.equal((await autorizarConsultaA1(legado,v.id,v.codigo,agora+30*dia)).status,404);
  assert.equal((await autorizarConsultaA1({...legado,metadata:{...legado.metadata,expiraEm:registro.metadata.expiraEm}},v.id,v.codigo,agora)).status,404);
  assert.equal((await autorizarConsultaA1({...registro,metadata:{...registro.metadata,prazoDias:181}},v.id,v.codigo,agora)).status,404);
  assert.equal((await autorizarConsultaA1({...registro,metadata:{...registro.metadata,expiraEm:new Date(agora+181*dia).toISOString()}},v.id,v.codigo,agora)).status,404);
});
test("A4 físico: área original e selo separados, independente de rotação e crop",()=>{
  const c={x:12,y:24,width:595,height:842},h=130;
  for(const rot of [0,90,180,270]){
    const g=geometriaPaginaA4(c,rot,h);
    assert.ok(Math.abs(Math.min(g.caixa.width,g.caixa.height)-A4_CURTO)<0.001);
    assert.ok(Math.abs(Math.max(g.caixa.width,g.caixa.height)-A4_LONGO)<0.001);
    assert.ok(g.area.x>=0&&g.area.y>=0&&g.area.x+g.area.width<=g.caixa.width+0.001&&g.area.y+g.area.height<=g.caixa.height+0.001);
    const [s,,,,tx,ty]=g.transformacao;
    assert.ok(c.x*s+tx>=g.area.x-0.001&&c.y*s+ty>=g.area.y-0.001);
    assert.ok((c.x+c.width)*s+tx<=g.area.x+g.area.width+0.001&&(c.y+c.height)*s+ty<=g.area.y+g.area.height+0.001);
    assert.ok(g.escala<=1);
    const [a,b,m,d,x,y]=g.matrizSelo;
    const xs=[x,a*g.larguraSelo+m*h+x],ys=[y,b*g.larguraSelo+d*h+y];
    const selo={x:Math.min(...xs),y:Math.min(...ys),w:Math.abs(xs[1]-xs[0]),h:Math.abs(ys[1]-ys[0])};
    assert.ok(selo.x>=MARGEM_A4-0.001&&selo.y>=MARGEM_A4-0.001);
    assert.ok(selo.x+selo.w<=g.caixa.width-MARGEM_A4+0.001&&selo.y+selo.h<=g.caixa.height-MARGEM_A4+0.001);
    const sobrepoe=selo.x<g.area.x+g.area.width&&selo.x+selo.w>g.area.x&&selo.y<g.area.y+g.area.height&&selo.y+selo.h>g.area.y;
    assert.equal(sobrepoe,false);
  }
  assert.throws(()=>geometriaPaginaA4(c,0,1000));
});

test("detalhes públicos são autenticados junto ao A1 e não incluem chave privada",async()=>{
 const detalhes={titular:"Pessoa fictícia",cpfFinal:"8909",crmv:"CRMV-MG 12345",emissor:"AC fictícia",organizacao:"Organização fictícia",pais:"BR",serial:"1234",inicio:new Date(Date.now()-86400000).toISOString(),fim:validadeTeste,fingerprintSha256:"A".repeat(64),algoritmoChave:"RSA",algoritmoCertificado:"SHA-256 com RSA",politicas:["2.16.76.1.2.1.1"]};
 const original=new Uint8Array([2,3,4,5]),envelope=await cifrarA1(original,senha,id.userId,validadeTeste,detalhes);
 assert.deepEqual(await abrirA1(envelope,senha,id.userId),original);
 await assert.rejects(()=>abrirA1({...envelope,detalhes:{...detalhes,emissor:"alterado"}},senha,id.userId));
 await assert.rejects(()=>abrirA1({...envelope,detalhes:undefined},senha,id.userId));
 assert.doesNotMatch(JSON.stringify(detalhes),/privateKey|privateKeyPem|senha/);
});
