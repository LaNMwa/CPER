import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
# Transcribed factual identifiers/titles from official CPE list pages 2026-12-01.
new='''輸入格式|272:TEX Quotes;11356:Dates;1586:Molar mass;392:Polynomial Showdown
字串字元|12289:OneTwo Three;11541:Decoding;11576:Scrolling Sign;10921:Find The Telephone
日期時間|11650:Mirror Clock;11947:Cancer or Scorpio;11219:How old are you?;11309:COUNTING CHAOS
算子運算|12468:Zapping;10035:Primary Arithmetic;13178:Is it multiple of 3?;275:Expanding Fractions
質因倍數|10699:Count the factors;412:Pi;993:Product of digits;516:Prime Land
進制基底|446:Kibbles n Bits;11398:The Base-1 Number System;11121:Base -2;948:Fibonaccimal Base
二維寫真|10189:Minesweeper;10010:Where's Waldorf?;706:LC-Display;10800:Not That Kind of Graph
規則模擬|10018:Reverse and Add;10409:Die Game;11743:Credit Check;10258:Contest Scoreboard
正暴窮舉|478:Points in Figures;10365:Blocks;1225:Digit Counting;11728:Alternate Task
二維排數|880:Cantor Fractions;913:Joana and the Odd Numbers;10161:Ant on a Chessboard;10920:Spiral Tap
排列組合|530:Binomial Showdown;10943:How do you add?;729:The Hamming Distance Problem;10098:Generating Fast
排序處秩|10327:Flip Sort;11369:Shopaholic;11942:Lumberjack Sequencing;11039:Building designing
集合映對|642:Word Amalgamation;12820:Cool Word;496:Simply Subsets;10730:Antiarithmetic
堆疊佇列|10935:Throwing cards away I;13190:Rockabye Tobby;673:Parentheses Balance;11352:Crazy King'''
old='''基礎|10041:Vito's family;10055:Hashmat the brave warrior;10035:Primary Arithmetic;100:The 3n + 1 problem;10929:You can say 11;10101:Bangla Numbers;10420:List of Conquests
字元與字串|10008:What's Cryptanalysis?;10222:Decode the Mad man;11332:Summing Digits;10252:Common Permutation;490:Rotating Sentences;272:TEX Quotes
數學計算|12019:Doom's Day Algorithm;10038:Jolly Jumpers;10056:What is the Probability!!;10170:The Hotel with Infinite Rooms;10268:498-bis;10783:Odd Sum;10812:Beat the Spread!;11349:Symmetric Matrix;11461:Square Numbers;11063:B2-Sequence;10071:Back to High School Physics
進位制轉換|10093:An Easy Problem!;948:Fibonaccimal Base;10019:Funny Encryption Method;10931:Parity;11005:Cheapest Base
質數、因數與倍數|10050:Hartals;10193:All You Need Is Love!;10190:Divide, But Not Quite Conquer!;10235:Simply Emirp;10922:2 the 9s;11417:GCD
幾何與座標|10908:Largest Square;10221:Satellites;10642:Can You Solve It?;10242:Fourth Point!!
排序與中位數|10057:A mid-summer night's dream;10062:Tell me the frequencies!;299:Train Swapping;10226:Hardwood Species
模擬|10189:Minesweeper;10409:Die Game;10415:Eb Alto Saxophone Player;118:Mutant Flatworld Explorers;11150:Cola
其他|11321:Sort! Sort!! and Sort!!!'''
problems={}; collections={}
for cid,raw,url in [('cpe56',new,'https://cpe.mcu.edu.tw/cpelist.php'),('cpe49',old,'https://cpe.mcu.edu.tw/environment.php')]:
    items=[]
    for line in raw.splitlines():
        tag, entries=line.split('|')
        for entry in entries.split(';'):
            num,title=entry.split(':',1); key='uva:'+num
            p=problems.setdefault(key,dict(id=key,number=int(num),title=title,tags=[],collections=[],url=f'https://onlinejudge.org/external/{int(num)//100}/{num}.pdf',sources=[],mapping='exact'))
            if tag not in p['tags']: p['tags'].append(tag)
            p['collections'].append(cid); p['sources'].append(url); items.append(dict(id=key,category=tag))
    collections[cid]=dict(name=cid.upper(),url=url,items=items)
