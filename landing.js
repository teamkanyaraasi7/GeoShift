document.querySelectorAll('[data-region]').forEach(el=>el.onclick=()=>{
 choose(Number(el.dataset.region))
 focusMode(true)
})
const playback=$('#play')
new MutationObserver(()=>{
 const exploring=main.classList.contains('focus')
 const target=exploring?$('aside'):$('.stats')
 if(playback.parentElement!==target)target.append(playback)
}).observe(main,{attributes:true,attributeFilter:['class']})
$('#previousScene').onclick=()=>choose(current-1)
scenes.forEach((scene,i)=>{
 const dot=document.createElement('button')
 dot.setAttribute('aria-label','Preview '+scene[1])
 dot.setAttribute('aria-pressed',String(i===current))
 dot.onclick=()=>choose(i)
 $('#steps').append(dot)
})
for(let n=0;n<22;n++){
 const line=document.createElementNS('http://www.w3.org/2000/svg','path')
 const x=299+n*5
 line.setAttribute('d',`M${x+30} 70 C${x+46} 130 ${x-28} 123 ${x} 174 S${x+45} 216 ${x+8} 253 S${x-100} 268 ${x-69} 320 S${x-42} 354 ${x-72} 390`)
 $('#contours').append(line)
}
$('#cycle').onclick=()=>choose(current+1)
$('#pair').onclick=()=>focusMode(true)
$('#less').onclick=()=>setZoom(zoom/2)
$('#more').onclick=()=>setZoom(zoom*2)
$('#resetZoom').onclick=()=>setZoom(1)
