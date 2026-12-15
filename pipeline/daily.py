"""Daily lead finder.

usage: python3 daily.py COUNTRY TARGET [existing_domains.txt]
  COUNTRY = UK | US | Canada | UAE
Pulls businesses city by city (cities.json, resuming from state.json), audits every
website, keeps sites with real problems and no sign of an update after 2024, opens each
one in Chromium to confirm, and writes sheet-ready rows to out/<COUNTRY>_rows.json.
"""
import json, os, re, subprocess, sys
from urllib.parse import urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
os.chdir(HERE)
os.makedirs('data', exist_ok=True)
os.makedirs('out', exist_ok=True)
from leadsel import issues as raw_issues  # noqa: E402

COUNTRY, TARGET = sys.argv[1], int(sys.argv[2])
EXCL_FILE = sys.argv[3] if len(sys.argv) > 3 else None
PREFIX = {'UK': 'UK', 'US': 'US', 'Canada': 'CA', 'UAE': 'AE'}[COUNTRY]
PORT = 'https://qazifarhan.vercel.app'
CUTOFF = 2025  # anything showing 2025 or later is treated as recently updated

NOT_OWN_SITE = re.compile(r'\.(edu|gov|ac\.uk|nhs\.uk)(/|$)|facebook\.com|instagram\.com|linktr\.ee|onescreener|'
                          r'singleplatform|restaurants-world|importantlocalbusinesses|listingloon|yelp\.|tripadvisor|'
                          r'google\.|ubereats|deliveroo|talabat|zomato|justeat|doordash|grubhub|booksy|fresha|treatwell|'
                          r'gosnappy|bbqdigest|//locations\.|timhortons|starbucks|mcdonalds|subway\.com|eatx\.com|menufy|toasttab|square\.site|order\.online|wheree|cylex')
BAD_EMAIL = re.compile(r'localhost|example\.|sentry|wixpress|@(domain|email|yourdomain|test)\.|\.(png|jpe?g|gif|webp|svg)$|'
                       r'^(noreply|no-reply|webmaster@.*wordpress)|^(hiring|jobs|careers|recruit\w*|privacy|abuse|postmaster)@|'
                       r'^(sales|info|admin|contact|support|hello)@(gmail|hotmail|yahoo|outlook)\.|'
                       r'@(webware\.io|hastech\.|.*\.company$)', re.I)
FREEMAIL = re.compile(r'@(gmail|googlemail|hotmail|yahoo|outlook|live|icloud|aol|msn|ymail)\.', re.I)
AR_CITY = {'دبي': 'Dubai', 'أبو ظبي': 'Abu Dhabi', 'ابوظبي': 'Abu Dhabi', 'أبوظبي': 'Abu Dhabi', 'الشارقة': 'Sharjah',
           'عجمان': 'Ajman', 'العين': 'Al Ain', 'رأس الخيمة': 'Ras Al Khaimah', 'الفجيرة': 'Fujairah'}


def tokens(name):
    return [t for t in re.findall(r'[a-z0-9]+', (name or '').lower()) if len(t) >= 3 and t not in
            ('the', 'and', 'restaurant', 'cafe', 'salon', 'bar', 'grill', 'shop', 'ltd', 'inc', 'llc', 'beauty', 'hair')]


def foreign(u):  # site on another country's domain, e.g. a Saudi .sa site for a Dubai branch
    d = dom(u)
    return bool(re.search(r'\.(sa|qa|kw|bh|om|eg|in|pk)$', d)) and COUNTRY != 'US'


def valid_wa(n):
    n = re.sub(r'^00', '', n)
    if COUNTRY == 'UK' and n.startswith('07') and len(n) == 11: n = '44' + n[1:]
    if COUNTRY == 'UAE' and n.startswith('05') and len(n) == 10: n = '971' + n[1:]
    if re.fullmatch(r'447\d{9}|9715\d{8}|1\d{10}', n): return n
    return ''


