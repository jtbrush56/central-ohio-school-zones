# Rebuild every data file from data/sources.json.
.PHONY: data check-data test

node_modules/.package-lock.json: package.json package-lock.json
	npm ci --no-audit --no-fund

# Fetch, normalize, simplify and write data/zones/*.geojson and data/outlines.geojson, then the static API under api/.
data: node_modules/.package-lock.json
	node scripts/build-data.js
	node scripts/build-sw-manifest.js
	node scripts/build-api.js

# Rebuild in memory and report whether the committed files differ (writes nothing).
check-data: node_modules/.package-lock.json
	node scripts/build-data.js --check
	node scripts/build-api.js --check

# Offline unit tests.
test: node_modules/.package-lock.json
	node --test "test/*.test.js"
