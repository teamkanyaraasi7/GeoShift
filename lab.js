const lab=$('#lab'), work=$('#work')
let library={runs:[],watch:[]}, persistent=true
try{library=JSON.parse(localStorage.getItem('geo-registered-v1'))||library}catch{persistent=false}
function save(){
 try{localStorage.setItem('geo-registered-v1',JSON.stringify(library))}catch{persistent=false}
}
const agents=['Scene finder','Image comparison','Source review','Quality check','Change detector','Impact review','Report writer']
const advice=['Check the clearings against cloud-free imagery from the same season. Verify forest loss with a land-cover product.','Compare water masks for the same month across several years to separate seasonal fluctuation from lasting retreat.','Trace the offshore islands against a coastline survey. Exclude black image borders and verify the false-color bands.']
advice.push('Check field boundaries against seasonal imagery and irrigation records before estimating agricultural expansion.')
const source=i=>i===3?'https://science.nasa.gov/earth/earth-observatory/crop-circles-in-the-desert-77900/':'https://science.nasa.gov/earth/earth-observatory/world-of-change/'+scenes[i][5]+'/'
let selected=current, deep=true, active, generation=0
const button=(action,title,cls='')=>`<button class="${cls}" data-do="${action}">${title}</button>`
function page(title,html,tab='Scan',layout='standard'){
 work.dataset.layout=layout
 generation++
 $('#bar').innerHTML='<button class="brand" data-do="home">'+$('.brand').innerHTML+'</button>'+['Scan','Agents','History','Watchlist','Guide'].map(x=>button(x,x,x===tab?'on':'')).join('')+'<button data-do="close" aria-label="Close analysis">×</button>'
 work.innerHTML=layout==='result'?html:`<div class="pageTitle"><div><small>Earth observation / ${tab}</small><h2>${title}</h2></div><img alt="" src="${scenes[selected][0]}B.jpg"></div>${html}`
 work.scrollTop=0
 work.querySelectorAll('.regionCards button,.modePicker button,.resultNav button').forEach(el=>el.setAttribute('aria-pressed',String(el.classList.contains('on'))))
 if(tab==='History'||tab==='Watchlist')work.querySelector('.pageTitle img').src='farm.png'
 work.classList.toggle('guide',tab==='Guide')
}
document.addEventListener('click',e=>{
 if(!e.target.closest('.labLink'))return
 dialog.close();stop();selected=current;lab.showModal();setup()
})
lab.onclose=()=>generation++
function setup(){
 const cards=scenes.map(([key,name,type,a,b],i)=>button('pick'+i,
  `<img alt="" src="${key}B.jpg"><span class="interval">${a} → ${b}</span><span class="cardTitle"><strong>${name}</strong>${type}</span>`,
  selected===i?'on':'')).join('')
 page('What changed?',`<div class="sectionLabel"><h3>Choose a region</h3>${button('compare','Compare images ↗')}</div>
 <div class="regionCards">${cards}</div>
 <div class="configuration"><div><h3>Scan detail</h3><p>Based on registered NASA imagery</p></div>
 <div class="modePicker">${button('quick','Quick<span>1 in 16 pixels</span>',deep?'':'on')}${button('deep','Detailed<span>Every pixel</span>',deep?'on':'')}</div>
 <div class="runActions">${button('batch','Scan all four')}${button('run','Run analysis →','primary')}</div></div>
 <button class="openLocal">Compare your own aligned images ↗</button><details><summary>What the scan measures</summary><p>GeoShift estimates changed areas using masks prepared with OpenCV. Quick samples every fourth row and column. Detailed counts every eligible pixel. Cloud cover, timing and image alignment affect both modes.</p></details>`,'Scan','setup')
}
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'No samples'
const score=r=>pct(r.changed,r.total)
const label=r=>scenes[r.i][1]+' · '+(r.full?'Detailed':'Quick')
function logFor(r){
 const [,name,type,a,b,,desc]=scenes[r.i]
 return [name+' · '+type+' · '+models[r.i].dates.join(' to '),registration(r.i),models[r.i].sensor+' · NASA Earth Observatory · '+source(r.i),r.excluded.toLocaleString()+' samples masked. '+limits(r.i),summary(r)+' · '+accuracy(r.i),'Curated context · '+desc,'Suggested follow-up · '+advice[r.i]]
}
async function run(batch){
 const token=++generation,ids=batch?scenes.map((_,i)=>i):[selected]
 work.innerHTML='<h2 role="status">Comparing images…</h2>'
 try{
  const results=await Promise.all(ids.map(i=>measure(i,deep)))
  if(token!==generation)return
  library.runs.unshift(...results);library.runs.length=Math.min(library.runs.length,50)
  save();active=results[0]
  if(batch)historyPage();else report(active)
 }catch{work.innerHTML='<h2>Unable to read the prepared masks</h2>'+button('Scan','Return to setup')}
}
function peakTile(r){
 return r.grid.reduce((best,[n,d],idx,grid)=>{
  const [bn,bd]=grid[best]
  return d && (!bd||n/d>bn/bd)?idx:best
 },0)
}
function inspectTile(index){
 const [n,d]=active.grid[index]
 const x=index%8,y=Math.floor(index/8)
 const stride=active.full?1:4
 const count=(i,size)=>Math.ceil((i+1)*size/(8*stride))-Math.ceil(i*size/(8*stride))
 const sampled=count(x,active.width)*count(y,active.height)
 const excluded=sampled-d
 const quality=$('#quality')
 quality.classList.toggle('limited',excluded>sampled/2)
 quality.textContent=(excluded>sampled/2?'Limited coverage. ':'')+excluded.toLocaleString()+' of '+sampled.toLocaleString()+' samples excluded. '+(excluded>sampled/2?'Clouds or image borders may dominate this tile. Check both dates before interpreting the result.':'')
 work.style.setProperty('--ratio',active.width+'/'+active.height)
 work.style.setProperty('--column',x)
 work.style.setProperty('--row',y)
 work.querySelectorAll('.heat button').forEach((el,j)=>el.classList.toggle('picked',index===j))
 $('#cell').textContent=`Row ${y+1}, column ${x+1} · ${n.toLocaleString()} of ${d.toLocaleString()} samples flagged · ${pct(n,d)}`
}
function pairMarkup(key,name,a,b){
 return ['A','B'].map((v,j)=>`<figure><img src="${key+v}.jpg" alt="${name} ${j?b:a}"><figcaption>${j?b:a}</figcaption></figure>`).join('')
}
function report(r,tab='Layers'){
 selected=r.i;active=r
 const [key,name,type,a,b,,desc]=scenes[r.i]
 const actions=['Layers','Evidence','Agents','Report'].map(t=>button(t,t,t===tab?'on':'')).join('')
 const logs=logFor(r)
 let body=''
 if(tab==='Layers')body=overlay(r)
 else if(tab==='Agents'){
 body='<p>Prepared image processing and local analysis. Open a step to review its output.</p><details><summary>How the agents connect</summary><p>Scene finder → image comparison and source review → quality check → change detector → impact review → report writer</p></details>'+logs.map((v,i)=>`<details><summary>0${i+1}　${agents[i]}　✓</summary><p>${v}</p></details>`).join('')
 }else if(tab==='Evidence'){
 body=`<div class="regions evidence">${['A','B'].map((v,j)=>`<div><div class="footprint"><img src="${key+v}.jpg" alt="${name} ${j?b:a}"></div>${j?b:a}</div>`).join('')}
 <div><div class="heat" style="aspect-ratio:${r.width}/${r.height}">${r.grid.map(([n,d],j)=>`<button data-do="tile${j}" aria-label="Tile ${j+1} · ${pct(n,d)}" style="background:${d?'rgba(194,250,98,'+n/d+')':'#555'}"></button>`).join('')}</div>Change density</div></div>
 <div class="inspection"><div class="crops">${pairMarkup(key,name,a,b)}</div>
 <div><h3>Selected tile</h3><p id="cell" aria-live="polite">Select a tile to locate it on both images.</p><p id="quality" aria-live="polite"></p>
 <div class="row">${button('peak','Highest change fraction')}${button('compare','Open split view ↗')}</div></div></div>
 <p>Brighter tiles show more flagged pixels. Gray tiles have no usable samples. Select a tile to inspect both dates.</p>
 <details><summary>How the map is calculated</summary><p>${logs[3]}</p></details>`
 }else{
 body=`<div class="brief"><div class="reportPair">${pairMarkup(key,name,a,b)}</div>
 <div><h3>Scene context</h3><p>${desc}</p><h3>Next steps</h3><p>${advice[r.i]}</p></div></div>
 <div class="method"><h3>Method and limits</h3><p>${logs[1]} ${logs[4]} ${logs[3]}</p>
 <p>NASA Earth Observatory · ${new Date(r.date).toLocaleString()}</p></div>
 <div class="row">${button('print','Print / Save PDF','primary')}${button('download','Text report ↓')}${button('csv','Export tile data ↓')}<a href="${source(r.i)}" target="_blank" rel="noopener">NASA source ↗</a></div>`
 }
 const heading=`<div class="resultHead"><div><small>${r.full?'Detailed':'Quick'} analysis　/　${a} → ${b}</small><h2>${name}</h2></div>
 <div class="resultActions">${button('watch',library.watch.includes(r.i)?'Remove from watchlist':'+ Watch scene')}${button('Scan','New scan ↗','primary')}</div></div>`
 const summaryLine=`<div class="summaryLine"><span>${type}</span><span>${r.total.toLocaleString()} samples</span><span>${score(r)} candidate pixels</span></div>`
 page(name,`${heading}<div class="resultNav"><div>${actions}</div>${summaryLine}</div>${body}`,tab==='Agents'?'Agents':'Scan','result')
 if(tab==='Evidence')inspectTile(peakTile(r))
}
function historyPage(watch=false){
 const list=watch?library.watch.map(i=>library.runs.find(r=>r.i===i)||{i}):library.runs
 page(watch?'Watchlist':'Scan history',`<p>${watch?'Recheck saved scenes manually. These image pairs are historical.':'Last 50 scans · '+library.runs.reduce((s,r)=>s+r.total,0).toLocaleString()+' samples reviewed across saved runs.'} ${persistent?'Stored in this browser.':'Session only. Storage unavailable.'}</p>
 <input type="search" placeholder="Filter by scene or change type" aria-label="Search scans">
 <div id="records"></div>`,watch?'Watchlist':'History')
 function filter(){
 const q=$('#work input').value.toLowerCase()
 $('#records').innerHTML=list.filter(r=>scenes[r.i].slice(1,5).join(' ').toLowerCase().includes(q)).map(r=>`<div class="record"><img alt="" src="${scenes[r.i][0]}B.jpg"><div><strong>${scenes[r.i][1]}</strong>${scenes[r.i][2]} ${r.date?'· '+score(r)+' flagged · '+(r.full?'Detailed':'Quick')+' · '+new Date(r.date).toLocaleString():''}</div>${r.date?button('open'+library.runs.indexOf(r),'Review'):''}${button('redo'+r.i,'Recheck')}${watch?button('remove'+r.i,'Remove'):''}</div>`).join('')||'<p>No matching scenes. Run a scan and select Watch scene to track it here.</p>'
 }
 $('#work input').oninput=filter;filter()
}
function download(csv){
 const r=active
 const data=csv?'row,column,flagged,retained,'+meta(r.i).names.map(n=>n+'_km2').join(',')+'\n'+r.grid.map(([n,d],i)=>[1+Math.floor(i/8),1+i%8,n,d,...meta(r.i)[r.full?'full':'quick'][i].slice(1).map(v=>v*((r.full?1:4)*meta(r.i).km/meta(r.i).bar)**2)].join(',')).join('\n'):['GeoShift · '+label(r),new Date(r.date).toISOString(),...logFor(r).map((s,i)=>agents[i]+' — '+s)].join('\n\n')
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([data],{type:csv?'text/csv':'text/plain'}))
 link.download='GeoShift-'+scenes[r.i][0].split('/').pop()+'-'+r.date+(csv?'.csv':'.txt')
 link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
