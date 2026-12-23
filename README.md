# LitLoop Android

Android-приложение LitLoop на Expo и React Native.

## Скачать APK

Готовые сборки доступны на странице [Releases](https://github.com/driptamine/litloop-android/releases). Выберите `LitLoop-Android.apk` в разделе Assets. GitHub Actions собирает APK при отправке изменений в `main`. Готовый APK для установки подписывается существующим ключом LitLoop и публикуется в Releases.

APK с оригинальной подписью обновляет основное приложение LitLoop и сохраняет его данные.

## Разработка

```sh
npm ci
npx expo start
npx tsc --noEmit
npx expo lint
```
