# symptom-table

Per-day table and chart for symptom exports from the MyTherapy app — every measurement shown separately, not daily averages.

- **Table:** one row per day, each check-in (≈12:00, 17:00, 21:00) in its own column, medications taken that day, notes.
- **Chart:** one line per check-in time, with markers on days when a medication was started or changed.

**Privacy:** the file is processed only in your browser. Nothing is uploaded; data lives in memory and is gone after a reload.

**Site:** https://mishahrokhola.github.io/symptom-table/ (coming soon)

## How to get the export

In the MyTherapy app on Android (Ukrainian UI): menu → «План експорту ліків» → «Експорт CSV». The zip lands in Downloads; open it on the site as is (`.zip` or `.csv`).

## Development

```bash
npm install
npm start          # dev server
npx ng build       # production build -> dist/symptom-table/browser
```

## Disclaimer

Unofficial, independent project. Not affiliated with, endorsed by, or connected to MyTherapy or smartpatient gmbh. “MyTherapy” is used only to describe the file format this tool reads. The site displays your data and does not give medical advice.