lab.onclick=e=>{
 if(e.target.closest('.openLocal')){desk('Custom');return}
 const action=e.target.closest('[data-do]')?.dataset.do
 if(!action)return
 const id=Number(action.match(/\d+$/)?.[0])
 if(action.startsWith('pick')){
  selected=id
  $('#work .pageTitle img').src=scenes[id][0]+'B.jpg'
  work.querySelectorAll('.regionCards button').forEach((b,j)=>{
   b.classList.toggle('on',id===j)
   b.setAttribute('aria-pressed',String(id===j))
  })
 }
 else if(action.startsWith('open'))report(library.runs[id])
 else if(action.startsWith('redo')){selected=id;setup()}
 else if(action.startsWith('remove')){library.watch=library.watch.filter(i=>i!==id);save();historyPage(true)}
 else if(action.startsWith('tile')){
 inspectTile(id)
 }else switch(action){
 case 'bothDates':viewDate(2);break
 case 'expand':toggleMap();break
 case 'peak':inspectTile(peakTile(active));break
 case 'home':lab.close();focusMode(false);break
 case 'close':lab.close();break
 case 'Scan':setup();break
 case 'quick':case 'deep':
 deep=action==='deep'
 work.querySelectorAll('.modePicker button').forEach(b=>{
  b.classList.toggle('on',b.dataset.do===action)
  b.setAttribute('aria-pressed',String(b.dataset.do===action))
 })
 break
 case 'batch':case 'run':run(action==='batch');break
 case 'compare':lab.close();choose(selected);focusMode(true);break
 case 'History':case 'Watchlist':historyPage(action==='Watchlist');break
 case 'date0':case 'date1':viewDate(id);break
 case 'Layers':case 'Agents':case 'Evidence':case 'Report':
 active=active||library.runs[0]
 if(active)report(active,action)
 else page('Agent workflow',agents.map((name,i)=>'<div class="stage">0'+(i+1)+'　'+name+'</div>').join('')+button('Scan','Set up a scan'),'Agents')
 break
 case 'watch':
 library.watch=library.watch.includes(selected)?library.watch.filter(i=>i!==selected):[selected,...library.watch]
 save();e.target.textContent=library.watch.includes(selected)?'Remove from watchlist':'+ Watch scene';break
 case 'print':window.print();break
 case 'download':case 'csv':download(action==='csv');break
 case 'Guide':page('Review a change','<p>1. Choose an image pair and scan depth. A quick scan samples fewer pixels.</p><p>2. Switch dates in Layers and toggle each category. Check accuracy below the map. Use Evidence to compare individual tiles.</p><p>3. Open Agents to audit the steps. Review the report and NASA source before interpreting differences.</p><p>4. Save scenes to the watchlist and compare runs in History. Rechecks use the same archived imagery.</p>'+button('Scan','Start a scan →','primary'),'Guide')
 }
}

