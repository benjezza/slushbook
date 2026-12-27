# Slushbook

An open-source, offline drinks recipe book for Android and iPhone, built with React Native, Expo and TypeScript.

## First version

- Create, edit, delete, search and favourite recipes.
- Store category, ingredients, method and machine notes.
- Scale ingredient quantities to a target batch volume.
- Keep each recipe as a JSON file on the device; no account, server or database.
- Export your collection as a versioned JSON backup and import new recipes without overwriting existing IDs.

This is an early implementation, not a device-tested release. Website imports, photos, native incoming Share-menu integration and Android user-selected recipe folders are not implemented yet. Generic template icons are temporary.

## Run

Requires Node.js 24 LTS and npm.

```sh
npm ci
npm run check
npm start
```

Open using a compatible Expo Go version on Android or iOS, or build a development app. Native iOS builds require macOS/Xcode or a cloud build service. The project uses Expo SDK 58; use an Expo Go version supporting that SDK.

## Storage and backup

Recipes live in the app's Documents/recipes directory, one JSON file per recipe. The app performs no network requests for recipe storage. No cloud account or API key is needed. On iOS, file sharing is enabled so Documents can be accessed through Files in standalone builds.

**Export a backup before uninstalling, clearing app data or changing phones.** App-local storage may be deleted during uninstall. Sharing a backup lets you save it in Files, Drive or another destination supported by your phone. Backups contain all recipe text. Images are not supported yet. Previous recipe copies are retained as `.previous` files for manual recovery, but are not included in exports.

Imports validate the entire backup first. Existing IDs are skipped, not overwritten. If an import is interrupted, already added recipes remain; importing again adds the rest. Scaling changes quantities only, and does not determine whether a mixture will freeze correctly. Follow your machine's fill, sugar and alcohol guidelines.

## Build

`eas.json` contains preview (Android APK / iOS internal distribution), simulator and store profiles. To use Expo's optional cloud service, configure your own Expo project with `npx eas-cli@latest build:configure`, then build with `npx eas-cli@latest build --platform android --profile preview` (or `ios`). Cloud services may have quotas or charges. Physical iPhone distribution requires Apple signing/provisioning; store/TestFlight distribution requires the appropriate developer membership. No signing credentials are committed.

GitHub Actions runs type checks, unit tests and JavaScript bundle exports for both platforms. It does not produce signed mobile binaries or publish to either store.

## Licence

MIT. Your saved recipes stay on your device and are not uploaded to this repository. Respect source authors' rights when sharing recipe content.
