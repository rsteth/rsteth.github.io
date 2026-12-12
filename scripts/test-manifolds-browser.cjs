// Optional local Chromium acceptance smoke test. Requires Playwright and Chromium.
const {chromium}=require('playwright');
// Measure document coordinates because scroll anchoring can mask a jump on screen.
// Releasing the grasp deliberately reveals another bank of controls. Check each
// bank independently, including its first change after the switch.
function poseLayoutShifts() {
  const shifts = [];
  function bounds(root) {
    const next = root.nextElementSibling || root.parentElement.nextElementSibling;
    const parts = root.querySelectorAll('.scene canvas, .lora-drawing, .thread-stage, input[type=range], figcaption');
    return [root, ...parts, next].filter(el => el?.getClientRects().length).map(el => {
      const r = el.getBoundingClientRect();
      return [r.left + scrollX, r.top + scrollY, r.width, r.height];
    });
  }
  for (const panel of document.querySelectorAll('#sheet-figure, #lora-figure, .exhibit[id^="panel-"]')) {
    const reset = panel.querySelector('[data-reset]');
    function check(action, change) {
      const before = bounds(panel);
      change();
      const after = bounds(panel);
      const index = before.findIndex((box, i) => box.some((v, j) => v !== after[i]?.[j]));
      if (index !== -1 || before.length !== after.length) {
        shifts.push({panel: panel.id, action, index, before:before[index], after:after[index]});
      }
    }
    function sweep() {
      for (const slider of panel.querySelectorAll('input[type=range]:enabled')) {
        if (!slider.getClientRects().length) continue;
        for (const value of [slider.min, 0, slider.max, slider.value]) {
          check(slider.id + ' = ' + value, () => {
            slider.value = value;
            slider.dispatchEvent(new Event('input', {bubbles:true}));
          });
        }
      }
    }
    sweep();
    reset?.click();
    if (panel.id === 'panel-1') {
      panel.querySelector('.toolbar button').click();
      sweep();
      reset.click();
    }
    if (panel.id === 'panel-3') {
      for (const button of panel.querySelectorAll('.handoff-examples button')) {
        check(button.textContent, () => button.click());
      }
      sweep();
      check('reset', () => reset.click());
    }
  }
  return shifts;
}

