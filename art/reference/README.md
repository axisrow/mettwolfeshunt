# Движения для «По следу»

Оба исходных файла предоставлены авторами на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Файл | Происхождение | Условия |
|---|---|---|
| Quaternius-Wolf.glb | [Quaternius · Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html) · [копия GLB](https://github.com/trebeljahr/quaternius-showcase/blob/main/public/glb/animals_pack/Wolf.glb) | Автор указывает CC0 на странице набора. [Лицензии копий](https://github.com/trebeljahr/quaternius-showcase/blob/main/LICENSES.md) |
| Dammer-Rabbit.blend | [Rabbit · Čestmír Dammer, Kelgar](https://opengameart.org/content/rabbit-0) · [копия BLEND](https://github.com/976971956/eco-rebirth/blob/main/assets/source/animals/rabbit/cc0_cdmir/rabbit.blend) | В текстовом блоке License внутри BLEND указаны CC0 — Public Domain, автор Čestmír Dammer, идея Rick Hoppmann и Keppu. |

Проверочные суммы SHA-256 исходных файлов

```text
8382f3d3b97e2338d2fd26190ddcc095d34d642d0e97105bda807ec87ccfd534  Quaternius-Wolf.glb
bb6deef1ee91b21380355138374cae87946451ce864502b1af68eb60f4750843  Dammer-Rabbit.blend
```

В просмотрщике `preview/Motion.html` видны исходные движения. Blender вычисляет позы дважды за кадр. Для просмотра сохраняется геометрия тела, у кролика показана основная текстура без второго слоя меха. Моментальный переход с конца на начало одиночных клипов при повторе происходит только в просмотрщике.

Для повторного экспорта из корня проекта установите зависимости npm, Blender 4.3 и NumPy, затем выполните следующие команды.

```sh
blender -b --disable-autoexec -t 2 -P art/capture.py -- wolf
blender -b --disable-autoexec -t 2 art/reference/Dammer-Rabbit.blend -P art/capture.py -- hare
python3 art/cache.py
node tools/studio.mjs
```

