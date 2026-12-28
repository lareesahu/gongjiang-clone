#!/usr/bin/env python3
"""Assemble the WeChat Mini Program project in shells/miniprogram/:
copies the shared src/ (core + ui + data) and builds a size-tight asset pack
(main package must stay under 2 MB)."""
import json, os, re, shutil, subprocess, sys, tempfile

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
mp = os.path.join(root, 'shells', 'miniprogram')

# 1. copy shared code
for sub in ('data', 'core', 'ui'):
    dst = os.path.join(mp, 'src', sub)
    if os.path.exists(dst):
        shutil.rmtree(dst)
    shutil.copytree(os.path.join(root, 'src', sub), dst)
# the H5 manifest is replaced by the mini manifest generated below
try:
    os.remove(os.path.join(mp, 'src', 'data', 'manifest.js'))
except OSError:
    pass

# 2. which pics / faces does the mini build actually need? (chapter 1 dialogue scripts)
story = open(os.path.join(root, 'src', 'data', 'story.js'), encoding='utf-8').read()
d = json.loads(re.search(r'var d=(\{.*\});\n', story, re.S).group(1))
pics, faces = set(), set()
for k, v in d['scripts'].items():
    for ln in v['lines']:
        if ln.get('p'):
            pics.add(ln['p'])
        if ln.get('f'):
            faces.add(ln['f'])
tmp = tempfile.mkdtemp()
pj, fj = os.path.join(tmp, 'pics.json'), os.path.join(tmp, 'faces.json')
json.dump(sorted(pics), open(pj, 'w'))
json.dump(sorted(faces), open(fj, 'w'))

# 3. mini asset pack (compressed: main package budget)
py = sys.argv[1] if len(sys.argv) > 1 else sys.executable
cmd = [py, os.path.join(here, 'build_assets.py'),
       '--out', os.path.join(mp, 'assets'),
       '--manifest', os.path.join(mp, 'src', 'data', 'manifest.js'),
       '--icon-cell', '46', '--icon-q', '58',
       '--face-cell', '64', '--face-q', '64',
       '--pic-q', '54', '--room-scale', '0.4', '--room-q', '60',
       '--pics', pj, '--faces', fj]
r = subprocess.run(cmd, capture_output=True, text=True)
print(r.stdout[-1200:])
if r.returncode:
    print(r.stderr[-1500:])
    sys.exit(1)

# 4. package size report (everything the devtools would upload)
total = 0
for r_, ds, fs in os.walk(mp):
    for f in fs:
        total += os.path.getsize(os.path.join(r_, f))
print('miniprogram project size: %.2f MB (limit 2.00 MB for the main package)' % (total / 1048576.0))
