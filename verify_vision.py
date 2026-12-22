"""Cross-check saved labels, rasters, grid areas and estimates without browser dependencies."""
from pathlib import Path
import json
import cv2 as cv
import numpy as np

root=Path('data')
scenes=json.loads((root/'vision.js').read_text().split('=',1)[1].strip().rstrip(';'))
labels=json.loads((root/'reference.json').read_text())
for key,v in scenes.items():
    shape=(v['height'],v['width'])
    for suffix in 'AB':
        assert cv.imread(str(root/(key+suffix+'.jpg'))).shape[:2]==shape
    assert v['quality']['inliers']>=10 and v['quality']['error']<3
    masks=[cv.imread(str(root/(key+str(j)+'.png')),cv.IMREAD_UNCHANGED)[:,:,3]>0 for j in range(2)]
    assert all(m.shape==shape for m in masks)
    assert not (masks[0]&masks[1]).any()
    for mode,step in [('full',1),('quick',4)]:
        grid=np.array(v[mode])
        assert grid.shape==(64,3)
        assert (grid[:,0]>=grid[:,1:].sum(1)).all()
        for j,m in enumerate(masks):
            assert grid[:,j+1].sum()==m[::step,::step].sum()
    c=v['validation']
    for x,y,label,pred in c['points']:
        assert [x,y] in labels[key]['positive' if label else 'negative']
        if pred is not None: assert pred==bool(masks[0][y,x])
    assert len(c['points'])==24
    assert c['tp']+c['tn']==sum(label==pred for x,y,label,pred in c['points'])
    print(key,'OK',v['quality'],[round(m.sum()*(v['km']/v['bar'])**2,2) for m in masks])
