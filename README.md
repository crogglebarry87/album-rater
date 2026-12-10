# Side A

Side A is a personal record shelf for finding albums and EPs, rating their songs, and tracking an average score for each record.

## Features

- Search the music catalog by album or artist.
- Save albums and EPs to your shelf.
- Rate each track from 1 to 10. Select a score again to clear it.
- See the average of the tracks you have rated so far; unrated tracks are not included.
- Filter your shelf by all records, rated records, or records still in progress. Sort by date added, title, artist, or average score.
- Keep your shelf and ratings in this browser using local storage.

EP labels are inferred from track count (six tracks or fewer), so some short albums may be labeled as EPs.

## Run it

Open `index.html` in a modern browser. Searching and loading tracklists need an internet connection and use Apple's public iTunes Search API with its callback response for browser compatibility. There is no account or server; the saved collection stays in the browser and device where you use the site.

## Files

- `index.html` — page structure and interface.
- `style.css` — layout, colors, and responsive styles.
- `game.js` — search, saved collection, track ratings, averages, and filtering behavior.