def dom(u):
    d = urlparse(u or '').netloc.lower()
    d = re.sub(r':\d+$', '', d)
    return re.sub(r'^(www\d?|ww\d+)\.', '', d)


def newer(x):
    cy = x.get('copyright'); sm = x.get('sitemap') or ''; lm = x.get('lastmod_hdr') or ''
    return bool((cy and cy >= CUTOFF) or sm[:4] >= str(CUTOFF) or re.search(r'20(2[5-9]|[3-9]\d)', lm))


AGE = ('No HTTPS', 'Invalid', 'Not mobile', 'Outdated CMS', 'Old site builder', 'Old jQuery', 'Uses retired',
       'Uses Flash', 'Mixed content', 'Old table', 'Free builder', 'Footer copyright')


def qualifies(x):
    if x.get('status') != 200 or newer(x):
        return False
    iss = raw_issues(x)
    if not any(i.startswith(AGE) for i in iss):
        return False
    return bool(x.get('emails') or x.get('phones') or x.get('wa') or x.get('phone') or x.get('email'))


# ---------- phones ----------
def fmt_phone(p):
    d = re.sub(r'\D', '', p or '')
    if COUNTRY == 'UK':
        if d.startswith('44'): d = '0' + d[2:]
        return d if d.startswith('0') and len(d) == 11 else None
    if COUNTRY in ('US', 'Canada'):
        if len(d) == 11 and d[0] == '1': d = d[1:]
        return f'({d[:3]}) {d[3:6]}-{d[6:]}' if len(d) == 10 and d[0] in '2345678' else None
    if COUNTRY == 'UAE':
        if d.startswith('00971'): d = '0' + d[5:]
        elif d.startswith('971'): d = '0' + d[3:]
        if not d.startswith('0'): d = '0' + d
        if len(d) == 10 and d[1] == '5': return f'+971 {d[1:3]} {d[3:6]} {d[6:]}'
        if len(d) in (9, 10) and d[1] in '2345679': return f'+971 {d[1]} {d[2:]}'
    return None


def wa_digits(phone):
    d = re.sub(r'\D', '', phone)
    if COUNTRY == 'UK' and d.startswith('07') and len(d) == 11: return '44' + d[1:]
    if COUNTRY == 'UAE' and d.startswith('9715') and len(d) == 12: return d
    return ''


def is_mobile(phone):
    return bool(wa_digits(phone))


# ---------- wording ----------
CAT = {'restaurant': 'Restaurant', 'cafe': 'Cafe', 'pub': 'Pub / Bar', 'fast_food': 'Takeaway / Fast Food',
       'dentist': 'Dental (Healthcare)', 'clinic': 'Clinic (Healthcare)', 'doctors': 'Doctor (Healthcare)',
       'fitness_centre': 'Gym / Fitness', 'hairdresser': 'Hair Salon / Barber', 'beauty': 'Beauty Salon',
       'optician': 'Optician (Healthcare)', 'bakery': 'Bakery', 'veterinary': 'Vet', 'physiotherapist': 'Physio (Healthcare)',
       'florist': 'Florist', 'car_repair': 'Car Repair / Garage', 'tattoo': 'Tattoo Studio', 'massage': 'Massage / Spa',
       'tailor': 'Tailor', 'dry_cleaning': 'Dry Cleaner', 'driving_school': 'Driving School', 'childcare': 'Childcare / Nursery'}
