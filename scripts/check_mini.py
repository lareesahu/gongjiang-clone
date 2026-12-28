#!/usr/bin/env python3
"""Static checks on shells/miniprogram/ + a sample diff of src/data/items.js against the original ItemSO table."""
import json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
mp = os.path.join(root, 'shells', 'miniprogram')
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ((' -> ' + str(extra)) if extra != '' else ''))
    if not cond:
        fails.append(name)

# 1. JSON files
for f in ('project.config.json', 'app.json', 'sitemap.json', 'pages/index/index.json'):
    p = os.path.join(mp, f)
    try:
        json.load(open(p, encoding='utf-8')); ok = True
    except Exception as e:
        ok = False; print(e)
    check('valid JSON ' + f, ok)
pc = json.load(open(os.path.join(mp, 'project.config.json'), encoding='utf-8'))
check('project appid is touristappid', pc.get('appid') == 'touristappid')
aj = json.load(open(os.path.join(mp, 'app.json'), encoding='utf-8'))
check('app.json page registered', aj['pages'][0] == 'pages/index/index')
for ext in ('js', 'json', 'wxml', 'wxss'):
    check('page file exists index.' + ext, os.path.exists(os.path.join(mp, 'pages/index/index.' + ext)))

# 2. require() paths in the page resolve
idx = open(os.path.join(mp, 'pages/index/index.js'), encoding='utf-8').read()
reqs = re.findall(r"require\('([^']+)'\)", idx)
bad = [r for r in reqs if not os.path.exists(os.path.normpath(os.path.join(mp, 'pages/index', r)))]
check('all require() paths resolve (%d)' % len(reqs), not bad, bad)

# 3. manifest images exist
man = open(os.path.join(mp, 'src/data/manifest.js'), encoding='utf-8').read()
paths = set(re.findall(r'"(assets/[^"]+)"', man))
missing = [p for p in paths if not os.path.exists(os.path.join(mp, p))]
check('manifest images exist in package (%d files)' % len(paths), not missing, missing[:5])

# 4. package size
total = sum(os.path.getsize(os.path.join(r, f)) for r, d, fs in os.walk(mp) for f in fs)
check('main package under 2 MB', total <= 2 * 1024 * 1024, '%.2f MB' % (total / 1048576.0))

# 5. wxml sanity: tags open/close + canvas type=2d + touch handlers wired
wxml = open(os.path.join(mp, 'pages/index/index.wxml'), encoding='utf-8').read()
check('canvas type="2d"', 'type="2d"' in wxml)
for h in ('onTouchStart', 'onTouchMove', 'onTouchEnd'):
    check('wxml binds ' + h, ('bind' + h[2:].lower() + '="' + h + '"') in wxml or (h.lower() in wxml))

# 6. shared code identical to the H5 build source
for sub in ('data', 'core', 'ui'):
    for f in ('items.js', 'levels.js', 'meta.js', 'orders.js', 'room.js', 'story.js', 'shop.js') if sub == 'data' else None or ():
        pass
same = True
for rel in ('core/engine.js', 'core/config.js', 'ui/renderer.js', 'data/items.js', 'data/room.js', 'data/story.js'):
    a = open(os.path.join(root, 'src', rel), 'rb').read(); b = open(os.path.join(mp, 'src', rel), 'rb').read()
    if a != b:
        same = False; print('differs:', rel)
check('mini src/core + src/ui identical to shared source', same)

# 7. sample item diff: ItemSO row 10004 vs generated src/data/items.js
tear = r'D:/projects/gongjiang-teardown/configs/ItemSO__item.json'
if os.path.exists(tear):
    raw = json.load(open(tear, encoding='utf-8'))
    rows = [v for k, v in raw.items() if isinstance(v, list) and v and isinstance(v[0], dict)][0]
    src = rows[-1] if True else None
    row = [x for x in rows if x['Id'] == 10004][0]
    data = open(os.path.join(root, 'src/data/items.js'), encoding='utf-8').read()
    d = json.loads(re.search(r'var d=(\{.*\});\n', data, re.S).group(1))
    got = d['items']['10004']
    exp = [row['Name'], row['Describe'], row['Ownchain'], row['Lv'], row['IconRes'], row['IsCreator'], row['CreateData'],
           row['EnergyUse'], row['OutPut'], row['StoreMax'], row['StoreNum'], row['CdTime'], row['StoreTime'], row['SellPrice'], row['UnlockPrice']]
    check('item 10004 matches ItemSO row exactly', got == exp, str(got) if got != exp else got[0])
    check('data has all 553 items', len(d['items']) == len(rows), (len(d['items']), len(rows)))
    # next-merge map vs Ownchain: build expected next map (lowest higher Lv in the same chain)
    bychain = {}
    for x in rows:
        bychain.setdefault(x['Ownchain'], []).append(x)
    mism = 0
    for ch, lst in bychain.items():
        lst.sort(key=lambda x: x['Lv'])
        for i, x in enumerate(lst[:-1]):
            if d['next'].get(str(x['Id'])) != lst[i + 1]['Id']:
                mism += 1
    check('merge next-map matches Ownchain order (0 mismatches)', mism == 0, mism)
else:
    print('SKIP ItemSO diff (teardown dir missing)')

print('\n' + ('ALL PASS' if not fails else 'FAILED: ' + ', '.join(fails)))
sys.exit(1 if fails else 0)
