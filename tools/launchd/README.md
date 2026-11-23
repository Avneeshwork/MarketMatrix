# Scheduled refresh (macOS launchd, this Mac's local time = IST)

- `insidemarket.news` — news only (NewsData.io, PIB, GDELT) at 09:30, 13:00, 16:30, 20:30 every day.
- `insidemarket.full` — the whole build at 19:30 Monday to Friday, after NSE's end-of-day files.

Each run is about 36 NewsData credits: 4 news runs + 1 full build = about 180 a day (limit 200).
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
