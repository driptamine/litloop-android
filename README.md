# LitLoop Android

Android-приложение LitLoop на Expo и React Native.

## Скачать APK

Готовые сборки доступны на странице [Releases](https://github.com/driptamine/litloop-android/releases). Выберите `LitLoop-Android.apk` в разделе Assets. GitHub Actions собирает и подписывает APK при отправке изменений в `main`.

GitHub-сборка устанавливается как отдельное приложение LitLoop. У неё свой идентификатор пакета и отдельные данные.

## Разработка

```sh
npm ci
npx expo start
npx tsc --noEmit
npx expo lint
```
