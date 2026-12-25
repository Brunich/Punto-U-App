import {chromium} from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({channel:"msedge"});
try{
for (const [width,height] of [[390,844],[1366,768],[320,568]]){
 const page=await browser.newPage({viewport:{width,height}});
 const requests=[],errors=[];
 page.on("pageerror",err=>errors.push(err.message));
 page.on("request",req=>{if(req.url().includes("supabase.co"))requests.push(req.method())});
 page.setDefaultTimeout(4500);
 await page.goto(process.env.PU_TEST_URL||'http://127.0.0.1:5263/',{waitUntil:'domcontentloaded'});
 await page.getByText('Enviar código').waitFor();
 await page.waitForTimeout(650);


 assert.equal(await page.getByText('Enviar código').isEnabled(),true);
 await page.getByRole("textbox").fill('test@uanl.edu.mx.example.org');
 await page.getByText('Enviar código').click();
 await page.getByText('Usa tu correo @uanl.edu.mx.').waitFor();
 await page.locator('.lang').click();
 await page.getByText('Send code').waitFor();
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 await page.locator('.lang').click();
 await page.evaluate(()=>sessionStorage.setItem("pu.pendingEmail",JSON.stringify({email:"qa@uanl.edu.mx",sentAt:Date.now()})));
 await page.reload();
 const input=page.getByRole("textbox");
 await input.waitFor();
 await input.fill("123 456");
 assert.equal(await page.getByText("Confirmar código").isDisabled(),true);
 await input.fill("123456789");
 assert.equal(await page.getByText("Confirmar código").isDisabled(),true);
 await input.fill("0123 4567");
 assert.equal(await input.inputValue(),"01234567");
 assert.equal(await page.getByText("Confirmar código").isEnabled(),true);
 assert.equal(await page.getByText(/Reenviar código/).isDisabled(),true);
 await page.reload();
 await input.waitFor();
 assert.equal(await input.inputValue(),"");
 await page.getByText("Cambiar correo").click();
 assert.equal(await page.evaluate(()=>sessionStorage.getItem("pu.pendingEmail")),null);
 await input.fill("otro@uanl.edu.mx");
 assert.equal(await page.getByText("Enviar código").isEnabled(),true);
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 console.log("OK",width);
 await page.close();
}
} finally {await browser.close()}
