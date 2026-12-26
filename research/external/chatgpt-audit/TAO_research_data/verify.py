"""Check the published numbers using the archived CSV files. No external dependencies."""
from pathlib import Path
import csv
import math
import statistics
from collections import defaultdict

base = Path(__file__).resolve().parent

def read(name):
    with (base / (name + '.csv')).open(encoding='utf-8',newline='') as f:
        return list(csv.DictReader(f))

def check(a,b):
    assert math.isclose(float(a),float(b),abs_tol=1e-7,rel_tol=1e-8),(a,b)

def change(p,q):
    return 100*(float(q)/float(p)-1)

daily=read('daily_screen')
assert len(daily)==1394
assert sum(x['abs_move_ge_8pct']=='YES' for x in daily)==192
assert len(read('TAO_8pct_moves'))==195
for x in daily[1:]:
    ret=change(x['prior_close'],x['close'])
    check(ret,x['return_pct'])
    assert (abs(ret)>=8)==(x['abs_move_ge_8pct']=='YES')
print('Primary and cross-check screen counts verified')

intraday=defaultdict(list)
for row in read('stress_5min'):
    intraday[row['date_utc'][:10],row['market']].append(row)
b={row['date_utc']:row for row in read('binance_daily')}
assert len(intraday)==14
for (day,market),rows in intraday.items():
    assert len(rows)==288 and len({x['date_utc'] for x in rows})==288
    fields={'open':rows[0]['open'],'high':max(float(x['high']) for x in rows),
            'low':min(float(x['low']) for x in rows),'close':rows[-1]['close'],
            'quote_volume':sum(float(x['quote_volume_usdt']) for x in rows)}
    for key,val in fields.items():
        check(b[day][market+'_'+key],val)
print('All 14 market-days reconciled to the daily bars')

for row in read('correlations'):
    macro=row['sample'].startswith('Macro')
    data=read('macro_inputs') if macro else list(b.values())
    times='date' if macro else 'date_utc'
    col='TAO' if macro else 'spot_close'
    pairs=[]
    for old,new in zip(data,data[1:]):
        if not row['first_return']<=new[times]<=row['last_return']:
            continue
        if row['sample']=='Macro ex Dec 4' and new[times]=='2026-12-04':
            continue
        peer=row['peer']
        pairs.append((change(old[col],new[col]),change(old[peer],new[peer])))
    assert len(pairs)==int(row['n'])
    check(statistics.correlation(*zip(*pairs)),row['pearson_r'])
print('All correlations verified')
for day in read('burn_history'):
    check(float(day['blocks'])*0.5-float(day['burned_tao']),day['net_tao'])
print('All daily issuance and burn calculations verified')
