import requests, json, sys, time
from concurrent.futures import ThreadPoolExecutor
name,s,w,n,e,out=sys.argv[1:7]; s,w,n,e=map(float,(s,w,n,e))
EP='https://maps.mail.ru/osm/tools/overpass/api/interpreter'
SEL='nwr["website"][~"^(amenity|leisure|shop|healthcare|craft)$"~"^(restaurant|cafe|fast_food|dentist|doctors|clinic|veterinary|fitness_centre|hairdresser|beauty|optician|bakery|florist|physiotherapist|pub|car_repair|tattoo|massage|tailor|dry_cleaning|driving_school|childcare)$"]'
step=0.05; tiles=[]
y=s
while y<n:
    x=w
    while x<e: tiles.append((y,x,min(y+step,n),min(x+step,e))); x+=step
    y+=step
def fetch(t):
    q=f'[out:json][timeout:40];{SEL}({t[0]},{t[1]},{t[2]},{t[3]});out tags;'
    for a in range(4):
        try:
            r=requests.post(EP,data={'data':q},timeout=60)
            if r.text.lstrip().startswith('{'): return r.json()['elements']
        except Exception: pass
        time.sleep(3+a*4)
    return None
with ThreadPoolExecutor(4) as ex: res=list(ex.map(fetch,tiles))
rows=[];seen=set();fails=0
for els in res:
    if els is None: fails+=1;continue
    for el in els:
        t=el.get('tags',{});ws=t.get('website')
        if not ws or ws in seen or t.get('brand'):continue
        seen.add(ws)
        cat=next((t[k] for k in ('amenity','leisure','shop','healthcare','craft') if k in t),'')
        rows.append(dict(region=name,name=t.get('name'),cat=cat,website=ws,phone=t.get('phone') or t.get('contact:phone'),email=t.get('email') or t.get('contact:email'),
          city=t.get('addr:city'),street=(t.get('addr:housenumber','')+' '+t.get('addr:street','')).strip(),postcode=t.get('addr:postcode')))
json.dump(rows,open(out,'w'))
print(name,'tiles',len(tiles),'fails',fails,'TOTAL',len(rows),flush=True)