const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const dir=process.env.MANIFOLDS_SCREENSHOTS||'/tmp/manifolds-qa';fs.mkdirSync(dir,{recursive:true});const base=process.env.MANIFOLDS_URL||'http://127.0.0.1:8765/learning-machines/manifolds/';const errors=[];
for(const width of [320,375,768,1440]){const page=await browser.newPage({viewport:{width,height:900}});page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.goto(base);await page.waitForSelector('#skill-1');await page.waitForTimeout(100);assert.equal(await page.locator('.scene canvas:visible').count(),4);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);assert.ok(await page.locator('#panel-2 canvas.terrain-figure').isVisible());assert.ok(await page.locator('#sheet-figure canvas').isVisible());await page.screenshot({path:`${dir}/full-${width}.png`,fullPage:true});if(width===1440){
 const before=await page.locator('[data-vector="0"]').innerText();await page.locator('#joint-0').focus();await page.keyboard.press('ArrowRight');assert.notEqual(await page.locator('[data-vector="0"]').innerText(),before);for(let i=0;i<14;i++){await page.locator('#joint-'+i).evaluate(el=>{el.value=+el.value+.5;el.dispatchEvent(new Event('input',{bubbles:true}));});}assert.ok(!(await page.locator('[data-status="0"]').innerText()).includes('NaN'));
 await page.getByRole('button',{name:'Try unreachable target'}).click();assert.match(await page.locator('[data-status="1"]').innerText(),/not accepted/);await page.locator('[data-reset="1"]').click();assert.match(await page.locator('[data-status="1"]').innerText(),/Grasp held/);await page.getByRole('button',{name:'Release grasp',exact:true}).click();assert.equal(await page.locator('[id^="released-"]:visible').count(),14);assert.ok(await page.getByRole('button',{name:'Try unreachable target'}).isDisabled());const releasedStatus=await page.locator('[data-status="1"]').innerText(),releasedBallY=await page.locator('#grasp-1').inputValue();await page.getByRole('button',{name:'Try unreachable target'}).dispatchEvent('click');assert.equal(await page.locator('[data-status="1"]').innerText(),releasedStatus);assert.equal(await page.locator('#grasp-1').inputValue(),releasedBallY);await page.getByRole('button',{name:'Reset to canonical grasp'}).click();assert.ok(await page.getByRole('button',{name:'Try unreachable target'}).isEnabled());
 await page.locator('#grasp-2').evaluate(el=>{el.value=1.25;el.dispatchEvent(new Event('input',{bubbles:true}));});assert.match(await page.locator('[data-status="1"]').innerText(),/Grasp held/);
 const fieldBefore=await page.locator('[data-status="2"]').innerText();await page.locator('#cost-field').selectOption('jointLimit');assert.notEqual(await page.locator('[data-status="2"]').innerText(),fieldBefore);await page.locator('#goal-y').focus();await page.keyboard.press('ArrowLeft');
 {const before=await page.locator('#goal-y').inputValue()+','+await page.locator('#goal-z').inputValue(),box=await page.locator('#panel-2 canvas.terrain-figure').boundingBox();await page.mouse.click(box.x+box.width*.38,box.y+box.height*.62);assert.notEqual(await page.locator('#goal-y').inputValue()+','+await page.locator('#goal-z').inputValue(),before,'clicking the ground moves the goal');}
 }
 // The detail has the same magnification at every viewport width and for both poses.
 const familiar=page.getByRole('button',{name:'Reconstruct a familiar movement',exact:true});
 const outside=page.getByRole('button',{name:'Try an unfamiliar movement',exact:true});
 const gap=page.locator('#panel-3 .ball-comparison'),status=page.locator('[data-status="3"]');
 async function checkDetail(){
   assert.ok(await gap.isVisible());
   const scene=await page.locator('#panel-3 .scene canvas').boundingBox();
   // Measure the ball itself, excluding the outline included in Playwright's boundingBox.
   const diameter=await gap.locator('svg > circle').first().evaluate(el=>el.getBoundingClientRect().width);
   const magnification=(diameter/.22)/(scene.width/480*200);
   assert.ok(Math.abs(magnification-3)<.01,'comparison scale at '+width);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'comparison overflow at '+width);
 }
 await page.locator('#skill-mode').selectOption('pca');
 assert.match(await status.innerText(),/after projection onto the grasp/);
 assert.equal(await gap.isVisible(),false);
 await familiar.click();
 await checkDetail();
 assert.equal(await familiar.getAttribute('aria-pressed'),'true');
 assert.match(await gap.innerText(),/2\.1 mm/);
 assert.match(await status.innerText(),/2\.1 mm apart.*Held-out handoff/);
 await outside.click();
 await checkDetail();
 assert.equal(await familiar.getAttribute('aria-pressed'),'false');
 assert.equal(await outside.getAttribute('aria-pressed'),'true');
 assert.match(await gap.innerText(),/10\.6 cm/);
 assert.match(await status.innerText(),/10\.6 cm apart.*Sideways reach/);
 const shown=await page.locator('[data-vector="3"]').innerText();
 await outside.click();
 assert.equal(await outside.getAttribute('aria-pressed'),'false');
 assert.equal(await gap.isVisible(),false);
 assert.doesNotMatch(await status.innerText(),/Ball centres/);
 assert.notEqual(await page.locator('[data-vector="3"]').innerText(),shown);
 await familiar.click();
 await page.locator('#skill-1').press('ArrowRight');
 assert.equal(await gap.isVisible(),false);
 await outside.click();
 await page.locator('[data-reset="3"]').click();
 assert.equal(await gap.isVisible(),false);
 if(width===1440){
 for(let i=0;i<4;i++)await page.locator('#panel-'+i).screenshot({path:`${dir}/panel-${i}-desktop.png`});
 // All controls remain operable after per-panel reset, with separate state.
 for(let i=0;i<4;i++)await page.locator('[data-reset="'+i+'"]').click();assert.equal(await page.locator('#skill-mode').inputValue(),'task');}
 if(width===375){for(let i=0;i<4;i++)await page.locator('#panel-'+i).screenshot({path:`${dir}/panel-${i}-mobile.png`});}
 await page.evaluate(() => document.fonts.ready.then(() => true));
 assert.deepEqual(await page.evaluate(poseLayoutShifts), [], 'a pose shifted the page at '+width+'px');
 await page.close();}
const reduced=await browser.newPage({reducedMotion:'reduce',viewport:{width:375,height:900}});await reduced.goto(base);await reduced.waitForSelector('#skill-1');assert.ok(await reduced.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches));assert.equal(await reduced.locator('.scene canvas:visible').count(),4);await reduced.screenshot({path:`${dir}/reduced-motion.png`,fullPage:true});await reduced.close();
const nojs=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:900}});await nojs.goto(base);assert.equal(await nojs.locator('.static-rig:visible').count(),4);assert.equal(await nojs.locator('.static-caption:visible').count(),4);assert.ok((await nojs.locator('[data-static-caption="2"]').innerText()).includes('forward y'));assert.ok(await nojs.locator('.static-caption').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=13));assert.ok(await nojs.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await nojs.screenshot({path:`dir/nojs.png`.replace('dir',dir),fullPage:true});await nojs.close();await browser.close();assert.deepEqual(errors,[]);console.log('PASS: Chromium widths 320/375/768/1440, no overflow or pose-dependent layout shifts, 14 FK sliders, eight grasp controls/unreachable/release/reset, map fields/goals, PCA/holdout/outside family, keyboard, independent resets, no-JS fallbacks; captures '+dir);})().catch(e=>{console.error(e);process.exitCode=1;});