PLAIN = [
    ('Hosting account SUSPENDED', 'Your website is currently offline - it shows a "hosting account suspended" page'),
    ('Domain is PARKED', 'Your domain shows a parked/advert page instead of your website'),
    ('No HTTPS', 'Browsers mark the site as "Not secure" (no HTTPS), which scares visitors away and hurts Google ranking'),
    ('Invalid/expired SSL', 'The security certificate is invalid, so browsers show a warning page before your site'),
    ('Not mobile', "The site isn't built for phones - most local customers now search on mobile"),
    ('Missing meta description', 'Google has no proper description to show for you in search results'),
    ('Outdated CMS', 'It runs on an old WordPress version that no longer gets security updates'),
    ('Old site builder', "It's built on an old site builder that is no longer supported"),
    ('Old jQuery', 'It loads an old JavaScript library with known security issues'),
    ('Uses retired', "Its Google Analytics stopped recording visitors in 2023, so you can't see who visits"),
    ('Uses Flash', 'Parts of it use Flash, which no browser can play any more'),
    ('Mixed content', 'Some images/files load insecurely, which triggers browser warnings'),
    ('Slow homepage', 'The homepage is slow to load, and many visitors leave before it opens'),
    ('Heavy homepage', 'The homepage is very heavy, so it loads slowly on mobile data'),
    ('Old table', 'The layout uses old table-based code, so it looks dated and breaks on small screens'),
    ('Free builder', 'It sits on a free builder sub-domain instead of your own domain, which looks less professional'),
    ('No online contact', "There's no online enquiry/booking form, so customers have to phone during opening hours"),
    ('No WhatsApp', "There's no WhatsApp or click-to-chat button for quick enquiries"),
]


def plain(i):
    for k, t in PLAIN:
        if i.startswith(k): return t
    return None


def evidence(x, r):
    ev, yr = [], None
    cy = r.get('rendered_copyright') or x.get('copyright')
    if cy: ev.append(f'Footer © {cy}'); yr = cy
    if x.get('sitemap'):
        ev.append(f'Sitemap last edit {x["sitemap"][:10]}'); yr = max(yr or 0, int(x['sitemap'][:4]))
    m = re.search(r'(\d{2} \w{3} (\d{4}))', x.get('lastmod_hdr') or '')
    if m and int(m.group(2)) < CUTOFF:
        ev.append(f'Page file last modified {m.group(1)}'); yr = yr or int(m.group(2))
    if not yr and r.get('allyears'):
        yr = int(r['allyears'][-1]); ev.append(f'Latest date on page {yr}')
    return '; '.join(ev), yr


