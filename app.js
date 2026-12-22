const $=s=>document.querySelector(s), main=$('main'), dialog=$('dialog')
const scenes=[
['data/forest','Rondônia, Brazil','Deforestation','2000','2012','amazon-deforestation','Roads open access to the forest. Branching clearings spread along them as land is converted to farms and pasture, fragmenting wildlife habitat. White patches in the earlier image are clouds.'],
['data/sea','Aral Sea','Water loss','2000','2018','aral-sea','Irrigation diverted rivers that fed the sea. As the shoreline receded, exposed lakebed became a source of salty dust.'],
['data/city','Dubai, UAE','Urban expansion','2000','2011','dubai','Offshore construction reshaped the coastline. Dredging stirs up sediment that can block sunlight underwater. Vegetation appears red in these false-color images.'],
['data/crop','Wadi As-Sirhan','Agricultural change','1987','2012','crop-circles-in-the-desert-77900','Center-pivot irrigation created circular fields in the desert. Expansion puts pressure on groundwater reserves, but the images alone cannot quantify pumping.']
]
let current=0,frame,drag=false,zoom=1
const mobile=()=>innerWidth<=760
function split(v){
 v=Math.round(Math.max(0,Math.min(v,100))*10)/10
 main.style.setProperty('--pos',v+'%')
 $('#handle').setAttribute('aria-valuenow',v)
 $('.years').style.visibility=Math.min(v,100-v)*($("#track").clientWidth||innerWidth)<8800?'hidden':''
}
function stop(){
 cancelAnimationFrame(frame);frame=null
 $('#play').innerHTML='<b>▶</b> Play comparison'
}
function choose(i){
 stop();current=(i+scenes.length)%scenes.length;setZoom(1)
 let [key,name,type,a,b]=scenes[current]
 main.dataset.id=current
 $('#regionName').textContent=name
 $('#pair').setAttribute('aria-label','Explore '+name+' from '+a+' to '+b)
 document.querySelectorAll('#pair > span').forEach((el,j)=>{
  el.style.backgroundImage='url('+key+(j?'B':'A')+'.jpg)'
  el.innerHTML='<span class="year">'+(j?b:a)+'</span>'
 })
 $('#before').src=key+'A.jpg';$('#after').src=key+'B.jpg'
 $('time').textContent=a; $('time:last-child').textContent=b
 $('strong').textContent=name;$('em').textContent=type
 document.querySelectorAll('#thumbs button, #steps button').forEach((el,j)=>el.setAttribute('aria-pressed',current===j%scenes.length))
 split(mobile()?52:66)
}
scenes.forEach(([key,name],i)=>{
 const el=document.createElement('button')
 el.style.backgroundImage='url('+key+'B.jpg)'
 el.setAttribute('aria-label',name);el.title=name;el.onclick=()=>choose(i)
 $('#thumbs').append(el)
})
$('.round').onclick=()=>choose(current-1)
$('.round:last-child').onclick=()=>choose(current+1)
function setZoom(next){
 zoom=Math.min(4,Math.max(1,next))
 main.style.setProperty('--zoom',zoom)
 $('#resetZoom').textContent=zoom+'×'
 $('#less').disabled=zoom===1
 $('#more').disabled=zoom===4
}
function focusMode(on){
 $('.mapTools').hidden=!on
 setZoom(1)
 stop();main.classList.toggle('focus',on)
 $('aside').hidden=!on
 $('#launch').innerHTML=on?'Exit explorer ×':'Open explorer <svg><use href="#arrow"/></svg>'
 split(on||mobile()?50:66)
}
$('#launch').onclick=()=>focusMode(!main.classList.contains('focus'))
$('#explore').onclick=()=>focusMode(true)
$('#home').onclick=()=>{focusMode(false);choose(0)}
const track=$('#track')
function dragSplit(event){
 const bounds=track.getBoundingClientRect()
 split((event.clientX-bounds.left)*100/bounds.width)
}
track.onpointerdown=e=>{
 stop();drag=true;track.setPointerCapture(e.pointerId);dragSplit(e)
}
track.onpointermove=e=>{if(drag) dragSplit(e)}
track.onlostpointercapture=()=>drag=false
$('#handle').onkeydown=e=>{
 const v=Number(e.currentTarget.getAttribute('aria-valuenow'))
 const next={ArrowLeft:v-3,ArrowRight:v+3,Home:0,End:100}[e.key]
 if(next!==undefined){stop();e.preventDefault();split(next)}
}
$('#play').onclick=()=>{
 if(!main.classList.contains("focus"))focusMode(true)
 if(frame)return stop()
 $('#play').innerHTML='<b>Ⅱ</b> Stop comparison'
 let start=performance.now(),from=parseFloat(main.style.getPropertyValue('--pos'))
 function tick(t){
 let u=Math.min(3,(t-start)/2400),j=Math.min(2,Math.floor(u)),values=[from,3,97,from]
 split(values[j]+(values[j+1]-values[j])*(1-Math.cos(Math.PI*(u-j)))/2)
 if(u<3)frame=requestAnimationFrame(tick);else stop()
 }
 frame=requestAnimationFrame(tick)
}
function show(title,body){
 stop();$('article').innerHTML='<h2>'+title+'</h2>'+body
 dialog.showModal()
}
$('#place').onclick=$('#details').onclick=()=>{
 let [,name,type,a,b,url,desc]=scenes[current]
 show(name,'<img class="sceneCover" src="'+scenes[current][0]+'B.jpg" alt=""><small>'+type+' · '+a+' – '+b+'</small><p>'+desc+'</p><a target="_blank" rel="noopener" href="'+source(current)+'">NASA Earth Observatory ↗</a>')
}
$('#about').onclick=()=>show('About GeoShift','<p>GeoShift helps planners, researchers and communities see how cities, farms, forests and water bodies change over time.</p><p>Drag the divider to compare satellite images. Use the zoom controls to inspect the center of the scene. Select a location name for its environmental context and NASA source. The explorer shows registered crops of NASA imagery, including false-color scenes. Select Analysis to inspect estimated areas and validation.</p>')
$('#cases').onclick=()=>{
 show('Explore regions',scenes.map((s,i)=>'<button data-case="'+i+'"><img alt="" src="'+s[0]+'B.jpg">'+s[2]+' · '+s[1]+'</button>').join('')+'<button class="labLink">Analysis ↗</button><button id="info">About GeoShift</button>')
 document.querySelectorAll('[data-case]').forEach(el=>el.onclick=()=>{dialog.close();choose(+el.dataset.case);focusMode(true)})
 $('#info').onclick=()=>{dialog.close();$('#about').click()}
}
document.onkeydown=e=>{if(e.key==='Escape'&&!dialog.open&&!lab.open)focusMode(false)}
choose(0)

