#!/usr/bin/env python3
"""Pack the extracted original game art into web assets (profiles: h5 | mini).

Inputs (decoded from the game's own package; see scripts/extract_sources.py):
  --ex   scratch extraction dir (gj-ex): mergeicons/ faces/ pics/ room2/ room2new/ common_parts0/ dialogui_parts/ mergeui_parts/
Outputs (in --out):
  icons.webp + icons.json     merge item icon atlas (383 sprites)
  faces.webp + faces.json     dialogue face atlas
  ui/*.webp                   cropped HUD pieces actually used by the renderer
  pics/pic<id>.jpg            chapter illustrations used by chapter 1 dialogue
  room/room_<order>.webp      Room 1002 layers (old + renovated)
  manifest JSON -> --manifest (src/data/manifest.js)
"""
import argparse, json, os
from PIL import Image

# HUD crops the renderer actually uses (common atlas blob index -> name)
UI_PARTS = {
    'common_parts0': {'bolt': 32, 'gem': 20, 'bill': 21, 'dl_portrait': 35, 'capsule3': 63},
}

def build_atlas(nf, cell, quality, out_img, out_json, cols=16):
    rows = (len(nf) + cols - 1) // cols
    sheet = Image.new('RGBA', (cols * cell, rows * cell), (0, 0, 0, 0))
    meta = {}
    for i, (name, path) in enumerate(nf):
        im = Image.open(path).convert('RGBA')
        im.thumbnail((cell, cell), Image.LANCZOS)
        x = (i % cols) * cell + (cell - im.width) // 2
        y = (i // cols) * cell + (cell - im.height) // 2
        sheet.alpha_composite(im, (x, y))
        meta[name] = [(i % cols) * cell, (i // cols) * cell, cell]
    sheet.save(out_img, 'WEBP', quality=quality, method=4)
    json.dump({'cell': cell, 'cols': cols, 'rows': rows, 'sprites': meta}, open(out_json, 'w', encoding='utf-8'), separators=(',', ':'))

def main():
    ap = argparse.ArgumentParser()
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument('--ex', default=r'C:/Users/hunin/AppData/Local/hermes/cache/scratch/gj-ex')
    ap.add_argument('--out', default=os.path.join(here, '..', 'assets'))
    ap.add_argument('--manifest', default=os.path.join(here, '..', 'src', 'data', 'manifest.js'))
    ap.add_argument('--icon-cell', type=int, default=72)
    ap.add_argument('--icon-q', type=int, default=74)
    ap.add_argument('--face-cell', type=int, default=96)
    ap.add_argument('--face-q', type=int, default=72)
    ap.add_argument('--pic-q', type=int, default=80)
    ap.add_argument('--room-scale', type=float, default=0.6)
    ap.add_argument('--room-q', type=int, default=84)
    ap.add_argument('--pics', default='all')       # 'all' or path to a JSON list of pic keys
    ap.add_argument('--faces', default='all')      # 'all' or path to a JSON list of face names
    a = ap.parse_args()
    out = a.out
    os.makedirs(out, exist_ok=True)

    # 1. item icons
    d = os.path.join(a.ex, 'mergeicons')
    files = sorted(f for f in os.listdir(d) if f.endswith('.png') and not f.startswith('tex_'))
    nf = [(os.path.splitext(f)[0], os.path.join(d, f)) for f in files]
    build_atlas(nf, a.icon_cell, a.icon_q, os.path.join(out, 'icons.webp'), os.path.join(out, 'icons.json'))
    print('icons', len(nf), os.path.getsize(os.path.join(out, 'icons.webp')) // 1024, 'KB')

    # 2. faces
    d = os.path.join(a.ex, 'faces')
    keep = None
    if a.faces != 'all':
        keep = set(json.load(open(a.faces, encoding='utf-8')))
    files = sorted(f for f in os.listdir(d) if f.endswith('.png') and not f.startswith('tex_') and (keep is None or os.path.splitext(f)[0] in keep))
    nf = [(os.path.splitext(f)[0], os.path.join(d, f)) for f in files]
    build_atlas(nf, a.face_cell, a.face_q, os.path.join(out, 'faces.webp'), os.path.join(out, 'faces.json'), cols=10)
    print('faces', len(nf), os.path.getsize(os.path.join(out, 'faces.webp')) // 1024, 'KB')

    # 3. UI crops
    uidir = os.path.join(out, 'ui')
    os.makedirs(uidir, exist_ok=True)
    for folder, mapping in UI_PARTS.items():
        for name, i in mapping.items():
            src = os.path.join(a.ex, folder, 'p%02d.png' % i)
            if not os.path.exists(src):
                print('missing ui part', folder, i); continue
            Image.open(src).convert('RGBA').save(os.path.join(uidir, name + '.webp'), 'WEBP', quality=90, method=4)
    print('ui', len(os.listdir(uidir)), 'KB', sum(os.path.getsize(os.path.join(uidir, f)) for f in os.listdir(uidir)) // 1024)

    # 4. dialog pictures -> jpg
    picdir = os.path.join(out, 'pics')
    os.makedirs(picdir, exist_ok=True)
    want = None if a.pics == 'all' else set(json.load(open(a.pics, encoding='utf-8')))
    for f in sorted(os.listdir(os.path.join(a.ex, 'pics'))):
        if not (f.startswith('dialogPic') and f.endswith('.png')):
            continue
        key = os.path.splitext(f)[0]
        if want is not None and key not in want:
            continue
        im = Image.open(os.path.join(a.ex, 'pics', f)).convert('RGB')
        if a.pic_q <= 70:  # mini profile: downscale too
            im = im.resize((480, int(im.height * 480 / im.width)), Image.LANCZOS)
        im.save(os.path.join(picdir, key + '.jpg'), 'JPEG', quality=a.pic_q)
    print('pics', len(os.listdir(picdir)), 'KB', sum(os.path.getsize(os.path.join(picdir, f)) for f in os.listdir(picdir)) // 1024)

    # 5. room layers
    roomdir = os.path.join(out, 'room')
    os.makedirs(roomdir, exist_ok=True)
    layout = json.load(open(os.path.join(here, 'source', 'room1002_layout.json'), encoding='utf-8'))
    rmap = {}
    for e in layout['elems']:
        if e['name'] == 'Image' or not e['sprite']:
            continue
        src = 'room2' if e['sprite'] not in ('0', 0, '', None) else 'room2new'
        fp = os.path.join(a.ex, src, e['name'] + '.png')
        if not os.path.exists(fp):
            print('missing room layer', src, e['name']); continue
        im = Image.open(fp).convert('RGBA')
        im = im.resize((max(1, int(im.width * a.room_scale)), max(1, int(im.height * a.room_scale))), Image.LANCZOS)
        fn = 'room_%02d.webp' % e['order']
        im.save(os.path.join(roomdir, fn), 'WEBP', quality=a.room_q, method=4)
        rmap[str(e['order'])] = fn
    print('room', len(rmap), 'KB', sum(os.path.getsize(os.path.join(roomdir, f)) for f in os.listdir(roomdir)) // 1024)

    # 6. manifest as JS
    ic = json.load(open(os.path.join(out, 'icons.json')))
    fa = json.load(open(os.path.join(out, 'faces.json')))
    man = {'icons': {'img': 'assets/icons.webp', 'cell': ic['cell'], 'cols': ic['cols'], 'sprites': ic['sprites']},
           'faces': {'img': 'assets/faces.webp', 'cell': fa['cell'], 'cols': fa['cols'], 'sprites': fa['sprites']},
           'ui': {}, 'pics': {}, 'room': {}}
    for f in sorted(os.listdir(uidir)):
        if f.endswith('.webp'):
            man['ui'][os.path.splitext(f)[0]] = 'assets/ui/' + f
    for f in sorted(os.listdir(picdir)):
        if f.endswith('.jpg'):
            man['pics'][os.path.splitext(f)[0]] = 'assets/pics/' + f
    for k, v in rmap.items():
        man['room'][k] = 'assets/room/' + v
    js = '/* Image manifest + atlas rects (generated by scripts/build_assets.py) */\n(function(g){var d=%s;if(typeof module!=="undefined"&&module.exports){module.exports=d;}(g.GJ_DATA=g.GJ_DATA||{});g.GJ_DATA.manifest=d;})(typeof globalThis!=="undefined"?globalThis:this);\n' % json.dumps(man, ensure_ascii=False, separators=(',', ':'))
    open(a.manifest, 'w', encoding='utf-8').write(js)
    total = sum(os.path.getsize(os.path.join(r, f)) for r, d2, fs in os.walk(out) for f in fs)
    print('manifest ->', a.manifest, '| asset pack', total // 1024, 'KB (manifest KB', os.path.getsize(a.manifest) // 1024, ')')

if __name__ == '__main__':
    main()
