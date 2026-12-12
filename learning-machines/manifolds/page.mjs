import * as M from './mechanics.mjs';
import {FIXTURES as F} from './fixtures.mjs';
import {paintRobot} from './visuals.mjs';
import {formatSliderValue} from './format.mjs';
import {sameRoute} from './routes.mjs';
import {threadData,threadFigure} from './threads.mjs';
import {terrainMesh,terrainFigure} from './terrain.mjs';
import {sheetFigure} from './sheet.mjs';
import {nestFigure} from './nest.mjs';
import {loraFigure} from './lora.mjs';
import {showNumbers,fixed} from './numbers.mjs';
const $=(s,p=document)=>p.querySelector(s),rad=Math.PI/180,deg=x=>x/rad,fmt=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):'not available';
const panels=[0,1,2,3].map(i=>{const root=$('#panel-'+i);return {root,controls:$('[data-controls]',root),status:$('[data-status]',root),vector:$('[data-vector]',root),canvas:$('canvas',root),q:[...F.canonical.q],ball:structuredClone(M.RIG.canonicalBallPose)};});
// Every panel writes its pose out as numbers beside the robot.
// The free-arms panel (p.boxed) has a labelled box of the fourteen joint angles, and under it the same angles written as the vector q.
// The others show the formula that produces q from a few numbers (p.fewer), and under it q written out again as q = […].
function draw(p,options={}){paintRobot(p.canvas,M.forwardKinematics(p.q),p.ball,options);const angles=p.q.map(x=>fixed(deg(x),1)),formula=p.fewer?.()??null,q={symbol:'q',columns:7,values:angles};
 showNumbers(p.vector,p.boxed?[{caption:'joint angles in degrees · 14 numbers',rows:[['left arm',angles.slice(0,7)],['right arm',angles.slice(7)]]},q]:[formula,q]);}
