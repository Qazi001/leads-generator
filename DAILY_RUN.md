# Daily run (scheduled task instructions)

Sheet: "Leads 2026", spreadsheetId `1PIls_8YzfCKdIza_dU_03-a60_7xoRTQUtHll9XmSLs`
Tabs → country: `UK Leads`=UK, `USA Leads`=US, `Canada Leads`=Canada, `UAE Leads`=UAE. Target: 50 new leads per country per day.

1. **Existing domains (avoid duplicates):** with the Google Sheets connector read column `Z2:Z` of all four tabs and write
   every domain, one per line, to `pipeline/data/existing.txt`.
2. **Find leads:** in `pipeline/`, run `mkdir -p data out`, then run all four in the background (they can run in parallel), each with a 100-minute timeout:
   `python3 daily.py UK 50 data/existing.txt` (and `US`, `Canada`, `UAE`). Wait for all four to print `DONE`.
   Logs: `out/run_<COUNTRY>.log`.
3. **Write to the sheet:** for each `out/<COUNTRY>_rows.json`
   - read column D of the tab to find the first empty row and the last `#` number;
   - set column A (`#`) to continue the numbering;
   - write the rows to `A<row>:AD<row+n-1>` with `update_values`, max 16 rows per call. Keep `null` cells as `null`:
     those columns (Q, V, W, AA, AB, AC) are filled by ARRAYFORMULAs in row 2, so never write into them;
   - set the new rows' height to 110 px and extend the tab's basic filter (columns A–Y) to the new last row.
   Colours, the status dropdown, text format for phone numbers, and the email/WhatsApp formulas already cover whole
   columns, so new rows pick them up automatically.
4. **Save progress:** commit `pipeline/state.json` (and only that) with the message `Daily run <date>: <counts>` and push.
5. **Report:** one short message in Roman Urdu: how many leads were added per country, how many have email, how many
   have a WhatsApp link, and any country whose city list (`cities.json`) is running out (fewer than 3 cities left).

Never send emails or WhatsApp messages from this task. Emails are sent by the Apps Script in the sheet.
