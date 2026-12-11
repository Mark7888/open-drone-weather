#!/bin/zsh

version=$(node -p "require('./app.json').expo.version")
npx eas build --local --platform android --profile debug --non-interactive --output "./build/opendroneweather-${version}-debug.apk"
