#!/usr/bin/env python3
"""Assemble the static H5 build into dist/ (index.html + shell.js + src/ + assets/)."""
import os, shutil
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
dist = os.path.join(root, 'dist')

def copytree(src, dst):
    if os.path.exists(dst):
        shutil.rmtree(dst)
    shutil.copytree(src, dst)

if os.path.exists(dist):
    shutil.rmtree(dist)
os.makedirs(dist)
copytree(os.path.join(root, 'src'), os.path.join(dist, 'src'))
copytree(os.path.join(root, 'assets'), os.path.join(dist, 'assets'))
html = open(os.path.join(root, 'shells', 'h5', 'index.html'), encoding='utf-8').read()
html = html.replace('src="../src/', 'src="./src/')
open(os.path.join(dist, 'index.html'), 'w', encoding='utf-8').write(html)
shutil.copy(os.path.join(root, 'shells', 'h5', 'shell.js'), os.path.join(dist, 'shell.js'))
total = sum(os.path.getsize(os.path.join(r, f)) for r, d, fs in os.walk(dist) for f in fs)
print('dist ready:', os.path.getsize(os.path.join(dist, 'index.html')), 'bytes html,', total // 1024, 'KB total')
