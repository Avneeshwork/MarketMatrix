# Scheduled refresh (macOS launchd, this Mac's local time = IST)

- `insidemarket.news` — news only (NewsData.io, PIB, GDELT) at 07, 09, 11, 13, 15, 17 and 20 every day.
  Market headlines every run; the 30 company searches only at 20:00.
- `insidemarket.full` — the whole build at 19:30 Monday to Friday, after NSE's end-of-day files.

Credits: about 6 per run for market headlines, plus 30 at 20:00 for companies:
8 runs a weekday x 6 + 30 = about 78 a day. A ledger in the bucket state caps the day at 180 (limit 200).
A run launchd starts late after sleep is skipped if the next run is under 30 minutes away.
A news run that finds the lock held (the 19:30 build) waits up to 75 minutes.
Runs build in a temp folder and upload to eulerdata/insidemarket/; a lock in the bucket
(`insidemarket/state/run.lock`) stops two runs overlapping. The site reloads within 10 minutes.
The Mac must be awake; a run missed while asleep runs when it wakes.

Turn on:

    cp tools/launchd/insidemarket.*.plist ~/Library/LaunchAgents/
    launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/insidemarket.news.plist
    launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/insidemarket.full.plist

Turn off:

    launchctl bootout gui/$(id -u)/insidemarket.news
    launchctl bootout gui/$(id -u)/insidemarket.full
    rm ~/Library/LaunchAgents/insidemarket.*.plist

Logs (nothing is written to files): `log show --last 1d --predicate 'process == "logger"' | grep insidemarket`