assert len(collections['cpe56']['items'])==56 and len(collections['cpe49']['items'])==49
# Exam titles that differ from known UVa originals are kept as variants; no AC inference.
exraw={'2026-10-06':'10696:f91;10252:Common Permutation;10935:Even Parity;10665:Highways;10125:Sumsets;10436:Dog and Gopher;10154:Weights and Measures','2026-05-26':'11639:Guard the Land;10189:Minesweeper;11956:Brainfuck;665:False coin;1062:Containers;297:Quadtrees;11481:Square Sums','2026-03-24':'10591:Happy Number;10010:Where\'s Waldorf?;10226:Hardwood Species;10365:Blocks;11039:Building designing;11526:H(n);12063:Zeros and Ones'}
variants={('2026-10-06',3),('2026-10-06',4),('2026-10-06',6),('2026-05-26',7)}
dates='''2026-10-06 2026-05-26 2026-03-24 2025-12-09 2025-09-30 2025-05-20 2025-03-25 2024-12-10 2024-10-15 2024-05-21 2024-04-23 2023-12-12 2023-10-17 2023-05-23 2023-03-21 2022-12-13 2022-10-18 2022-05-24 2022-03-22 2021-12-21 2021-10-19 2021-03-23 2020-12-22 2020-10-20 2020-06-09 2020-05-26 2019-12-17 2019-09-24 2019-05-28 2019-03-26 2018-12-18 2018-10-02 2018-05-29 2018-03-27 2017-12-19 2017-09-26 2017-05-23 2017-03-28 2016-12-20 2016-10-04 2016-05-26 2016-03-22 2015-12-22 2015-10-06 2015-05-26 2015-03-24 2014-12-23 2014-09-23 2014-05-27 2014-03-25 2013-12-17 2013-10-01 2013-05-28 2013-03-26 2012-12-18 2012-09-25 2012-05-29 2012-03-27 2011-12-20 2011-09-27 2011-05-25 2010-12-23 2010-10-11 2010-06-09'''.split()
exams=[]
for date in dates:
    url='https://cpe.mcu.edu.tw/cpe/test_data/'+date if date>='2013-10-01' else 'https://cpe.mcu.edu.tw/history.php'; items=[]
    for pos,e in enumerate(exraw.get(date,'').split(';') if date in exraw else [],1):
        num,title=e.split(':',1); variant=(date,pos) in variants; key=f'cpe:{date}:{pos}' if variant else 'uva:'+num
        p=problems.setdefault(key,dict(id=key,number=int(num),title=title,tags=[],collections=[],url=url if variant else f'https://onlinejudge.org/external/{int(num)//100}/{num}.pdf',sources=[],mapping='variant' if variant else 'exact'))
        p['sources'].append(url); items.append(key)
    exams.append(dict(date=date,url=url,items=items,status='indexed' if items else 'link_only'))
for p in problems.values(): p['frequency']=sum(p['id'] in e['items'] for e in exams)
# Original learning notes, draft: no official statements or test data republished.
content={'uva:100':{'summary':'對每組區間端點，求區間內各正整數依奇偶規則變換直到 1 的最長序列長度。','hints':['奇數做 3n+1，偶數除以 2。','保留輸入端點順序，遍歷時使用 min/max。'],'solution':'逐一枚舉區間中的整數，模擬變換並累計長度，取最大值。中間值使用 long long。','complexity':'O(區間長度 × 平均變換次數)','sample':{'input':'1 3\n','output':'1 3 8\n'}},'uva:10055':{'summary':'讀取數組整數，輸出兩數差的絕對值。','hints':['讀到 EOF。','使用 long long 避免 32-bit 溢位。'],'solution':'每次讀入 a,b，輸出較大值減較小值。','complexity':'每組 O(1)','sample':{'input':'12 7\n2 15\n','output':'5\n13\n'}},'uva:10041':{'summary':'選擇一個位置，使所有給定位置到它的距離總和最小。','hints':['將位置排序。','中位數使絕對距離和最小。'],'solution':'排序後取中位數，將每個位置與中位數的距離累加。','complexity':'O(n log n)','sample':{'input':'1\n3 2 8 4\n','output':'6\n'}},'uva:10252':{'summary':'找出兩行文字共同具有的字元，保留重複次數並排序輸出。','hints':['統計每個字母的次數。','每種字元輸出兩邊次數的最小值。'],'solution':'使用兩個頻率陣列，由 a 到 z 依序輸出共同字元。','complexity':'O(n+m)','sample':{'input':'aabc\nabbd\n','output':'ab\n'}},'uva:673':{'summary':'檢查每行括號是否正確配對與巢狀。','hints':['遇左括號 push。','遇右括號比對 stack top。'],'solution':'逐字掃描；右括號需匹配堆疊頂端，最後堆疊必須為空。','complexity':'O(n)','sample':{'input':'2\n([])\n([)]\n','output':'Yes\nNo\n'}}}
for c in content.values(): c['review']='draft'; c['sample']['origin']='CPER 自製範例，非官方測資'
out=dict(version='0.2.0',retrieved='2026-12-01',problems=sorted(problems.values(),key=lambda p:p['number']),collections=collections,exams=exams,content=content)
(ROOT/'web/data/catalog.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
# JS snapshot works even if opening index.html from filesystem.
(ROOT/'web/data/catalog.js').write_text('window.CPER_CATALOG='+json.dumps(out,ensure_ascii=False)+';\n',encoding='utf8')
print(len(problems),len(exams),sum(bool(e['items']) for e in exams))
