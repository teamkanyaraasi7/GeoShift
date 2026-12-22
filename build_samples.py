"""Bundle previews so local file users can sample pixels without a server."""
from PIL import Image
import base64, io, json
def preview(path):
    im = Image.open(path)
    im.thumbnail((384,384))
    out = io.BytesIO()
    im.save(out, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(out.getvalue()).decode()
with open('samples.js','w') as dest:
    dest.write('const samples = '+json.dumps([[preview(key+s+'.jpg') for s in 'AB'] for key in ('forest','sea','city')]))
