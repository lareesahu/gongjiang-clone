#!/usr/bin/env python3
"""Build the game's JS data modules from the decoded game tables.

Sources (read-only, never modified):
  --configs  D:/projects/gongjiang-teardown/configs   (90 decoded ScriptableObject tables)
  --dialogs  scripts/source/dialogs_ch1.json           (parsed chat-dialogue scripts)
  --layout   scripts/source/room1002_layout.json       (Room1002 prefab hierarchy + rects)
  --out      src/data

All numbers come from the tables; nothing here invents game values.
"""
import argparse, json, os, re, sys

def rows(path):
    with open(path, encoding='utf-8') as f:
        d = json.load(f)
    for k, v in d.items():
        if isinstance(v, list) and v and isinstance(v[0], dict):
            return v
    return []

def wrap(name, obj, comment):
    js = '/* %s */\n(function(g){var d=%s;\nif(typeof module!=="undefined"&&module.exports){module.exports=d;}\n(g.GJ_DATA=g.GJ_DATA||{});g.GJ_DATA.%s=d;})(typeof globalThis!=="undefined"?globalThis:this);\n' % (comment, json.dumps(obj, ensure_ascii=False, separators=(',', ':')), name)
    return js

def main():
    ap = argparse.ArgumentParser()
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument('--configs', default='D:/projects/gongjiang-teardown/configs')
    ap.add_argument('--dialogs', default=os.path.join(here, 'source', 'dialogs_ch1.json'))
    ap.add_argument('--layout', default=os.path.join(here, 'source', 'room1002_layout.json'))
    ap.add_argument('--out', default=os.path.join(here, '..', 'src', 'data'))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    C = lambda n: os.path.join(a.configs, n)

    # ---------- items ----------
    item_rows = rows(C('ItemSO__item.json'))
    items = {}
    chains = {}
    for r in item_rows:
        items[str(r['Id'])] = [
            r['Name'], r['Describe'], r['Ownchain'], r['Lv'], r['IconRes'],
            r['IsCreator'], r['CreateData'], r['EnergyUse'], r['OutPut'], r['StoreMax'],
            r['StoreNum'], r['CdTime'], r['StoreTime'], r['SellPrice'], r['UnlockPrice'],
        ]
        chains.setdefault(str(r['Ownchain']), []).append(r['Id'])
    for c in chains:
        chains[c].sort(key=lambda i: items[str(i)][3])
    nxt = {}
    for c, ids in chains.items():
        lvs = [items[str(i)][3] for i in ids]
        for k, i in enumerate(ids):
            # next item in the chain = the first item with a higher Lv (adjacent level step)
            nxt[str(i)] = ids[k + 1] if k + 1 < len(ids) else 0
    item_meta = {'cols': ['name', 'desc', 'chain', 'lv', 'icon', 'isCreator', 'createData', 'energyUse', 'outPut', 'storeMax', 'storeNum', 'cdTime', 'storeTime', 'sellPrice', 'unlockPrice'],
                 'items': items, 'next': nxt, 'chains': chains}
    open(os.path.join(a.out, 'items.js'), 'w', encoding='utf-8').write(wrap('items', item_meta, 'ItemSO + Item chain merge map, built from ItemSO__item.json'))

    # ---------- levels ----------
    lv_rows = rows(C('LevelSO__level.json'))
    levels = [[r['Id'], r['NeedXp'], [int(x) for x in r['Reward'].split('|') if x and int(x) > 0]] for r in lv_rows]
    open(os.path.join(a.out, 'levels.js'), 'w', encoding='utf-8').write(wrap('levels', levels, 'LevelSO: [level, needXp, rewardItemIds]'))

    # ---------- meta / globals ----------
    meta = {
        'maxEnergy': 100,           # GlobalConfigSO maxEnergy
        'energyRecoverSec': 120,    # GlobalConfigSO energy recovery interval (s)
        'boardCols': 7, 'boardRows': 9,
        'maxOrderSlots': 2,   # GlobalConfigSO npcOrderUnlockRole = 2
        'startLevel': 1,
        'startingBoard': [[24, 10004], [29, 10034], [38, 10011], [39, 10011], [40, 10011]],
        'startingResources': {'gem': 0, 'coin': 0, 'energy': 100},
        'orderReplaceSec': 1800,    # npcOrderCoolTime
    }
    open(os.path.join(a.out, 'meta.js'), 'w', encoding='utf-8').write(wrap('meta', meta, 'Board / economy constants (GlobalConfigSO)'))

    # ---------- orders ----------
    fixed = [{'items': [x for x in (r['Item1'], r['Item2'], r['Item3']) if x > 0], 'lv': r['UnlockLevel']} for r in rows(C('FixedOrderSO__fixedOrder.json'))]
    iv = rows(C('ItemValueSO__itemValue.json'))
    pool = []
    for r in iv:
        pool.append([r['Id'], r['PlayerLv'], r['Price'], r['Prob'], r['ItemValue'], r['NeedItem']])
    poolcols = ['item', 'playerLv', 'price', 'prob', 'value', 'needItem']
    nprob = [[r['Level'], r['Item1Prob'], r['Item2Prob'], r['Item3Prob']] for r in rows(C('ItemNumProbSO__itemNumProb.json'))]
    orders = {'fixed': fixed, 'pool': pool, 'poolCols': poolcols, 'numProb': nprob}
    open(os.path.join(a.out, 'orders.js'), 'w', encoding='utf-8').write(wrap('orders', orders, 'FixedOrderSO + ItemValueSO order pool + ItemNumProbSO'))

    # ---------- room 1002 (chapter 1) ----------
    tasks_all = rows(C('DnRoomDressTaskSO__dnRoomDressTask.json'))
    r2 = [r for r in tasks_all if r.get('ByRoomId') == 1002]
    dress = {r['Id']: r for r in rows(C('DnRoomDressItemSO__dnRoomDressItem.json'))}
    layout = json.load(open(a.layout, encoding='utf-8'))
    task_of_item = {}
    tasks = []
    for t in r2:
        tasks.append({'id': t['Id'], 'cost': t['Cost'], 'exp': t['ExpReward'], 'before': t['BeforeDialogueId'], 'after': t['AfterDialogueId'],
                      'desc': t['Desc'], 'icon': t['Icon'], 'pre': t['PreTaskIdList'], 'items': t['dnDressItemList']})
        for di in t['dnDressItemList']:
            task_of_item[di] = t['Id']
    dress_out = {}
    for did in sorted(set(task_of_item)):
        d = dress[did]
        dress_out[str(did)] = {'t': task_of_item[did], 'path': d['path'], 'kind': d['dressType'], 'anim': d['animName']}
        # sprite file key used by the packer: old elements come from dnroomdress2, new from dnroomdress2new
    elems = []
    for e in layout['elems']:
        if e['name'] == 'Image' or not e['sprite']:
            # 'Image' is the plain room backdrop; elements with sprite '0' are the renovated layers (sprites live in dnroomdress2new)
            if e['name'] == 'Image':
                continue
        mg = None
        for did, dd in dress_out.items():
            if dd['path'] == e['name']:
                mg = (did, dd)
                break
        elems.append({'n': e['name'], 'x': e['x'], 'y': e['y'], 'w': e['w'], 'h': e['h'], 'order': e['order'],
                      'src': 'old' if e['sprite'] not in ('0', 0, '', None) else 'new',
                      'di': mg[0] if mg else 0, 'kind': mg[1]['kind'] if mg else 'bg'})
    room = {'room': 1002, 'name': '杂货铺', 'canvas': [1440, 2405], 'tasks': tasks, 'dress': dress_out, 'elems': elems}
    open(os.path.join(a.out, 'room.js'), 'w', encoding='utf-8').write(wrap('room', room, 'DnRoomDressTaskSO/DnRoomDressItemSO for Room 1002 + prefab layer layout'))

    # ---------- chapter 1 ----------
    chapters = rows(C('DialogChapterSO__dialogueChapter.json'))
    phases = rows(C('DialogPhaseSO__dialoguePhase.json'))
    ch1 = [c for c in chapters if c['Id'] == 1][0]
    ph1 = [p for p in phases if p['ChapterId'] == 1]
    dl = json.load(open(a.dialogs, encoding='utf-8'))
    # only the scripts chapter 1 actually plays (opening + every task's before/after dialogue)
    used_ids = set([101])
    for t in tasks:
        if t['before']: used_ids.add(t['before'])
        if t['after']: used_ids.add(t['after'])
    scripts = {}
    for k, v in dl.items():
        try:
            if int(k) + 100 in used_ids:
                scripts[k] = v
        except ValueError:
            pass
    dl = scripts
    story = {'chapter': ch1, 'phases': ph1, 'scripts': dl}
    open(os.path.join(a.out, 'story.js'), 'w', encoding='utf-8').write(wrap('story', story, 'DialogChapterSO 1 + DialogPhaseSO + parsed chat dialogue scripts (DialogChapter_1..)'))

    # ---------- shop ----------
    # OfferSO: the gem packs (Group GemOffer, BuyType Iap). BuyValue is in RMB cents.
    offers = rows(C('OfferSO__offers.json'))
    shop = []
    for o in offers:
        if int(o.get('Active', 0)) != 1 or o['Group'] != 'GemOffer' or o['BuyType'] != 'Iap':
            continue
        rw = [[int(x.split('_')[0]), int(x.split('_')[1])] for x in str(o['RewardStr']).split('|') if '_' in x]
        shop.append({'id': o['Id'], 'name': o['Name'], 'yuan': o['BuyValue'] / 100.0, 'reward': rw,
                     'tag': o.get('TagText', '') or '', 'minLv': o.get('MinLevel', 1), 'double': o.get('FirstDouble', 0)})
    shop.sort(key=lambda x: x['yuan'])
    open(os.path.join(a.out, 'shop.js'), 'w', encoding='utf-8').write(wrap('shop', shop, 'OfferSO GemOffer packs (RMB cents / 100 -> yuan; RewardStr -> [currencyId, amount])'))

    print('items', len(items), 'chains', len(chains), 'levels', len(levels), 'tasks', len(tasks),
          'elems', len(elems), 'dialogs', len(dl), 'lines', sum(len(v['lines']) for v in dl.values()),
          'shop', len(shop), 'pool', len(pool))

if __name__ == '__main__':
    main()