def make_row(x, r, batch):
    from datetime import date
    ev, yr = evidence(x, r)
    if yr and yr < 2000: ev, yr = '', None  # e.g. '92' in an email address, not a real date
    iss = [i for i in raw_issues(x) if not i.startswith(('Footer copyright', 'Sitemap last', 'Server Last'))]
    final = x['final']
    if 'suspendedpage' in final: iss.insert(0, 'Hosting account SUSPENDED')
    elif re.match(r'https?://ww\d+\.', final): iss.insert(0, 'Domain is PARKED')
    emails = []
    for e in (x.get('emails') or []) + (r.get('mailto') or []) + (r.get('text_emails') or []) + ([x['email']] if x.get('email') else []):
        e = e.strip().strip('\\').replace('%20', '').rstrip('.').lower()
        if '@' in e and len(e) < 60 and not BAD_EMAIL.search(e) and e not in emails: emails.append(e)
    site_dom = dom(final)
    if 'PARKED' in ' '.join(iss): emails = []  # parked pages show someone else's details
    toks = tokens(x['name']) + [site_dom.split('.')[0]]
    own = [e for e in emails if any(t in e.split('@')[1] for t in toks)]
    emails = [e for e in emails if e in own or FREEMAIL.search(e)]  # drop vendor / other-business domains
    nm0 = re.sub(r'[^a-z0-9]', '', x['name'].lower())
    if not any(t in site_dom for t in tokens(x['name'])) and nm0[:5] not in site_dom.replace('-', ''):
        emails = [e for e in emails if any(t in e for t in toks)]  # site may not be theirs: keep only clearly-theirs emails
    emails = (own + [e for e in emails if e not in own])[:2]
    phones = []
    for p in ([x['phone']] if x.get('phone') else []) + (x.get('phones') or []) + (r.get('tel') or []) + (r.get('text_phones') or []):
        for pp in re.split(r'[;,/]', p):
            q = fmt_phone(pp.strip())
            if q and q not in phones: phones.append(q)
    wa_found = []
    for w in (r.get('wa') or []) + (x.get('wa') or []) + (r.get('wa_text') or []):
        n = valid_wa(re.sub(r'\D', '', re.sub(r'.*(?:phone=|wa\.me/)', '', w)))
        if n and n not in wa_found: wa_found.append(n)
    if wa_found: iss = [i for i in iss if not i.startswith('No WhatsApp')]
    mob = [p for p in phones if is_mobile(p)]
    wnum = wad = ''
    if wa_found:
        n = wa_found[0]
        wstat, wnum, wad = 'CONFIRMED: WhatsApp listed on site', '+' + n, n
    elif mob:
        wstat, wnum, wad = f'LIKELY: {COUNTRY} mobile number (verify on WhatsApp)', mob[0], wa_digits(mob[0])
    else:
        wstat = f'Not listed on site ({COUNTRY}: call or email)' if COUNTRY in ('US', 'Canada') else 'No WhatsApp / mobile found (landline only)'
    pts = []
    if yr and yr <= CUTOFF - 3: pts.append(f'The latest date on the site is {yr}, so visitors may think the business is no longer active or the info is out of date')
    elif yr: pts.append(f"The site hasn't been updated since {yr}, and it shows")
    for i in iss:
        t = plain(i)
        if t and t not in pts: pts.append(t)
    pts = pts[:4]
    top = pts[0] if pts else ''
    name = x['name']
    if 'offline' in top or 'parked' in top: subj = f'{name}: your website is currently offline'
    elif 'Not secure' in top: subj = f"{name}: your website shows 'Not secure' in browsers"
    elif yr: subj = f'{name}: quick idea for your website (last updated {yr})'
    elif 'phones' in top: subj = f'{name}: your website on mobile'
    else: subj = f'{name}: a few quick wins for your website'
    outd = (date.today().year - yr) if yr else ''
    severe = any(s in ' '.join(iss) for s in ('SUSPENDED', 'PARKED', 'No HTTPS', 'Not mobile', 'Invalid', 'Flash'))
    pr = 'High' if (outd and outd >= 5) or severe else ('Medium' if (outd and outd >= 3) or len(iss) >= 4 else 'Low')
    city = x.get('city') or x['region'].split('-', 1)[1]
    city = AR_CITY.get(city.strip(), city)
    if re.search(r'[\u0600-\u06ff]', city): city = x['region'].split('-', 1)[1]
    addr = ', '.join(p for p in [x.get('street'), x.get('city'), x.get('postcode')] if p)
    contact = x.get('contact_url') or ''
    if re.search(r'\.(css|js|png|jpg)(\?|$)|share=|wp-content|/feed', contact): contact = ''
    has_email = bool(emails)
    note = ''
    if 'SUSPENDED' in ' '.join(iss): note = 'Website suspended - check on Google Maps that they are still open'
    if 'PARKED' in ' '.join(iss): note = 'Domain parked - call first to check they are still open'
    nm = re.sub(r'[^a-z0-9]', '', x['name'].lower())
    if not note and not any(t in site_dom for t in tokens(x['name'])) and nm[:5] not in site_dom.replace('-', ''):
        note = 'Check the website really belongs to this business (name and domain differ)'
    # 30 columns A..AD; None = column filled by a sheet formula
    return [None, batch, 'YES' if has_email else 'NO', name, CAT.get(x['cat'], (x['cat'] or 'Business').replace('_', ' ').title()),
            city, addr, final, ev or 'No date shown on site (issues below)', yr or '', outd,
            '\n'.join('- ' + p for p in pts), '\n'.join(emails) or 'No email - use WhatsApp / phone',
            '\n'.join(phones[:3]) or 'Not listed', wstat, wnum, None, contact, pr, '', subj, None, None,
            'Not contacted', note, site_dom, None, None, None, wad]


