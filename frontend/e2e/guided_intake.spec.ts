import {test,expect} from "@playwright/test";

for(const size of [{width:360,height:800},{width:1440,height:900}]){
 test("guided founder intake: "+size.width+"px",async({page},info)=>{
   const errors:string[]=[],requests:string[]=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/api/**",r=>{requests.push(r.request().url());return r.abort();});
   await page.setViewportSize(size);await page.goto("/");
   const by=(k:string)=>page.getByTestId(k),local=(k:string)=>by("local-founder-"+k);
   await by("start-select-te").click();await by("audience-adult").click();
   await expect(local("mode-discover")).toBeInViewport();
   await expect(local("mode-operate")).toBeInViewport();
   await page.screenshot({path:info.outputPath("intent.png")});
   await local("mode-critique").click();await local("offer").fill("Paper bag repair");
   await expect(local("quantity")).toHaveCount(0);await expect(local("review-offer")).toHaveCount(0);
   await local("step-next").click();await expect(local("quantity")).toBeVisible();await local("quantity").fill("3");
   await local("step-next").click();await expect(local("review-offer")).toBeVisible();await local("step-back").click();
   await expect(local("quantity")).toHaveValue("3");await expect(local("offer")).toHaveCount(0);
   await page.evaluate(()=>document.fonts.ready);
   const nav=await page.locator(".trial-progress").boundingBox(),panel=await page.locator(".trial-step").boundingBox();
   expect(nav).not.toBeNull();expect(panel).not.toBeNull();
   if(size.width===360)expect(nav!.y+nav!.height).toBeLessThanOrEqual(panel!.y+1);
   else expect(nav!.x+nav!.width).toBeLessThanOrEqual(panel!.x+1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   await page.screenshot({path:info.outputPath("quantity.png")});
   await local("amounts-visibility").click();await expect(local("quantity")).toHaveCount(0);
   await expect(page.getByText("Paper bag repair")).toHaveCount(0);expect(errors).toEqual([]);expect(requests).toEqual([]);
 });
}
