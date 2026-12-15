import json, sys, re, glob
import datetime; CUR=datetime.date.today().year
def issues(x):
    I=[]
    cy=x.get('copyright'); sm=x.get('sitemap'); lm=x.get('lastmod_hdr')
    if cy: I.append(f"Footer copyright still shows {cy} - site not updated in ~{CUR-cy} years")
    if sm: I.append(f"Sitemap last modified {sm}")
    if lm and re.search(r'20(0\d|1\d|2[0-3])',lm): I.append(f"Server Last-Modified header: {lm[5:16]}")
    if str(x.get('final','')).startswith('http://'): I.append("No HTTPS - browsers show 'Not secure'")
    if x.get('ssl_ok') is False: I.append("Invalid/expired SSL certificate")
    if not x.get('viewport'): I.append("Not mobile-responsive (no viewport tag)")
    if not x.get('meta_desc'): I.append("Missing meta description (weak SEO/Google snippet)")
    g=x.get('generator') or ''
    m=re.search(r'WordPress (\d+)\.(\d+)',g)
    if m and int(m.group(1))<6: I.append(f"Outdated CMS: {g} (security risk)")
    elif g and not m and re.search(r'Joomla|Drupal [5-7]|FrontPage|Dreamweaver|iWeb|Web Studio',g,re.I): I.append(f"Old site builder/CMS: {g}")
    jq=x.get('jquery')
    if jq and int(jq.split('.')[0])<3: I.append(f"Old jQuery {jq} (known vulnerabilities)")
    if x.get('ga_ua'): I.append("Uses retired Universal Analytics (UA-) - no visitor tracking since 2023")
    if x.get('flash'): I.append("Uses Flash content (no longer runs in browsers)")
    if x.get('https_links_http',0)>0 and not str(x.get('final','')).startswith('http://'): I.append("Mixed content (insecure http:// assets)")
    if x.get('load_s',0)>=4: I.append(f"Slow homepage load ({x['load_s']}s)")
    if x.get('size_kb',0)>=3000: I.append(f"Heavy homepage ({x['size_kb']//1024} MB)")
    if x.get('tables',0)>=5: I.append("Old table-based layout")
    if re.search(r'wixsite\.com|weebly\.com|blogspot\.|wordpress\.com|business\.site|godaddysites',str(x.get('final',''))): I.append("Free builder subdomain - no own domain")
    if not x.get('wa'): I.append("No WhatsApp/click-to-chat")
    if x.get('contact_url') and x.get('contact_form') is False: I.append("No online contact/booking form")
    return I
def is_old(x):
    if x.get('status')!=200: return False
    cy=x.get('copyright'); sm=x.get('sitemap')
    if sm and sm>='2024': return False
    if cy and cy>=2024: return False
    lm=x.get('lastmod_hdr') or ''
    if re.search(r'202[4-6]',lm) and not cy: return False
    if cy and cy<=2023: return True
    if sm and sm<'2024': return True
    if re.search(r'20(0\d|1\d|2[0-3])',lm): return True
    return False
def contactable(x):
    return bool(x.get('emails') or x.get('phones') or x.get('wa') or x.get('phone') or x.get('email'))
if __name__=='__main__':
    rows=[]
    for f in sys.argv[1:]: rows+=json.load(open(f))
    sel=[x for x in rows if is_old(x) and contactable(x)]
    for x in sel: print(x.get('copyright'),x.get('sitemap'),x['region'],x['cat'],x['name'],x['final'])
    print(len(rows),len(sel))