def run(cmd):
    print('$', ' '.join(cmd), flush=True)
    subprocess.run(cmd, check=False)


def main():
    from datetime import date
    cities = json.load(open('cities.json'))[COUNTRY]
    state = json.load(open('state.json'))
    exclude = set()
    if EXCL_FILE and os.path.exists(EXCL_FILE):
        exclude = {dom('http://' + l.strip()) for l in open(EXCL_FILE) if l.strip()}
    pool, seen = [], set(exclude)
    if os.environ.get('REBUILD'):  # re-make rows from the saved pool, no new fetching
        pool = [x for x in json.load(open(f'data/pool_{COUNTRY}.json'))['X']
                if dom(x['final']) not in exclude and not NOT_OWN_SITE.search(x['final']) and not foreign(x['final'])]
    while not os.environ.get('REBUILD') and len(pool) < TARGET * 1.4 and state[COUNTRY] < len(cities):
        cname, s, w, n, e = cities[state[COUNTRY]]
        tag = re.sub(r'\W+', '_', f'{COUNTRY}_{cname}')
        osm, aud = f'data/osm_{tag}.json', f'data/audit_{tag}.json'
        if not os.path.exists(osm): run(['python3', 'osm2.py', f'{PREFIX}-{cname}', str(s), str(w), str(n), str(e), osm])
        if os.path.exists(osm) and not os.path.exists(aud): run(['python3', 'audit.py', aud, osm])
        state[COUNTRY] += 1
        fresh = json.load(open('state.json'))  # other countries may run in parallel
        fresh[COUNTRY] = state[COUNTRY]
        json.dump(fresh, open('state.json', 'w'))
        if not os.path.exists(aud): continue
        for x in json.load(open(aud)):
            x['final'] = x.get('final') or x['website']
            d = dom(x['final'])
            if not x.get('name') or d in seen or NOT_OWN_SITE.search(x['final']) or foreign(x['final']) or not qualifies(x): continue
            seen.add(d); pool.append(x)
        print(f'{COUNTRY}: after {cname} pool={len(pool)}', flush=True)
    json.dump({'X': pool}, open(f'data/pool_{COUNTRY}.json', 'w'))
    if not os.environ.get('REBUILD'): run(['node', 'verify.js', f'data/pool_{COUNTRY}.json', f'data/verify_{COUNTRY}.json'])
    V = json.load(open(f'data/verify_{COUNTRY}.json')) if os.path.exists(f'data/verify_{COUNTRY}.json') else {}
    batch = 'Auto ' + date.today().isoformat()
    rows = []
    for x in pool:
        r = V.get(x['final']) or {}
        ys = r.get('allyears') or []
        rc = r.get('rendered_copyright')
        if r.get('err') or (rc and rc >= CUTOFF) or any(int(y) >= CUTOFF for y in ys): continue
        row = make_row(x, r, batch)
        if row[12].startswith('No email') and row[13] == 'Not listed' and not row[29]: continue  # no way to contact
        rows.append(row)
    rank = {'High': 0, 'Medium': 1, 'Low': 2}
    rows.sort(key=lambda w: (0 if w[29] else 1, 0 if w[2] == 'YES' else 1, rank[w[18]]))
    rows = rows[:TARGET]
    json.dump(rows, open(f'out/{COUNTRY}_rows.json', 'w'), ensure_ascii=False)
    print(f'DONE {COUNTRY}: {len(rows)} leads (email {sum(r[2]=="YES" for r in rows)}, whatsapp {sum(1 for r in rows if r[29])}); '
          f'cities used up to #{state[COUNTRY]} of {len(cities)}', flush=True)


if __name__ == '__main__':
    main()
