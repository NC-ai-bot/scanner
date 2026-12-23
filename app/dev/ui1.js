const {chromium,devices}=require('playwright');(async()=>{const s=await require('./srv')('/home/claude/app2/www',8790);const b=await chromium.launch();const x=await b.newContext({...devices['Pixel 7'],acceptDownloads:true});const p=await x.newPage();p.on('console',m=>{if(m.type()==='error')console.log('c',m.text().slice(0,300))});p.on('pageerror',e=>console.log('ERR',e.stack.slice(0,400)));
const shot=n=>p.screenshot({path:`/home/claude/test/a-${n}.png`}),wait=()=>p.waitForFunction(()=>document.querySelector('#busy').hidden,null,{timeout:90000});
await p.goto('http://localhost:8790/');await p.waitForTimeout(600);await shot('home0');
for(const t of['files','tools','me']){await p.click(`[data-tab=${t}]`);await p.waitForTimeout(200);await shot(t);}
await p.click('[data-tab=home]');
// import one photo
await p.click('[data-go=any]');await p.waitForTimeout(150);await shot('sheet');let [fc]=await Promise.all([p.waitForEvent('filechooser'),p.click('#sheet [data-n="0"]')]);await fc.setFiles('/home/claude/real2/n10.jpg');await p.waitForTimeout(500);await wait();await p.waitForTimeout(500);await shot('crop');
await p.click('[data-a=ok]');await p.waitForTimeout(400);await wait();await p.waitForTimeout(2500);await shot('look');
await p.locator('.view').last().locator('[data-a=ok]').click();await p.waitForTimeout(900);await shot('doc');
await p.locator('.pg').first().click();await p.waitForTimeout(700);await shot('page');
await p.locator('.view').last().locator('[data-a=mark]').click();await p.waitForTimeout(700);const bx=await p.locator('.stage').last().boundingBox();await p.mouse.move(bx.x+100,bx.y+200);await p.mouse.down();for(let i=0;i<20;i++)await p.mouse.move(bx.x+100+i*8,bx.y+200+Math.sin(i/2)*20);await p.mouse.up();await p.click('[data-t=text]');await p.mouse.click(bx.x+150,bx.y+330);await p.waitForTimeout(300);await p.fill('#sheet textarea','訂正');await p.click('#sheet [data-ok]');await p.waitForTimeout(200);await p.click('[data-t=sign]');await p.waitForTimeout(400);const pd=await p.locator('.pad').boundingBox();await p.mouse.move(pd.x+60,pd.y+90);await p.mouse.down();for(let i=0;i<30;i++)await p.mouse.move(pd.x+60+i*7,pd.y+90+Math.sin(i)*30);await p.mouse.up();await shot('sign');await p.click('#sheet [data-ok]');await p.waitForTimeout(400);await shot('mark');
await p.locator('.view').last().locator('[data-a=ok]').click();await p.waitForTimeout(600);await wait();await p.waitForTimeout(500);await shot('page2');
await p.goBack();await p.waitForTimeout(400);await p.locator('.view').last().locator('[data-a=share]').click();await p.waitForTimeout(300);await shot('share');
const [dl]=await Promise.all([p.waitForEvent('download',{timeout:60000}),p.click('#sheet [data-n="0"]')]);await dl.saveAs('/home/claude/test/a.pdf');console.log('pdf',dl.suggestedFilename());
await p.goBack();await p.waitForTimeout(500);await shot('home1');await b.close();s.close();})().catch(e=>{console.log('FAIL',e.message.slice(0,600));process.exit(1)});
