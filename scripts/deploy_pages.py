#!/usr/bin/env python3
"""Rebuild dist/ and force-push it to the gh-pages branch of lareesahu/gongjiang-clone.
Token is read from C:/Users/hunin/AppData/Local/hermes/.env (GITHUB_TOKEN), never printed."""
import os, re, shutil, subprocess, tempfile, sys

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
token = None
for line in open(r'C:/Users/hunin/AppData/Local/hermes/.env', encoding='utf-8', errors='ignore'):
    m = re.match(r'\s*GITHUB_TOKEN\s*=\s*(.*)\s*$', line)
    if m:
        token = m.group(1).strip().strip('"').strip("'")
if not token:
    sys.exit('GITHUB_TOKEN missing')
r = subprocess.run([sys.executable, os.path.join(here, 'build_h5.py')], capture_output=True, text=True)
print(r.stdout.strip())
tmp = tempfile.mkdtemp(prefix='gjpages_')
for item in os.listdir(os.path.join(root, 'dist')):
    s = os.path.join(root, 'dist', item)
    d = os.path.join(tmp, item)
    if os.path.isdir(s):
        shutil.copytree(s, d)
    else:
        shutil.copy(s, d)
shutil.copy(os.path.join(root, 'README.md'), os.path.join(tmp, 'README.md'))
def run(cmd):
    p = subprocess.run(cmd, shell=True, cwd=tmp, capture_output=True, text=True)
    print(cmd.split('@')[0][:60], '->', p.returncode, (p.stdout + p.stderr).replace(token, '***')[-200:])
    return p.returncode
run('git init -q -b gh-pages')
run('git config user.name lareesahu && git config user.email lareesahu@gmail.com')
run('git add -A && git commit -q -m "H5 build of the clone"')
run('git push -f https://x-access-token:%s@github.com/lareesahu/gongjiang-clone.git gh-pages' % token)
