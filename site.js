const regionIDs=['rondonia','aral-sea','dubai','wadi-as-sirhan']
const positions=[[-63,-10],[59,45],[55,25],[38,30]]

const studyTitles=['Forest clearings spread along roads','The shoreline retreats','A new coastline takes shape','Circular fields appear in the desert']

const numberTag=n=>String(n+1).padStart(2,'0')
const arrowIcon='<svg aria-hidden="true"><use href="#arrow"/></svg>'
const siteBrand=$('.brand').innerHTML
document.querySelectorAll('#website .brand').forEach(logo=>logo.innerHTML=siteBrand)
function studyAt(i){

 const [key,name,type,a,b,,description]=scenes[i]
 const data=meta(i),scan=measure(i,true)
 const slider=$('#reveal')
 slider.value=50
 updateReveal()
 $('#oldPhoto').src=key+'A.jpg'
 $('#newPhoto').src=key+'B.jpg'
 $('#oldPhoto').alt=name+' '+a
 $('#newPhoto').alt=name+' '+b
 $('.oldTag').textContent=models[i].dates[0]
 $('.newTag').textContent=models[i].dates[1]
 const check=data.validation
 $('.story').innerHTML=`<small>${name}　/　${a}–${b}</small>
 <h3>${studyTitles[i]}</h3><p>${description}</p>
 <div class="studyEstimate"><strong>≈ ${estimate(scan.areas[0])}</strong><span>${data.names[0]} · estimated in this crop</span></div>
 <p class="note">Detected ${check.tp} of ${check.tp+check.fn} visually labeled positives. Verify against independent imagery.</p>
 <div class="studyActions"><button class="solid" data-view="${i}">Explore ${arrowIcon}</button><button data-analysis="${i}">Analyze layers</button></div>`
 document.querySelectorAll('[data-study]').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.study)===i)))
}
function updateReveal(){
 const v=$('#reveal').value
 $('.swipe').style.setProperty('--fraction',v+'%')
 $('#reveal').setAttribute('aria-valuetext',v+'% earlier image')
}
$('#reveal').oninput=updateReveal
scenes.forEach(([key,name,type,a,b],i)=>{
 $('#studyTabs').insertAdjacentHTML('beforeend',`<button data-study="${i}"><img src="${key}B.jpg" alt="">${type}</button>`)
 const [lon,lat]=positions[i]
 const x=(lon+180)/3.6,y=(90-lat)/1.8
 $('.world').insertAdjacentHTML('beforeend',`<button class="pin pin${i}" title="${name}" aria-label="View ${name} study" style="left:${x}%;top:${y}%" data-study="${i}">${numberTag(i)}</button>`)
 $('#atlasList').insertAdjacentHTML('beforeend',`<button data-study="${i}"><span>${numberTag(i)}</span><div><strong>${name}</strong>${type} · ${a}–${b}</div>${arrowIcon}</button>`)
 const {validation:v,names}=meta(i)
 $('#dataRows').insertAdjacentHTML('beforeend',`<div><div><strong>${name}</strong>${models[i].sensor}</div><div>${names[0]}<strong>${pct(v.tp+v.tn,v.points.length-v.excluded)} sample accuracy</strong></div><a href="${source(i)}" target="_blank" rel="noopener">NASA source ↗</a><button data-analysis="${i}">Inspect →</button></div>`)
})
function renderLibrary(){
 $('#library').innerHTML=scenes.map(([key,name,type,a,b],i)=>{
  const saved=library.watch.includes(i)
  const last=library.runs.find(r=>r.i===i)
  return `<div class="studyRow"><img loading="lazy" src="${key}B.jpg" alt=""><div><strong>${name}</strong>${type} · ${a}–${b}</div>
  <span>${last?(last.full?'Detailed':'Quick')+' · '+new Date(last.date).toLocaleDateString():'No saved scan'}</span>
  <button data-bookmark="${i}" aria-pressed="${saved}" aria-label="Watch ${name}" title="${saved?'Remove from watchlist':'Add to watchlist'}"><svg viewBox="0 0 24 24"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/></svg></button>
  <button data-report="${i}">${last?'View report':'Create report'} ↗</button></div>`
 }).join('')+(!persistent?'<p>Storage is unavailable. This session will not persist.</p>':'')
}
renderLibrary()
lab.addEventListener('close',renderLibrary)
function showStudyRun(i,tab){
 selected=i
 const previous=library.runs.find(r=>r.i===i&&(tab==='Report'||r.full))
 const result=previous||measure(i,true)
 if(!previous){
  library.runs.unshift(result)
  library.runs.length=Math.min(50,library.runs.length)
  save()
 }
 lab.showModal()
 report(result,tab)
}
function desk(target){
 stop()
 if(target==='Custom'){
  $('#localPair').showModal()
  return
 }
 selected=current
 lab.showModal()
 if(target==='Guide'){
  setup()
  $('#bar [data-do="Guide"]').click()
 }else historyPage(target==='Watchlist')
}
function goToBlock(id){
 if(main.classList.contains('focus'))focusMode(false)
 const hash='#'+id
 if(location.hash!==hash)history.pushState(null,'',hash)
 document.getElementById(id).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
function routeStudy(){
 const id=location.hash.slice(1)
 const index=regionIDs.indexOf(id)
 if(index>=0){
  studyAt(index)
  $('#regions').scrollIntoView()
 }
}
studyAt(1)
window.addEventListener('hashchange',routeStudy)
if(location.hash)requestAnimationFrame(routeStudy)
$('#website').addEventListener('click',event=>{
 const control=event.target.closest('button,a')
 if(!control)return
 const data=control.dataset
 if('study' in data){
  const i=Number(data.study)
  studyAt(i)
  if(location.hash!=='#'+regionIDs[i])history.pushState(null,'','#'+regionIDs[i])
  if(!control.closest('#studyTabs'))$('#regions').scrollIntoView()
 }else if('view' in data){choose(+data.view);focusMode(true)}
 else if('analysis' in data)showStudyRun(+data.analysis,'Layers')
 else if('report' in data)showStudyRun(+data.report,'Report')
 else if('bookmark' in data){
  const i=+data.bookmark
  library.watch=library.watch.includes(i)?library.watch.filter(n=>n!==i):[i,...library.watch]
  save();renderLibrary();$('#library [data-bookmark="'+i+'"]').focus({preventScroll:true})
 }else if('desk' in data)desk(data.desk)
})
for(const [key,id] of Object.entries({home:'overview',maps:'atlas',cases:'regions',about:'method',guide:'reports'})){
 $('#'+key).onclick=()=>goToBlock(id)
}
$('.brand').onclick=e=>{e.preventDefault();goToBlock('overview')}
$('#menu').onclick=()=>{
 show('GeoShift',Object.entries({overview:'Overview',regions:'Regional studies',atlas:'World atlas',method:'How it works',reports:'Reports',faq:'FAQ'}).map(([id,name])=>`<button data-jump="${id}">${name}</button>`).join('')+'<button data-local>Compare your images</button><button class="labLink">Start analysis ↗</button>')
 document.querySelectorAll('[data-jump]').forEach(el=>el.onclick=()=>{dialog.close();goToBlock(el.dataset.jump)})
 $('[data-local]').onclick=()=>{dialog.close();desk('Custom')}
}

$('#dockMenu').onclick=()=>$('#menu').click()
