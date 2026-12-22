const models=[
 {sensor:'Terra MODIS',dates:['30 Jul 2000','18 Jul 2012'],rule:'Green, dark forest becoming brighter and less green suggests clearing. The reverse suggests regrowth. Smoke, dry pasture and seasonal vegetation can look similar.'},
 {sensor:'Terra MODIS',dates:['25 Aug 2000','21 Aug 2018'],rule:'Changes in contiguous dark or green water-like patches indicate shoreline movement. Algae, shallow water and shadows can shift this boundary.'},
 {sensor:'Terra ASTER',dates:['11 Nov 2000','25 Apr 2011'],rule:'Dark water becoming bright suggests coastal construction. Increasing local texture on bare land suggests development. False-color vegetation, bare sand and construction sites can confuse these classes.'},
 {sensor:'Landsat 5 TM / Landsat 7 ETM+',dates:['5 Feb 1987','17 Jan 2012'],rule:'New green patches in this false-color desert scene suggest active irrigation. New dark patches may be inactive fields or shadows. Crop type and water use cannot be inferred.'}
]
const meta=i=>vision[scenes[i][0].split('/').pop()]
const estimate=n=>n.toLocaleString('en-US',{maximumSignificantDigits:3})+' km²'
function registration(i){
 const {quality:q,width,height}=meta(i)
 return `${width} × ${height} registered pixels. SIFT and RANSAC retained ${q.inliers} of ${q.matches} matches. Median alignment error on these matches was ${q.error} px.`
}
function limits(i){
 const v=meta(i)
 return `${models[i].rule} Scale estimated from NASA’s ${v.km} km bar (${v.bar} pixels). The published JPEGs lack georeferencing and calibrated reflectance. Display colors, cloud cover, acquisition season and local misalignment can affect estimates. Areas cover this crop only.`
}
function accuracy(i){
 const {validation:v,names}=meta(i)
 const n=v.tp+v.tn+v.fp+v.fn
 return `${names[0]} · ${pct(v.tp+v.tn,n)} point accuracy (${v.tp+v.tn}/${n}) · ${pct(v.tp,v.tp+v.fp+v.fn)} positive point IoU. Detected ${v.tp} of ${v.tp+v.fn} labeled positives. TP ${v.tp}, TN ${v.tn}, FP ${v.fp}, FN ${v.fn}, excluded ${v.excluded}. Small, deliberately selected visual sample labeled by the assistant before classification. Not field truth or a scene-wide accuracy estimate. The secondary layer has no reference labels.`
}
function measure(i,full){
 const {width,height,km,bar}=meta(i)
 const tiles=meta(i)[full?'full':'quick']
 const counts=[0,0]
 let total=0,changed=0
 const grid=tiles.map(([d,a,b])=>{
  counts[0]+=a;counts[1]+=b;total+=d;changed+=a+b
  return [a+b,d]
 })
 const stride=full?1:4
 const excluded=Math.ceil(width/stride)*Math.ceil(height/stride)-total
 const areas=counts.map(n=>n*(km*stride/bar)**2)
 return {i,full,width,height,total,changed,grid,excluded,counts,areas,date:Date.now()}
}
function summary(r){
 return meta(r.i).names.map((name,j)=>name+' ≈ '+estimate(r.areas[j])).join(' · ')
}
function overlay(r){
 const i=r.i,v=meta(i),key=scenes[i][0]
 const check=v.validation
 const quality=pct(check.tp+check.tn,check.points.length-check.excluded)
 const total=r.areas[0]+r.areas[1]
 const paired=innerWidth>=1100&&v.width/v.height<=1.5
 return `<div class="atlas">
 <div class="viewer" style="--sceneRatio:${v.width/v.height}"><div class="mapHeader"><label><svg><use href="#pin"/></svg><select aria-label="Region" id="areaPick">${scenes.map((s,j)=>`<option value="${j}" ${j===i?'selected':''}>${s[1]}</option>`).join('')}</select></label>
 ${button('expand','Expand ↗')}</div>
 <div class="surface ${paired?'paired':''}"><div class="originalFrame"><img src="${key}A.jpg" alt="${scenes[i][1]} before changes"><span>${models[i].dates[0]}</span></div><div class="imageStack" style="--ratio:${v.width/v.height}">
 <img id="surfacePhoto" src="${key}B.jpg" alt="${scenes[i][1]} registered satellite view">
 ${v.names.map((name,j)=>`<img class="mask" id="mask${j}" alt="" src="${key+j}.png">`).join('')}<span>${models[i].dates[1]}</span></div></div>
 <div class="dates">${models[i].dates.map((date,j)=>`<button data-do="date${j}" aria-pressed="${!!j&&!paired}" class="${j&&!paired?'on':''}"><span>${j?'After':'Before'}</span>${date}</button>`).join('')}<button data-do="bothDates" aria-pressed="${paired}" class="${paired?'on':''}">Both dates</button>${button('compare','Split view ↗')}</div></div>
 <div class="legend">
 <div class="total"><small>Estimated area · visible layers</small><output id="extent" aria-live="polite">≈ ${estimate(total)}</output>
 <div class="fraction">${r.areas.map((n,j)=>`<span style="width:${total?n/total*100:0}%"></span>`).join('')}</div></div>
 <h3>Change layers</h3>
 ${v.names.map((name,j)=>`<label class="layer"><i></i><span>${name}<strong>≈ ${estimate(r.areas[j])}</strong></span><input type="checkbox" data-layer="${j}" checked></label>`).join('')}
 <label class="opacity">Overlay opacity <output id="alphaValue">82%</output><input aria-label="Overlay opacity" id="alpha" type="range" min="0" max="100" value="82"></label>
 <div class="validation"><strong>${quality}</strong><span>Sample accuracy · ${v.names[0].toLowerCase()}<br>${check.tp} of ${check.tp+check.fn} positives detected</span></div>
 <p>${models[i].sensor} · ${r.full?'Full masks':'Sampled areas'}. Layers show estimated change between dates, not verified boundaries.</p></div></div>
 <details><summary>Registration, scale and limitations</summary><p>${registration(i)} ${limits(i)}</p><a target="_blank" rel="noopener" href="${key}Scale.jpg">View scale reference ↗</a></details>
 <details><summary>Check accuracy · ${v.names[0]}</summary><p>${accuracy(i)}</p>
 <p>Coordinates are pixels from the top left. Validation uses the full mask, including when Quick is selected.</p>
 <table><thead><tr><th>Pixel x, y</th><th>Visual label</th><th>Detected</th></tr></thead><tbody>${v.validation.points.map(([x,y,t,p])=>`<tr class="${p===t?'':'miss'}"><td>${x}, ${y}</td><td>${t?'Yes':'No'}</td><td>${p===null?'Excluded':p?'Yes':'No'}</td></tr>`).join('')}</tbody></table></details>`
}
function viewDate(j){
 $('.surface').classList.toggle('paired',j===2)
 $('#surfacePhoto').src=scenes[active.i][0]+(j?'B':'A')+'.jpg'
 document.querySelectorAll('.dates [aria-pressed]').forEach((button,k)=>{
  button.classList.toggle('on',j===k)
  button.setAttribute('aria-pressed',String(j===k))
 })
}
document.addEventListener('change',e=>{
 if(e.target.id==='areaPick'){
  const i=Number(e.target.value)
  const existing=library.runs.find(r=>r.i===i&&r.full===active.full)
  if(existing)report(existing)
  else{selected=i;deep=active.full;run(false)}
  return
 }
 if(!e.target.matches('[data-layer]'))return
 let sum=0,enabled=0
 document.querySelectorAll('[data-layer]').forEach((el,j)=>{
  $('#mask'+j).hidden=!el.checked
  $('.fraction').children[j].style.opacity=el.checked?'1':'.1'
  if(el.checked){sum+=active.areas[j];enabled++}
 })
 $('#extent').textContent=enabled?'≈ '+estimate(sum):'Layers off'
})

document.addEventListener('input',e=>{
 if(e.target.id!=='alpha')return
 $('.surface').style.setProperty('--alpha',e.target.value/100)
 $('#alphaValue').textContent=e.target.value+'%'
})
function toggleMap(){
 const expanded=$('.viewer').classList.toggle('expanded')
 $('[data-do=expand]').textContent=expanded?'Close ×':'Expand ↗'
}
document.addEventListener('cancel',e=>{
 if(e.target.id==='lab' && $('.viewer.expanded')){
  e.preventDefault()
  toggleMap()
 }
},true)

