import {chromium} from 'playwright'
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox','--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:740,height:420}})
await page.goto('file://'+process.cwd()+'/index.html')
await page.getByText('Wide',{exact:true}).click()
await page.waitForTimeout(3000)
await page.click('#pause')
await page.screenshot({path:'/tmp/side.png'})
await browser.close()