// Robot on the left, its numbers on the right (stacked on narrow screens).
function besideScene(p){const row=document.createElement('div'),scene=$('.scene',p.root);row.className='pose-row';scene.before(row);row.append(scene,p.vector);p.vector.classList.add('numbers');}
function slider(parent,id,label,min,max,step,value,fn,unit=''){
 const wrap=document.createElement('div');wrap.className='control';wrap.innerHTML=`<label for="${id}">${label}<output for="${id}"></output></label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;parent.append(wrap);const input=$('input',wrap),out=$('output',wrap);const update=()=>out.textContent=formatSliderValue(+input.value,step,unit);input.addEventListener('input',()=>{update();fn(+input.value);});update();return {input,set(v){input.value=v;update();}};
}
// Robot beside its figure: lead controls above, the pair in one row (stacked on narrow screens), everything else below.
function sideBySide(p){const top=document.createElement('div'),duo=document.createElement('div'),side=document.createElement('div'),scene=$('.scene',p.root);top.className='controls lead-controls';duo.className='duo';side.className='duo-side';scene.before(top,duo);duo.append(scene,side);duo.after(p.vector);p.vector.classList.add('numbers');return {top,side};}
function toolbar(parent){const t=document.createElement('div');t.className='toolbar';parent.append(t);return t;}
function button(parent,text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);parent.append(b);return b;}
function select(parent,id,label,options,fn){const lab=document.createElement('label');lab.htmlFor=id;lab.textContent=label;const s=document.createElement('select');s.id=id;options.forEach(([v,t])=>s.add(new Option(t,v)));parent.append(lab,s);s.addEventListener('change',()=>fn(s.value));return s;}
function jointControls(p,prefix,onChange){const groups=['Left arm · 7 joints','Right arm · 7 joints'].map(label=>{const fieldset=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=label;fieldset.append(legend);p.controls.append(fieldset);return fieldset;});return Array.from({length:14},(_,i)=>slider(groups[Math.floor(i/7)],`${prefix}-${i}`,`${i<7?'Left':'Right'} ${M.RIG.jointNames[i%7]}`,deg(M.RIG.limits[i%7][0]),deg(M.RIG.limits[i%7][1]),.1,deg(p.q[i]),v=>{p.q[i]=v*rad;onChange();},'°'));}
function setupFree(){const p=panels[0];besideScene(p);p.q=[...M.RIG.initialQ];
 p.boxed=true;
 const update=()=>{draw(p);p.status.textContent='';};const controls=jointControls(p,'joint',update);const reset=()=>{p.q=[...M.RIG.initialQ];controls.forEach((s,i)=>s.set(deg(p.q[i])));update();};$('[data-reset]',p.root).onclick=reset;reset();}
// One invisible sizing copy reserves the longest feedback in the same font
// and column as the live message. No pose or resize handler measures the DOM.
function reserveText(node, longest) {
  node.dataset.reserve = longest;
  const live = document.createElement('span');
  node.replaceChildren(live);
  return live;
}
function setupGrasp(){const p=panels[1],t=toolbar(p.controls);let locked=true;let values=[0,.43,1.2,0,0,0,0,0];const free=document.createElement('div');free.className='controls';free.hidden=true;p.controls.after(free);besideScene(p);const proxy={...p,controls:free};
 // While the grasp holds, eight numbers produce the fourteen: six for the ball's pose and one elbow preference per arm.
 // Written as q = g(…): the fourteen joint angles are produced from these eight by the grasp solver.
 p.fewer=()=>locked?{symbol:'q',fn:'g',heads:['x','y','z','roll','pitch','yaw','L elbow','R elbow'],values:values.map((v,i)=>fixed(v,i<3?3:0))}:null;
 const discontinuity='discontinuous joint change; reset to the canonical example before trying a smaller movement';
 const rejected=reason=>`Target not accepted: ${reason}. The last valid pose is kept, and the dashed ball marks the requested target.`;
 p.status=reserveText(p.status,rejected(discontinuity));
 const freeControls=jointControls(proxy,'released',()=>{p.q=[...proxy.q];draw(p);p.status.textContent='Released: independent joint control. The ball stays where it was; no rigid grasp is enforced.';});
 const mode=button(t,'Release grasp',()=>{locked=!locked;mode.textContent=locked?'Release grasp':'Reset to canonical grasp';free.hidden=locked;unreachable.disabled=!locked;controls.forEach(s=>s.input.disabled=!locked);if(locked)reset();else {proxy.q=[...p.q];freeControls.forEach((s,i)=>s.set(deg(p.q[i])));draw(p);p.status.textContent='Released: fourteen independent joints below. Ball no longer attached. Reset to canonical grasp loads a known valid example; it does not simulate a grasping transition.';}});
 const update=()=>{if(!locked)return;const target=M.poseFromCoordinates(...values.slice(0,3),...values.slice(3,6).map(x=>x*rad));const result=M.solveGrasp({ballPose:target,leftPosture:values[6]*rad,rightPosture:values[7]*rad,initialQ:p.q});if(result.ok&&!result.discontinuous){p.q=result.q;p.ball=target;p.status.textContent='Grasp held. These eight numbers set all fourteen joint angles.';draw(p);}else {p.status.textContent=rejected(result.discontinuous?discontinuity:result.reason);draw(p,{ghost:target});}};
 const specs=[['Ball x',-.3,.3,.005,' m'],['Ball forward y',.2,.85,.005,' m'],['Ball height z',.85,1.55,.005,' m'],['Ball roll',-35,35,1,'°'],['Ball pitch',-35,35,1,'°'],['Ball yaw',-35,35,1,'°'],['Left elbow preference',-30,30,1,'°'],['Right elbow preference',-30,30,1,'°']];const controls=specs.map(([name,min,max,step,unit],i)=>slider(p.controls,'grasp-'+i,name,min,max,step,values[i],v=>{values[i]=v;update();},unit));
 const unreachable=button(t,'Try unreachable target',()=>{if(!locked)return;values[1]=.85;controls[1].set(.85);update();});
 function reset(){locked=true;free.hidden=true;unreachable.disabled=false;mode.textContent='Release grasp';values=[0,.43,1.2,0,0,0,0,0];p.q=[...F.canonical.q];p.ball=structuredClone(M.RIG.canonicalBallPose);controls.forEach((s,i)=>{s.set(values[i]);s.input.disabled=false;});update();}
 $('[data-reset]',p.root).onclick=reset;reset();}
function setupLandscape(){const p=panels[2],grid=F.landscape,{top,side}=sideBySide(p);const t=toolbar(top);let field='torque';const fields={torque:['Ball-load torque estimate','N·m'],jointLimit:['Joint-limit proximity','normalized index'],clearanceCost:['Clearance penalty','normalized index']};let start=grid.start;let goal=start;let inspect=null;
 // The same solver and the same eight inputs as the grasp panel. The slice holds six of them still (shown muted) and varies two.
 p.fewer=()=>({symbol:'q',fn:'g',heads:['x','y','z','roll','pitch','yaw','L elbow','R elbow'],quiet:[0,3,4,5,6,7],values:[grid.slice.x,p.ball.position[1],p.ball.position[2],grid.slice.roll,grid.slice.pitch,grid.slice.yaw,grid.slice.leftPosture,grid.slice.rightPosture].map((v,i)=>fixed(v,i<3?3:0))});
 const selector=select(t,'cost-field','Cost field',Object.entries(fields).map(([key,[label]])=>[key,label]),v=>{field=v;update();});
 // The field drawn as ground. Pointing at a route shows the robot at that step; clicking valid ground moves the goal.
 const figure=terrainFigure({onGoal:cell=>{goal=cell;y.set(cell%grid.width);z.set(Math.floor(cell/grid.width));update();},onInspect:cell=>{inspect=cell;show();}});side.append(figure.stage);
 const y=slider(p.controls,'goal-y','Goal forward-grid column',0,grid.width-1,1,start%grid.width,v=>{goal=Math.floor(goal/grid.width)*grid.width+v;update();});const z=slider(p.controls,'goal-z','Goal height-grid row',0,grid.height-1,1,Math.floor(start/grid.width),v=>{goal=v*grid.width+goal%grid.width;update();});
 const legend=document.createElement('p');legend.className='map-legend';legend.textContent='S = start · G = goal · dashed = shortest route · solid = cheapest route. Point at a route to see the robot at that step; click the ground to move the goal.';
 const explain=document.createElement('details');explain.className='field-notes';explain.innerHTML='<summary>How the costs and routes are calculated</summary><p class="small">The slice varies the ball’s forward distance and height; its sideways position, its orientation and both elbow preferences are fixed. Torque is quasistatic JᵀF with the ball’s weight split equally between the hands, and leaves out arm weight, contact moments and dynamics. The limit index is the largest normalized distance of any joint from the centre of its range. The clearance penalty is 1/(1 + clearance/0.05 m), using capsule stand-ins for the arms and torso. A route moves between neighbouring samples in four directions. The shortest route counts only metres; the cheapest counts metres × (1 + 4 × mean field / largest valid field).</p>';p.controls.append(legend,explain);
 const invalidGoal='no valid pose, so the last valid robot is shown';
 const goalText=(name,value,min,max)=>`${name} at the goal: ${value}. Across the slice it runs from ${min} to ${max}.\n`;
 const routeText=(shortM,shortCost,cheapM,cheapCost,same)=>`Shortest route: ${shortM} m, cost ${shortCost}. Cheapest route: ${cheapM} m, cost ${cheapCost}.${same?' Both planners found the same route.':''}`;
 p.status=reserveText(p.status,goalText(fields.torque[0],invalidGoal,'0.000','00.000')+routeText('0.000','0.000','0.000','0.000',true));
 function routeCost(path){const max=Math.max(...grid.cells.filter(c=>c.valid).map(c=>c.costs[field]));return path.slice(1).reduce((s,v,i)=>{const a=grid.cells[path[i]],b=grid.cells[v];return s+Math.hypot(...a.ballPose.position.map((n,j)=>n-b.ballPose.position[j]))*(1+4*(a.costs[field]+b.costs[field])/(2*max));},0);}
 // The robot stands at the goal, or at the step of a route being pointed at.
 function show(){const cell=grid.cells[inspect??goal];if(cell.valid){p.q=cell.q;p.ball=cell.ballPose;draw(p);}else draw(p,{ghost:cell.ballPose});}
 function update(){const mesh=terrainMesh(grid,field),unit=fields[field][1];
 const shortest=M.planGridPath(grid,start,goal,{field,shortest:true}),optimal=M.planGridPath(grid,start,goal,{field,weight:4});
 figure.set({mesh,start,goal,routes:[[shortest,true],[optimal,false]].filter(([route])=>route.ok).map(([route,dashed])=>({path:route.path,dashed})),labels:[`ball forward ${fmt(grid.axes.y[0])} to ${fmt(grid.axes.y.at(-1))} m`,`ball height ${fmt(grid.axes.z[0])} to ${fmt(grid.axes.z.at(-1))} m`]});
 inspect=null;show();const cell=grid.cells[goal];
 p.status.textContent=goalText(fields[field][0],cell.valid?fmt(cell.costs[field],3)+' '+unit:invalidGoal,fmt(mesh.min,3),fmt(mesh.max,3))+(optimal.ok?routeText(fmt(shortest.distanceM,3),fmt(routeCost(shortest.path),3),fmt(optimal.distanceM,3),fmt(optimal.cost,3),sameRoute(shortest,optimal)):`No route to this goal: ${optimal.reason}.`);}
 function reset(){field='torque';selector.value=field;goal=grid.goal;y.set(goal%grid.width);z.set(Math.floor(goal/grid.width));figure.reset();update();}
 $('[data-reset]',p.root).onclick=reset;reset();}
const separationText=distance=>'Ball centres ' + distance + ' apart after correcting the grip. ';
// The drawing is a side view with the line between centres drawn horizontally. Use the
// full 3D separation, independent of foreshortening in the robot's camera.
function ballComparison(scene) {
  const detail = document.createElement('div');
  detail.className = 'ball-comparison';
  detail.hidden = true;
  detail.setAttribute('aria-hidden', 'true'); // The live status reports the same measurement.
  scene.append(detail);
  return (original, rebuilt) => {
    detail.hidden = !original || !rebuilt;
    if (detail.hidden) return '';
    const metres = Math.hypot(...original.position.map((v, i) => v - rebuilt.position[i]));
    const distance = metres < .01 ? fmt(metres * 1000, 1) + ' mm' : fmt(metres * 100, 1) + ' cm';
    // At 3 times the robot's 200 drawing units per metre both examples fit.
    // The original stays in place as the dashed reconstruction moves away.
    const zoom = 3, scale = 200 * zoom, radius = M.RIG.ballRadius * scale;
    detail.innerHTML = `<span class="detail-title">Ball centres<span>${zoom}×</span></span>
      <strong>${distance} <small>apart</small></strong>
      <svg viewBox="0 0 204 144" aria-hidden="true">
        <circle cx="71" cy="72" r="${radius}" fill="var(--hybrid)" fill-opacity=".36" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="71" cy="72" r="2.8" fill="currentColor"/>
        <g transform="translate(${metres * scale} 0)" fill="none" stroke="var(--accent)" stroke-width="2">
          <circle cx="71" cy="72" r="${radius}" stroke-dasharray="6 5"/>
          <circle cx="71" cy="72" r="5"/>
        </g>
      </svg>
      <span class="original">Original</span><span class="rebuilt">Rebuilt</span>`;
    return separationText(distance);
  };
}
function setupSkill(){const p=panels[3],{top,side}=sideBySide(p),t=toolbar(top);let mode='task',values=[0,0],target=null;const pca=F.pca;
 const compare=ballComparison(p.canvas.parentElement);
 // The designed decoder hands Reach and Present to the solver and is exact;
 // the fitted one is approximate.
 p.fewer=()=>mode==='task'?{symbol:'q',fn:'f',heads:['Reach','Present'],values:values.map(v=>fixed(v,3))}:{symbol:'q',relation:'≈',fn:'f',heads:['PC1','PC2'],values:values.map(v=>fixed(v,3))};const scores=F.scores;const ranges=[0,1].map(i=>{const all=F.demonstrations.train.map(s=>M.encodePCA(s.q,pca)[i]);return [Math.min(...all),Math.max(...all)];});
 const selector=select(t,'skill-mode','Controller',[['task','Hand-designed task coordinates'],['pca','Fitted PCA coordinates']],v=>{mode=v;target=null;values=[0,0];configure();update();});
 const figure=threadFigure(threadData(F,M),{onPick:({sample,hold,outside})=>{if(outside){inspect(F.outsideSkill);return;}mode='pca';selector.value=mode;target=hold?sample:null;values=M.encodePCA(sample.q,pca);configure();update();}});side.append(figure.stage,figure.views);
 const holder=document.createElement('div'),notes=document.createElement('div');holder.className='skill-controls';notes.className='thread-notes';notes.append(figure.readout,figure.legend);p.controls.append(holder,notes);let controls=[];
 // Inspecting an example shows that pose itself on the robot, with a dashed ball where its two fitted coordinates would put the ball instead.
 // Pressing the same button again goes back to the controller and values in use before.
 let before=null;
 function inspect(example){if(target===example){mode=before?.mode??'task';values=[...(before?.values??[0,0])];target=null;before=null;selector.value=mode;p.q=[...F.canonical.q];configure();update();return;}
  if(!target)before={mode,values:[...values]};mode='pca';selector.value=mode;target=example;values=M.encodePCA(example.q,pca);configure();update();}
 const examples=document.createElement('div');
 examples.className='handoff-examples';t.append(examples);
 const demo=button(examples,'Reconstruct a familiar movement',()=>inspect(F.demonstrations.holdout[0]));
 const out=button(examples,'Try an unfamiliar movement',()=>inspect(F.outsideSkill));
 const trails=[];for(const group of [...new Set(F.demonstrations.train.map(s=>s.trajectory))].slice(0,5))trails.push(F.demonstrations.train.filter(s=>s.trajectory===group).map(s=>s.ballPose.position));
 function configure(){holder.replaceChildren();controls=[0,1].map(i=>{const range=mode==='task'?[-1,1]:[Math.min(ranges[i][0],values[i]),Math.max(ranges[i][1],values[i])];const control=slider(holder,'skill-'+i,mode==='task'?['Reach','Present'][i]:['PC1','PC2'][i],range[0],range[1],.001,values[i],v=>{values[i]=v;target=null;update();});const bounds=document.createElement('p');bounds.className='small skill-range';bounds.textContent=mode==='task'?`Designed range: ${fmt(range[0],3)} to ${fmt(range[1],3)}.`:`Score range: ${fmt(range[0],3)} to ${fmt(range[1],3)}. Training range: ${fmt(ranges[i][0],3)} to ${fmt(ranges[i][1],3)}.`;control.input.parentElement.append(bounds);return control;});}
 const rms=(q,a)=>Math.sqrt(q.reduce((s,v,i)=>s+(v-a[i])**2,0)/14)/rad;
 const fitted=`PCA fitted to ${F.demonstrations.train.length} synthetic poses. Two components explain ${fmt(scores.holdout.explainedVariance*100,3)}% of their variance. Held-out poses come back within ${fmt(scores.holdout.rmsDeg,3)}° RMS per joint, ${fmt(scores.holdoutProjected.rmsDeg,3)}° after projection onto the grasp.`;
 const exampleText=(kind,before,after)=>`${kind}. The robot shows the original pose and the dashed ball shows the reconstruction. Press the same button again to go back.\nThis pose has ${before}° RMS error per joint before the grip correction and ${after}° after it.`;
 const summary=message=>message?message+'\n'+fitted:fitted;
 p.status=reserveText(p.status,summary(separationText('00.0 mm')+exampleText('Held-out handoff','0.000','0.000')));
 function update(){
  let report='', comparison=null;
  if(mode==='task'){
   const args=M.encodeTaskCoordinates(...values),result=M.solveGrasp({...args,initialQ:p.q});
   if(result.ok){
    p.q=result.q;p.ball=args.ballPose;draw(p,{trails});
    report='Reach and Present are hand-designed. The fourteen joints are solved with IK, not learned from data.';
   }else{
    draw(p,{ghost:args.ballPose,trails});
    report='Task target not accepted: '+result.reason+'. Last valid pose retained.';
   }
  }else{
   const raw=M.decodePCA(values,pca),projection=M.projectDecodedConfiguration(raw);
   if(target){
    p.q=[...target.q];p.ball=target.ballPose;
    comparison=projection.ok?projection.ballPose:null;
    draw(p,{trails,ghost:comparison});
   }else if(projection.ok){
    p.q=projection.q;p.ball=projection.ballPose;draw(p,{trails});
   }else{
    draw(p,{trails,ghost:M.ballPoseFromConfiguration(raw)});
   }
   if(!projection.ok)report=target?'The grip could not be restored. Only the original pose is shown.':'Projection failed. The last valid pose is retained and the dashed ball is the invalid decoded target.';
   if(target&&projection.ok){
    const kind=target===F.outsideSkill?'Sideways reach':'Held-out handoff';
    report=exampleText(kind,fmt(rms(raw,target.q),3),fmt(rms(projection.q,target.q),3));
   }
  }
  p.status.textContent=summary(compare(target?.ballPose,comparison)+report);
  figure.setPose(p.q,mode==='task');
  demo.setAttribute('aria-pressed',String(target===F.demonstrations.holdout[0]));
  out.setAttribute('aria-pressed',String(target===F.outsideSkill));
 }
 function reset(){mode='task';selector.value=mode;target=null;before=null;values=[0,0];p.q=[...F.canonical.q];configure();figure.reset();update();}
 $('[data-reset]',p.root).onclick=reset;reset();}
[setupFree,setupGrasp,setupLandscape,setupSkill].forEach((setup,i)=>{const p=panels[i];try{setup();p.canvas.hidden=false;$('.static-rig',p.root).hidden=true;$('.static-caption',p.root).hidden=true;$('[data-reset]',p.root).disabled=false;}catch(error){p.root.classList?.add('failed');p.canvas.hidden=true;$('.static-rig',p.root).hidden=false;const caption=$('.static-caption',p.root);if(caption)caption.hidden=false;p.root.querySelectorAll('input,button,select').forEach(control=>control.disabled=true);p.status.textContent='Interactive panel unavailable. The static diagram and explanation remain readable.';console.error(error);}});
// The schematic sheets at the top of the page are independent of the four panels; if the figure fails, its static drawing stays.
try{sheetFigure($('#sheet-figure'));}catch(problem){console.error(problem);}
// The sketch of nested spaces in the grasp section is independent in the same way.
try{nestFigure($('#nest-figure'));}catch(problem){console.error(problem);}
// So is the comparison of the designed decoder with a toy LoRA update in the last section.
try{loraFigure($('#lora-figure'),F,M);}catch(problem){console.error(problem);}
