/* Local-only visual screening for pre-aligned, same-size image pairs. */
(()=>{
 const box=$('#localPair'),status=$('#pairStatus'),out=$('#localOutput')
 const canvases=Array.from(out.querySelectorAll('canvas'))
 const contexts=canvases.map(c=>c.getContext('2d',{willReadFrequently:true}))
 let token=0,pair=null,frame=0
 function reset(){
  token++
  pair=null
  out.hidden=true
  cancelAnimationFrame(frame)
  canvases.forEach(canvas=>{canvas.width=canvas.height=1})
 }
 async function load(){
  reset()
  const version=token
  const files=[$('#fileA').files[0],$('#fileB').files[0]]
  if(!files.every(Boolean)){status.textContent='Choose both images to begin.';return}
  if(files.some(file=>!['image/jpeg','image/png'].includes(file.type)||file.size>35*1024*1024)){
   status.textContent='Use PNG or JPEG files up to 35 MB each.';return
  }
  status.textContent='Reading local images…'
  const images=[]
  try{
   for(const file of files){
    const bitmap=await createImageBitmap(file)
    images.push(bitmap)
    if(version!==token)return
    if(bitmap.width*bitmap.height>20000000)throw Error('Choose images up to 20 megapixels each.')
   }
   const {width,height}=images[0]
   if(width!==images[1].width||height!==images[1].height)throw Error('Image dimensions differ. Align and crop the pair to the same dimensions before comparing.')
   const scale=Math.min(1,1600/Math.max(width,height))
   const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale))
   canvases.forEach(c=>{c.width=w;c.height=h})
   const [a,b]=images.map((im,k)=>{
    contexts[k].drawImage(im,0,0,w,h)
    return contexts[k].getImageData(0,0,w,h).data
   })
   const distance=new Int16Array(w*h)
   let valid=0
   for(let n=0,j=0;n<distance.length;n++,j+=4){
    if(a[j+3]<255||b[j+3]<255){distance[n]=-1;continue}
    distance[n]=Math.abs(a[j]-b[j])+Math.abs(a[j+1]-b[j+1])+Math.abs(a[j+2]-b[j+2])
    valid++
   }
   if(!valid)throw Error('There are no overlapping, fully opaque pixels.')
   pair={distance,b,valid,width,height,w,h}
   out.hidden=false
   update()
  }catch(error){
   if(version===token)status.textContent=error.name==='Error'?error.message:'Could not decode the pair. Select valid JPEG or PNG files.'
  }finally{images.forEach(im=>im.close())}
 }
 function update(){
  $('#cutValue').textContent=$('#cut').value
  if(!pair)return
  const {distance,b,valid,width,height,w,h}=pair
  const overlay=new ImageData(new Uint8ClampedArray(b),w,h)
  const dst=overlay.data
  let changed=0
  const threshold=3*Number($('#cut').value)
  for(let n=0;n<distance.length;n++){
   const j=4*n
   if(distance[n]<0){dst[j+3]=0;continue}
   if(distance[n]>=threshold){
    dst[j]=164+.18*dst[j];dst[j+1]=199+.18*dst[j+1];dst[j+2]=58+.18*dst[j+2]
    changed++
   }
  }
  contexts[2].putImageData(overlay,0,0)
  const field=$('#gsd'),metres=field.valueAsNumber
  let area=''
  if(field.value||field.validity.badInput){
   const squareKm=changed*(width/w)*(height/h)*metres*metres/1e6
   area=metres>0&&Number.isFinite(squareKm)?' · ≈ '+estimate(squareKm)+' flagged assuming square pixels':' · Enter a positive pixel size to estimate area'
  }
  status.textContent=pct(changed,valid)+' flagged · '+changed.toLocaleString()+' of '+valid.toLocaleString()+' opaque pixels at '+w+' × '+h+(width>w||height>h?' (downsampled)':'')+area
 }
 for(const id of ['#fileA','#fileB'])$(id).onchange=load
 for(const id of ['#cut','#gsd'])$(id).oninput=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}
 $('#saveMask').onclick=()=>{
  if(!pair)return
  const link=document.createElement('a')
  link.href=canvases[2].toDataURL('image/png')
  link.download='GeoShift-difference-'+$('#cut').value+'.png'
  link.click()
 }
 box.onclose=()=>{
  reset()
  $('#fileA').value=$('#fileB').value=$('#gsd').value=''
  $('#cut').value=40;update()
  status.textContent='Choose both images to begin.'
 }
})()
