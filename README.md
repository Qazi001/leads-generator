# leads-generator

Har din UK, USA, Canada aur UAE ke local businesses dhoondta hai jinki website purani hai ya usmein problems hain.
Unhe Google Sheet "Leads 2026" mein add karta hai, aur har lead ke liye email aur WhatsApp message tayyar karta hai.
Emails roz qazi.awkum@gmail.com se jaati hain (har din zyada se zyada 20).

## Hisse

| Folder | Kya karta hai |
|---|---|
| `pipeline/` | Leads dhoondna: OpenStreetMap se businesses → har website ka audit → Chromium mein check → sheet ki rows |
| `apps-script/` | Email bhejna, follow-up, reply/bounce tracking (Google Sheet ke andar chalta hai) |
| `DAILY_RUN.md` | Roz ka scheduled task kya karta hai, step by step |

## Pipeline chalana

```bash
cd pipeline
python3 daily.py UK 50 data/existing.txt
```

- `COUNTRY` = `UK`, `US`, `Canada` ya `UAE`
- `existing.txt` = sheet mein pehle se maujood domains, ek line mein ek. Duplicate leads se bachne ke liye.
- Natija `out/<COUNTRY>_rows.json` mein aata hai. Sheet ke columns A se AD tak ke hisaab se, `null` = formula wala column.
- `cities.json` = har country ke shehar aur unke map boxes.
- `state.json` = kis country ke kitne shehar ho chuke hain. Agli baar wahin se aage chalta hai.

Zaroorat: Python 3 + `requests`, Node + Playwright (Chromium).

## Lead ki shart
- Site par 2025 ya usse naya koi nishaan na ho: footer year, sitemap, server date, ya page par likha saal.
- Kam se kam ek asli problem ho: HTTPS nahi, mobile par theek nahi, SSL kharab, purana WordPress/jQuery, band ho chuka Google Analytics, Flash, table layout, free builder subdomain, site suspended ya parked.
- Contact ka koi tareeqa ho: email, phone ya WhatsApp.
- Chains, directory pages, aur university/sarkari sites nahi li jaatin.
