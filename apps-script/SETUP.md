# Email automation: ek baar ka setup (5 minute)

Emails **qazi.awkum@gmail.com** se jayengi. Har email mein portfolio link (https://qazifarhan.vercel.app) hota hai.
Agar kisi email mein link na ho, script khud add kar deta hai.

## Steps

1. Chrome mein **qazi.awkum@gmail.com** se login karein.
   - Agar "Leads 2026" sheet kisi aur account ki hai, toh us sheet ko qazi.awkum@gmail.com ke saath **Editor** access ke saath share karein.
2. Sheet kholein, phir **Extensions → Apps Script** par jaayen.
3. Wahan jo code pehle se likha ho use mita dein, aur `Code.gs` ka poora code paste kar dein. Phir **Save** dabaayen (💾).
4. Sheet ko reload karein. Upar menu mein **Outreach** aa jayega.
5. **Outreach → Send a test email to myself** dabaayen.
   - Google permission maangega. "Google hasn't verified this app" aaye toh **Advanced → Go to … (unsafe)** dabaayen. Yeh aapka apna script hai.
   - Permission de dein. Aapke inbox mein ek test email aa jayegi. Usse padh kar check kar lein.
6. **Outreach → 1) Setup daily automation** dabaayen. Bas, setup ho gaya.

## Roz kya hoga (Monday se Friday, UK time 2 baje = New York 9 baje = Dubai 6 baje)

1. **Replies check honge:** jawab aaya toh Status "Replied" hoga. "No thanks" aaya toh "Not interested". Email wapas aa gayi (bounce) toh "Bounced".
2. **Follow-up:** jinhe email gaye 4 din ho gaye aur jawab nahi aaya, unhe ek chhoti follow-up email jayegi. Har lead ko sirf ek baar.
3. **Nayi emails:** sirf green rows (Email? = YES) aur Status = "Not contacted" waali leads ko bheji jayengi. Pehle High priority, aur countries baari baari.
4. **Limit:** ek din mein kul **20 emails** jayengi, follow-ups ko mila kar. Har email ke beech kuch second ka gap hoga.
5. Sheet mein "Emailed On", "Follow-up On" aur "Reply" columns apne aap bharte jayenge.

## Zaroori baatein
- Script sirf qazi.awkum@gmail.com se chalega. Kisi aur account se chalaya toh khud ruk jayega.
- Rokna ho toh **Outreach → Stop daily automation** dabaayen.
- Limit badalni ho toh code mein `DAILY_LIMIT: 20` badal dein. Free Gmail mein 20–30 se zyada mat rakhein, warna spam mein jaane ka khatra badh jaata hai.
- Red rows (bina email) ko script kabhi email nahi bhejta. Unke liye sheet mein "Open WhatsApp chat" link hai.
