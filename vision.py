"""Rebuild registered image pairs, candidate masks, grid counts and visual sample checks."""
from pathlib import Path
import json
import numpy as np
import cv2 as cv

cv.setNumThreads(3)
OUT=Path('data')
# NASA annotated scale bar length (km), bar width (px), matching scale, reference date
CONFIG={'forest':(10,40,.5,1),'sea':(50,88,.5,0),'city':(1,43,.5,1),'crop':(10,66,.2,0)}
TEST=json.loads((OUT/'reference.json').read_text())

def match(a,b):
    sift=cv.SIFT_create(nfeatures=9000,contrastThreshold=.018)
    def desc(im):
        gray=cv.cvtColor(im,cv.COLOR_BGR2GRAY)
        return sift.detectAndCompute(cv.createCLAHE(2,(10,10)).apply(gray),None)
    p,d=desc(a)
    q,e=desc(b)
    pairs=cv.FlannBasedMatcher(dict(algorithm=1,trees=5),dict(checks=60)).knnMatch(d,e,k=2)
    matches=[i for i,j in pairs if i.distance<.76*j.distance]
    u,v=[np.float32(x) for x in zip(*[(p[i.queryIdx].pt,q[i.trainIdx].pt) for i in matches])]
    M,mask=cv.estimateAffinePartial2D(u,v,ransacReprojThreshold=3)
    if M is None or mask.sum()<10: raise ValueError('Registration failed')
    inliers=mask.ravel()==1
    err=np.linalg.norm(cv.transform(u[None],M)[0]-v,axis=1)
    return M,dict(inliers=int(inliers.sum()),matches=len(matches),error=round(float(np.median(err[inliers])),2))

def register(key):
    km,bar,factor,idx=CONFIG[key]
    raw=[cv.imread(key+i+'.jpg') for i in 'AB']
    scale=cv.imread(str(OUT/(key+'Scale.jpg')))
    h,w=scale.shape[:2]
    template=cv.resize(raw[idx],None,fx=factor,fy=factor)
    M,fit=match(scale,template)
    def warp(im,m):
        return cv.warpAffine(im,m,(w,h),flags=cv.INTER_LINEAR|cv.WARP_INVERSE_MAP)
    # Map unannotated full-size images into the scale reference frame.
    a,b=[warp(im,M/factor) for im in raw]
    T,quality=match(b,a)
    if abs(np.linalg.det(T[:,:2])-1)>.05 or np.linalg.norm(T[:,2])>18:
        raise ValueError('Unexpected date displacement')
    b=warp(b,T)
    for suffix,im in zip('AB',[a,b]):
        cv.imwrite(str(OUT/(key+suffix+'.jpg')),im,[cv.IMWRITE_JPEG_QUALITY,96])
    return a,b,dict(width=w,height=h,km=km,bar=bar,fit=fit,quality=quality,transform=T.tolist())

def clean(mask,size):
    n,l,stats,_=cv.connectedComponentsWithStats(mask.astype('uint8'),8)
    keep=stats[:,cv.CC_STAT_AREA]>=size
    keep[0]=False
    return keep[l]

def classify(key,a,b):
    def channels(im):return cv.split(cv.cvtColor(im,cv.COLOR_BGR2RGB).astype('float32'))
    r,g,z=channels(a)
    R,G,Z=channels(b)
    valid=(a.max(2)>5)&(b.max(2)>5)&(a.min(2)<235)&(b.min(2)<235)
    valid[:3]=valid[-3:]=False
    valid[:,:3]=valid[:,-3:]=False
    if key=='forest':
        cloud=((z>g+5)&(z>75))|((Z>G+5)&(Z>75))|(a.min(2)>175)|(b.min(2)>175)
        valid &= cv.dilate(cloud.astype('uint8'),np.ones((7,7),np.uint8))==0
        before=(g>r+6)&(g>z+3)&(r<80)
        after=(G>R+6)&(G>Z+3)&(R<80)
        masks=[before&(R>78)&(R>G-3)&(R>r+28),after&(r>78)&(r>g-3)&(r>R+28)]
        names=['Vegetation loss','Possible regrowth']
        size=6
    elif key=='sea':
        def water(x,y,b):
            return clean((y>x+5)&(y<153)&(x<115)|((x<26)&(y<55)&(b<70)),400)
        wa,wb=water(r,g,z),water(R,G,Z)
        masks=[wa&~wb,wb&~wa]
        names=['Water loss','Water gain']
        size=24
    elif key=='city':
        def water(x,y,b):return (x<44)&(y<49)&(b<94)
        wa,wb=water(r,g,z),water(R,G,Z)
        def texture(im):
            q=cv.cvtColor(im,cv.COLOR_BGR2GRAY).astype('float32')
            return np.sqrt(np.maximum(cv.blur(q*q,(9,9))-cv.blur(q,(9,9))**2,0))
        # ASTER renders vegetation bright red. Exclude it from the texture proxy.
        masks=[wa&(b.mean(2)>73),~wa&~wb&(texture(a)<12)&(texture(b)>19)&(R<G+45)&(R>55)]
        names=['Coastal construction','Urban texture gain']
        size=12
    else:
        # Green pivot fields and dark, non-green field candidates in false color.
        before=(g>r+13)&(g>z+7)
        after=(G>R+13)&(G>Z+7)
        field=(b.mean(2)<86)&(a.mean(2)>115)
        masks=[after&~before,field&~after]
        names=['New green fields','Dark field candidates']
        size=5
    out=[clean(m&valid,size) for m in masks]
    assert not (out[0]&out[1]).any()
    return valid,out,names

def evaluate(key,valid,pred):
    sample=TEST[key]
    counts=dict(tp=0,tn=0,fp=0,fn=0,excluded=0)
    pts=[]
    for label in ('positive','negative'):
        truth=label=='positive'
        for x,y in sample[label]:
            guess=bool(pred[y,x]) if valid[y,x] else None
            status='excluded' if guess is None else ('t' if truth==guess else 'f')+('p' if guess else 'n')
            counts[status]+=1
            pts.append([x,y,truth,guess])
    return dict(**counts,points=pts)

def grid(valid,masks,step):
    y,x=np.indices(valid.shape)
    ids=(y*8//valid.shape[0])*8+x*8//valid.shape[1]
    def bins(m):
        return np.bincount(ids[::step,::step][m[::step,::step]],minlength=64)
    return np.stack([bins(m) for m in [valid,*masks]],axis=1).tolist()

def build(key):
    cv.setRNGSeed(23)
    a,b,meta=register(key)
    valid,masks,names=classify(key,a,b)
    for i,(mask,color) in enumerate(zip(masks,[(75,237,255),(255,175,27)])):
        rgba=np.zeros((*valid.shape,4),np.uint8)
        rgba[mask]=[*color,220]
        cv.imwrite(str(OUT/(key+str(i)+'.png')),rgba)
    validation=evaluate(key,valid,masks[0])
    print(key,meta['quality'],[int(m.sum()) for m in masks],validation['tp'],validation['tn'],validation['excluded'],flush=True)
    return dict(**meta,names=names,validation=validation,full=grid(valid,masks,1),quick=grid(valid,masks,4))

if __name__=='__main__':
    results={k:build(k) for k in CONFIG}
    (OUT/'vision.js').write_text('const vision = '+json.dumps(results)+';\n',encoding='utf8')
