import requests, re, json, sys, time, html
from urllib.parse import urljoin, urlparse
from concurrent.futures import ThreadPoolExecutor
requests.packages.urllib3.disable_warnings()
UA={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36','Accept-Language':'en-GB,en;q=0.9'}
import datetime; CUR=datetime.date.today().year
def get(u,**k):
    return requests.get(u,headers=UA,timeout=k.pop('timeout',15),allow_redirects=True,**k)
def text_of(h):
    h=re.sub(r'(?is)<(script|style|noscript)[^>]*>.*?</\1>',' ',h)
    return html.unescape(re.sub(r'<[^>]+>',' ',h))
EMAIL=re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,10}')
BADMAIL=re.compile(r'(\.png|\.jpg|\.gif|\.webp|\.svg|example\.|sentry|wixpress|domain\.com|yourname|email\.com|@2x|godaddy|squarespace|wordpress|schema)',re.I)
def emails(h):
    s=set(m.lower() for m in re.findall(r'mailto:([^"\'?>\s]+)',h))
    s|=set(m.lower() for m in EMAIL.findall(text_of(h)))
    return sorted(e.strip('.') for e in s if not BADMAIL.search(e) and len(e)<60)
def phones(h):
    s=set(re.sub(r'[^\d+]','',m) for m in re.findall(r'href=["\']tel:([^"\']+)',h,re.I))
    return sorted(x for x in s if len(re.sub(r'\D','',x))>=10)
def wa(h):
    s=set(re.findall(r'(?:wa\.me/|api\.whatsapp\.com/send/?\?phone=|whatsapp\.com/send/\?phone=)(\+?\d{8,15})',h))
    t=text_of(h)
    for m in re.finditer(r'(?i)whats\s?app',t):
        seg=t[max(0,m.start()-40):m.end()+60]
        for n in re.findall(r'(\+?\d[\d\s().-]{8,18}\d)',seg):
            d=re.sub(r'[^\d+]','',n)
            if 10<=len(d.lstrip('+'))<=13: s.add(d)
    return sorted(s)
def copyright_years(h):
    t=text_of(h)
    ys=[]
    for m in re.finditer(r'(?i)(©|\(c\)|copyright)',t):
        seg=t[m.start():m.start()+80]
        ys+= [int(y) for y in re.findall(r'\b(19[89]\d|20[0-2]\d)\b',seg)]
    return ys
def sitemap_last(base):
    best=None;src=None
    for p in ['/sitemap.xml','/sitemap_index.xml','/wp-sitemap.xml']:
        try:
            r=get(urljoin(base,p),timeout=10)
            if r.status_code!=200 or '<' not in r.text[:200]:continue
            ds=re.findall(r'<lastmod>\s*(\d{4}-\d{2}-\d{2})',r.text)
            # follow one level of sub-sitemaps
            subs=re.findall(r'<sitemap>\s*<loc>\s*([^<\s]+)',r.text)[:6]
            for s in subs:
                try:
                    rr=get(s,timeout=10); ds+=re.findall(r'<lastmod>\s*(\d{4}-\d{2}-\d{2})',rr.text)
                except: pass
            if ds:
                m=max(ds)
                if not best or m>best: best=m;src=p
        except: pass
    return best
def contact_page(base,h):
    for m in re.finditer(r'href=["\']([^"\']+)["\'][^>]*>([^<]{0,40})',h,re.I):
        href,label=m.group(1),m.group(2)
        if re.search(r'contact|get-in-touch|find-us|location|book',href+' '+label,re.I) and not href.startswith(('mailto','tel','#','javascript')):
            u=urljoin(base,href)
            if urlparse(u).netloc==urlparse(base).netloc:return u
    return None
def audit(row):
    site=row['website'].strip()
    if not site.startswith('http'):site='http://'+site
    res=dict(row);res['issues']=[]
    try:
        t0=time.time()
        try:
            r=get(site)
            res['ssl_ok']=True
        except requests.exceptions.SSLError:
            r=get(site,verify=False); res['ssl_ok']=False; res['issues'].append('Broken/invalid SSL certificate (browser "Not secure" warning)')
        res['load_s']=round(time.time()-t0,1)
    except Exception as e:
        res['status']='DOWN';res['err']=str(e)[:120];return res
    res['status']=r.status_code;res['final']=r.url
    if r.status_code!=200:return res
    h=r.text;res['size_kb']=len(r.content)//1024
    if r.url.startswith('http://'):
        res['issues'].append('No HTTPS - site loads on insecure http://')
    cy=copyright_years(h);res['copyright']=max(cy) if cy else None
    res['lastmod_hdr']=r.headers.get('Last-Modified')
    res['sitemap']=sitemap_last(r.url)
    g=re.search(r'<meta[^>]+name=["\']generator["\'][^>]+content=["\']([^"\']+)',h,re.I);res['generator']=g.group(1) if g else None
    jq=re.search(r'jquery[.-]?(\d\.\d+(?:\.\d+)?)(?:\.min)?\.js',h,re.I) or re.search(r'jquery\.js\?ver=(\d\.\d+\.\d+)',h,re.I)
    res['jquery']=jq.group(1) if jq else None
    res['viewport']=bool(re.search(r'<meta[^>]+name=["\']viewport',h,re.I))
    tt=re.search(r'(?is)<title[^>]*>(.*?)</title>',h);res['title']=html.unescape(tt.group(1).strip())[:90] if tt else ''
    res['meta_desc']=bool(re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\'][^"\']{20,}',h,re.I))
    res['flash']=bool(re.search(r'\.swf|shockwave',h,re.I))
    res['tables']=len(re.findall(r'<table',h,re.I))
    res['https_links_http']=len(re.findall(r'src=["\']http://',h))
    res['ga_ua']=bool(re.search(r'UA-\d{4,}-\d',h)) and not re.search(r'G-[A-Z0-9]{6,}',h)
    res['emails']=emails(h);res['phones']=phones(h);res['wa']=wa(h)
    cp=contact_page(r.url,h);res['contact_url']=cp
    if cp:
        try:
            c=get(cp,timeout=12).text
            res['emails']=sorted(set(res['emails'])|set(emails(c)));res['phones']=sorted(set(res['phones'])|set(phones(c)));res['wa']=sorted(set(res['wa'])|set(wa(c)))
            res['contact_form']=bool(re.search(r'<form',c,re.I))
        except: pass
    return res
if __name__=='__main__':
    rows=[]
    for f in sys.argv[2:]: rows+=json.load(open(f))
    rows=[r for r in rows if not r.get('brand')]
    with ThreadPoolExecutor(24) as ex: out=list(ex.map(audit,rows))
    json.dump(out,open(sys.argv[1],'w'),indent=0,default=str)
    print(len(out))
