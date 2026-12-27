# Slushbook

An open-source drinks recipe book for Android and iPhone, built with React Native, Expo and TypeScript. No account, database or hosted service.

## Features

- Create, edit, delete, search and favourite drink recipes.
- Add a photo, ingredients, method and machine notes; scale quantities to a target batch volume.
- Import recipes from public HTTPS websites, choose a batch size, and review an editable draft with an optional photo and source link.
- Keep a personal book as local JSON files with import/export backups.
- Add selected recipes to a separate, locally encrypted **Friends’ Book**.
- Share Friends’ Book and photos directly over nearby Wi-Fi using a temporary QR invite and funny-word confirmation.
- Import contributions without silently overwriting local edits; differing versions are kept as shared copies.

Early implementation: real-device Android/iPhone pairing is not verified yet. Incoming Android/iOS Share-menu integration, remote sharing and Friends’ Book recovery exports remain future work. The launcher icon is a template placeholder.

## Development

Requires Node.js 24 LTS and npm. This app uses Expo SDK 58 and a custom native TCP module, so **Expo Go cannot run the complete app**.

```sh
npm ci
npm run check
npm run android
# On macOS with Xcode:
npm run ios
```

Android Studio/Android SDK is required for local Android builds. Native iOS builds require macOS/Xcode. The `android`/`ios` scripts run Expo's native build commands; generated native folders are ignored in Git and regenerated with `npx expo prebuild`.

## Website importing

Choose **Import from website**, paste a direct recipe page URL and tap **Find recipe**. If a page has alternative batches or several recipes, choose one. Select My book or Friends’ Book, then **Review this recipe** to open the editable draft. Nothing is saved until you tap **Save recipe**.

The importer reads Recipe JSON-LD, standard recipe microdata and common recipe-card markup directly on the phone. Ninja Australia batch alternatives are handled separately so quantities from multiple serving sizes are not combined. Photo import is optional. The source link stays with the saved recipe. Sites requiring login, bot challenges or client-side JavaScript may need manual entry; this feature does not bypass those restrictions.

Confirm the original batch volume before scaling: the suggested figure sums recognised ml/l/cl ingredients only and cannot include the volume of solids or other units. Fractions and common units are recognised. Ranges and unquantified ingredients are marked `?` and stay as written when scaling. You can edit their quantities or leave them unscaled. Update both phones before sharing books with these ingredients; those snapshots use a newer format so older apps reject them rather than silently mis-scale them.

Requests use HTTPS with cookies omitted, bounded public-HTTPS redirects, size limits and timeouts. The app parses HTML and JSON as data without running website scripts. It uses no hosted scraper, AI service or database. Website and image hosts receive normal download requests from the phone. Photo files are resized into the existing JPEG storage format; failed photo downloads do not discard the recipe.

Install the updated APK over the existing app to retain local files and keys. Do not uninstall first. The Android version code increases with this update.

## Sharing

Open **Friends’ Book → Share or receive nearby**. The sender shows a QR, the recipient scans it, compares the words and confirms importing. Both apps must stay open on the same reachable private Wi-Fi network. To send updates back, swap roles and create a new QR. Internet is not required; hotspot compatibility depends on the devices and still needs testing. There is no ongoing server or background synchronisation.

The QR contains a temporary random encryption key. Share it only with the intended recipient. Funny words identify the session; they are not enough on their own to find another phone. Remote sharing is planned later, without introducing hosting unless explicitly agreed.

See [Friends’ Book design, security boundaries and recovery limitations](docs/FRIENDS_BOOK.md).

## Files, encryption and backups

Personal recipes live in `Documents/recipes`, one JSON file per recipe. Their photos are embedded in JSON. Personal recipes and exported personal JSON backups are **not encrypted**. Export before uninstalling or changing phones.

Friends’ Book is an encrypted JSON file, with its key stored separately in OS-backed SecureStore. Transfers use TweetNaCl authenticated encryption with a fresh random key per session; no recipes or keys are uploaded anywhere. Export/recovery of Friends’ Book keys is not implemented yet: keep a trusted friend's usable copy before uninstalling, clearing data or moving devices. OS backup alone may not restore its key.

This encryption integration is not independently audited. Both native apps need physical-device testing before a release. Scaling adjusts quantities only; follow your machine's fill, sugar and alcohol guidelines.

## Build and checks

GitHub Actions runs TypeScript checks, functional tests and bundle exports for Android/iOS. A manual Android APK workflow is provided. `eas.json` contains optional cloud-build profiles; Expo hosting/cloud builds are not required and no service has been provisioned. Signing credentials are never committed. Physical iPhone distribution requires appropriate Apple signing/provisioning; store/TestFlight distribution needs the relevant developer membership.

## Licence

MIT. Your recipes remain on your devices; they are not uploaded to this repository. Respect source authors' rights when sharing recipe content.
