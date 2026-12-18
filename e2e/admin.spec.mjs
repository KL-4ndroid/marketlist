import {test,expect} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
const admin='test-only-administrator-12345678901234567890',rid='a'.repeat(64);
const candidate=(id='a')=>Buffer.from(JSON.stringify({schemaVersion:'1.0.0',locale:'zh-TW',timezone:'Asia/Taipei',asOfDate:'2026-12-08',labels:{},coverage:{},events:[{id}]}));
test('management workspace login, file intake, review, controls and logout',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 let receipts=[],published=false,paused=false,cleaned=false,posts=0;
 const receipt={id:rid,mode:'manual',state:'pending_review',receivedAt:'2026-12-08T10:00:00+08:00',summary:{counts:{added:1,changed:0},held:[]}};
 // Use a real loopback HTTP gate instead of Playwright route header inspection:
 // WebKit's intercepted request headers may omit browser-managed cookies.
 const assets={'/admin/':['admin/index.html','text/html; charset=utf-8'],'/admin/admin.js':['admin/admin.js','text/javascript; charset=utf-8'],'/admin/operation-health.js':['admin/operation-health.js','text/javascript; charset=utf-8'],'/admin/advertising.js':['admin/advertising.js','text/javascript; charset=utf-8'],'/admin/banner-editor.js':['admin/banner-editor.js','text/javascript; charset=utf-8'],'/banner-config.js':['banner-config.js','text/javascript; charset=utf-8'],'/admin/admin.css':['admin/admin.css','text/css; charset=utf-8'],'/favicon.svg':['favicon.svg','image/svg+xml']};
 const server=createServer(async(req,res)=>{
  try{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(Object.hasOwn(assets,path)){
   const [file,type]=assets[path],headers={'Content-Type':type};
   if(path==='/admin/')headers['Set-Cookie']='test_deployment_session=verified; Path=/; HttpOnly; SameSite=Lax';
   res.writeHead(200,headers);res.end(await readFile(new URL('../public/'+file,import.meta.url)));return;
  }
  const reply=(json,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(json));};
  const readBody=async()=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);return JSON.parse(Buffer.concat(chunks).toString('utf8'));};
  if(!path.startsWith('/api/v1/'))return reply({error:'not_found'},404);
  if(!(req.headers.cookie||'').split(/;\s*/).includes('test_deployment_session=verified')){res.writeHead(403,{'Content-Type':'text/html'});res.end('Deployment authentication required');return;}
  if(req.headers.authorization!=='Bearer '+admin)return reply({error:'unauthorized'},401);
  if(path==='/api/v1/admin/status')return reply({asOfDate:'2026-12-08',version:published?'2':'1',epoch:published?'2':'1',controlRevision:paused?'1':'0',autoEnabled:true,autoPaused:paused,counts:{pending:receipts.filter(x=>x.state==='pending_review').length,stale:0},retention:{activeEvents:35,activeSessions:98,retiredMarkets:[],retiredSessions:[]},history:[],controlHistory:[],versions:[{id:'1',asOfDate:'2026-12-07',eventCount:35,current:!published},{id:'2',asOfDate:'2026-12-08',eventCount:35,current:published}]});
  if(path==='/api/v1/imports'&&req.method==='GET')return reply({items:receipts});
  if(path==='/api/v1/imports'&&req.method==='POST'){posts++;const body=await readBody();if(body.events[0].id==='reject')return reply({error:'不支援的資料格式'},400);receipts=[{...receipt}];return reply(receipt,201)}
  if(path.endsWith('/review'))return reply({id:rid,state:receipts[0].state,report:{held:[],applied:['a']},diff:{counts:{added:1,removed:0,changed:0,rechecked:0},changes:[{id:'a',name:'測試市集',kind:'added',fields:[]}]}});
  if(path.endsWith('/publish')){published=true;receipts[0].state='published';return reply({state:'published'})}
  if(path==='/api/v1/admin/pause'){paused=(await readBody()).paused;return reply({autoPaused:paused})}
  if(path==='/api/v1/admin/versions/compare')return reply({counts:{added:0,removed:1,changed:0,rechecked:0},changes:[]});
  if(path==='/api/v1/maintenance/receipts'){const apply=(await readBody()).apply;if(apply)cleaned=true;return reply({eligible:1,applied:apply})}
  return reply({error:'not_found'},404);
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
 await page.goto('http://127.0.0.1:'+server.address().port+'/admin/');await expect(page.getByRole('heading',{name:'管理權限驗證'})).toBeVisible();await expect(page.locator('#workspace')).toBeHidden();
 // Even the correct bearer must fail when the browser omits the deployment cookie.
 const denied=await page.evaluate(async key=>(await fetch('/api/v1/admin/status',{headers:{Authorization:'Bearer '+key},credentials:'omit'})).status,admin);
 expect(denied).toBe(403);
 await page.locator('#token').fill('incorrect-but-long-enough-1234567890123');await page.getByRole('button',{name:'驗證並進入管理中心'}).click();await expect(page.locator('#message')).toContainText('管理權限驗證失敗');
 await page.locator('#token').fill(admin);await page.getByRole('button',{name:'驗證並進入管理中心'}).click();
 await expect(page.locator('#workspace')).toBeVisible();await expect(page.locator('#token')).toHaveValue('');
 await expect(page.locator('#metrics')).toContainText('98');
 await page.locator('#file').setInputFiles({name:'research.json',mimeType:'application/json',buffer:Buffer.from('{"uploadReady":false}')});
 await expect(page.locator('#receiptResult')).toContainText('研究草稿');await page.locator('#uploadButton').click();await expect(page.locator('#receiptResult')).toContainText('未送出');expect(posts).toBe(0);
 await page.locator('#file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{broken')});await expect(page.locator('#receiptResult')).toContainText('無法解析');expect(posts).toBe(0);
 await page.locator('#file').setInputFiles({name:'server-reject.json',mimeType:'application/json',buffer:candidate('reject')});await page.locator('#uploadButton').click();
 await expect(page.locator('#receiptResult')).toContainText('不支援的資料格式');await expect(page.locator('#uploadButton')).toBeEnabled();expect(posts).toBe(1);
 await page.locator('#file').setInputFiles({name:'candidate.json',mimeType:'application/json',buffer:candidate()});await expect(page.locator('#receiptResult')).toContainText('基本格式檢查通過');await page.locator('#uploadButton').click();
 await expect(page.locator('#reviewDetail')).toBeVisible();await expect(page.locator('#diffList')).toContainText('測試市集');await expect(page.locator('#receiptResult')).toContainText('待審核');await expect(page.locator('#reviewTitle')).toBeFocused();expect(posts).toBe(2);
 await page.locator('#reviewReason').fill('核對測試來源');page.once('dialog',d=>d.accept());await page.locator('#publish').click();await expect(page.locator('#message')).toContainText('已發布');
 await page.locator('#controlReason').fill('暫停測試');page.once('dialog',d=>d.accept());await page.locator('#pause').click();await expect(page.locator('#autoStatus')).toContainText('已暫停');expect(paused).toBeTruthy();
 await page.locator('#compareVersion').click();await expect(page.locator('#versionComparison')).toBeVisible();
 await page.locator('#previewCleanup').click();await expect(page.locator('#cleanupResult')).toContainText('1 筆');page.once('dialog',d=>d.accept());await page.locator('#cleanup').click();await expect(page.locator('#message')).toContainText('已清理 1 筆');expect(cleaned).toBeTruthy();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 expect(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage}))).not.toContain(admin);
 await page.getByRole('button',{name:'離開管理'}).click();await expect(page.locator('#workspace')).toBeHidden();await expect(page.locator('#receipts')).toBeEmpty();await expect(page.locator('#token')).toHaveValue('');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('empty database initialization and isolated receipt inspection',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 let initialized=false,applied=0;
 const q={id:rid,mode:'automatic',state:'published',receivedAt:'2026-12-08T10:00:00+08:00',summary:{counts:{added:1,changed:0},held:[],quarantined:[{id:'suspect',reasons:['identity_changed']}]}};
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname,reply=(json,status=200)=>route.fulfill({status,json});
  if(req.headers().authorization!=='Bearer '+admin)return reply({error:'unauthorized'},401);
  if(path==='/api/v1/admin/status')return reply({initialized,bootstrapEnabled:!initialized,autoPolicy:'risk-v1',asOfDate:initialized?'2026-12-08':null,version:initialized?'1':null,epoch:initialized?'1':null,controlRevision:'0',autoEnabled:true,autoPaused:false,counts:{pending:0,stale:0},retention:{activeEvents:initialized?1:0,activeSessions:initialized?1:0,retiredMarkets:[],retiredSessions:[]},history:[],controlHistory:[],versions:[]});
  if(path==='/api/v1/imports')return reply({items:initialized?[q]:[]});
  if(path==='/api/v1/admin/bootstrap'){const d=req.postDataJSON();if(!d.confirmation)return reply({confirmation:'b'.repeat(64),asOfDate:'2026-12-08',activeEvents:1,activeSessions:1,applied:false});initialized=true;applied++;return reply({applied:true,version:'1'},201)}
  if(path.endsWith('/review'))return reply({id:rid,state:'published',report:{held:[],applied:['safe'],quarantined:q.summary.quarantined},diff:{counts:{added:1,removed:0,changed:0,rechecked:0},changes:[]}});
  return reply({error:'not_found'},404);
 });
 await page.goto('/admin/');await page.locator('#token').fill(admin);await page.getByRole('button',{name:'驗證並進入管理中心'}).click();
 await expect(page.locator('#bootstrapPanel')).toBeVisible();await expect(page.locator('#publication')).toContainText('尚未發布');
 await page.locator('#file').setInputFiles({name:'candidate.json',mimeType:'application/json',buffer:candidate()});await page.locator('#uploadButton').click();
 await expect(page.locator('#bootstrapPreview')).toContainText('尚未寫入');expect(applied).toBe(0);
 await page.locator('#bootstrapReason').fill('確認測試來源');page.once('dialog',d=>d.accept());await page.locator('#bootstrapApply').click();
 await expect(page.locator('#message')).toContainText('首次發布已確認');expect(applied).toBe(1);
 await expect(page.locator('#bootstrapPanel')).toBeHidden();
 await expect(page.locator('#operationStatus')).toContainText('隔離 1 筆');
 await page.locator('#filter').selectOption('quarantined');await page.getByRole('button',{name:'查看審核差異'}).click();
 await expect(page.locator('#conflicts')).toContainText('suspect');await expect(page.locator('#publish')).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
