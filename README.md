# AirWatch India

A station-level dashboard for the Central Pollution Control Board air-quality feed on Data.gov.in.

## Run locally

Set `DATA_GOV_API_KEY` in the server environment and start the app with Python 3. No packages are required.

```sh
python3 app.py
```

Open http://localhost:3000. Set `PORT` to use a different port. The browser requests `/api/readings`, and the server adds the API key to the government request.

Search by station or city and filter by state, union territory, or pollutant. The dashboard shows the first 1,000 records returned by the provider in pages of 25. If the feed is unavailable, the dashboard shows the last successful set of CPCB readings saved in that browser and labels it with the retrieval time. Browsers without saved readings see labeled sample data. It displays reported pollutant averages and timestamps and does not derive an overall AQI.

## Capitals map

The map marks state and union territory capitals using approximate city-center coordinates. The accompanying selector offers keyboard access to all listed capitals. The generalized outline is from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/).

## Vercel

The included configuration serves `public/` and runs `api/readings.py` as a Python function. Set `DATA_GOV_API_KEY` in the project's Vercel environment variables and redeploy to enable the government feed. Without it, visitors can explore labeled sample readings. The key stays on the server.

## Trends and calendar

The city panel summarizes the range of values in the current station feed. Trends group available PM2.5 readings by the date reported by CPCB. There is no historical data connection yet. In sample mode, `/api/history` serves six labeled example months for Delhi, Mumbai, and Bengaluru, plus three illustrative Diwali profiles. The trend overlays monthly means and shows how many days contributed to each month. The demo chart includes a three-day moving-average estimate, and CSV downloads record the data source.

The interactive map uses Leaflet and OpenStreetMap's standard tiles with attribution. The bundled Natural Earth outline and capital selector remain available if the tiles or map library cannot load.

## Modeled AQI for capitals

`/api/capital-aqi` requests current modeled US AQI from [Open-Meteo / CAMS](https://open-meteo.com/en/docs/air-quality-api) for the capital coordinates, including shared and seasonal capitals. The table shows model times in IST and labels missing values. These estimates are separate from CPCB station observations and the Indian AQI scale.

Visitors can opt in to browser geolocation to select the nearest listed capital by straight-line distance. The browser computes this locally using the bundled capital list. Location coordinates are not sent to an API.
