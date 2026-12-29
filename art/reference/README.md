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

## Как использованы движения

Волк в игре использует переработанные позы из `Walk`, `Gallop`, `Gallop_Jump`, `Idle`, `Idle_2_HeadLow`, `Attack` и `Eating`. Исходный шаг для рыси перестроен на диагональные пары лап. У зайца использованы `Running`, `Sitting.000` и `Guarding` кролика. Для модели беляка изменены амплитуда выноса задних лап, положение ушей и длина прыжка. Для каждого цикла зафиксирован порядок касания земли. В фазе опоры лапа движется относительно корпуса назад со скоростью бега, так что она остаётся на месте относительно земли.

При переносе на собственную геометрию учитываются длины сегментов, ограничения суставов и опора о землю. Результат хранится в `assets/gaits.motion` как массивы из 29 углов в радианах и двух смещений таза в метрах. Во время игры `src/animal.ts` добавляет боковые движения, повороты головы и коррекцию контакта с рельефом. В Blender экспортируются позы на ровной поверхности. Экспорт из игры в Blender односторонний. Для изменения кривых непосредственно в игре нужно внести изменения в `art/retarget.py` или `src/motion.ts` и пересобрать проект.

## Варианты для следующего сравнения

На момент проверки страницы следующих моделей были доступны, но среда сборки не могла скачать файлы GLB с этих двух сайтов. В архив они не включены.

- [Mountain Hare · tevy](https://tevy.dev/models/mountain-hare) — заяц-беляк в летней окраске. CC0. В комплекте покой и прыжок длиной полсекунды, рекомендовано передвижение со скоростью 4 м/с. [Версия v1, GLB](https://tevy.dev/models/mountain-hare/v1/lod0.glb).
- [Mountain hare · Animundo](https://animundo.app/animals/mountain_hare/) — заяц-беляк с пятью движениями, в том числе бегом. При использовании требуется указать автора и лицензию [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Файл GLB](https://animundo.app/animals/mountain_hare/mountain_hare.glb).

Коммерческие наборы для сравнения внешнего вида и пластики не приобретались. Их содержимое в проект не входит.

- [Wolf — Male, Fab](https://www.fab.com/listings/e0093c1d-05fc-4f13-bc4a-42a7a0817e66) · [видео с движениями](https://youtu.be/QLrJiKGU2kY).
- [Hare Family, Fab](https://www.fab.com/listings/f14a3b78-0bce-4f86-b7ed-24e415a93701) · [видео со взрослым зайцем](https://youtu.be/GljRBEIHrOs).

## Воспроизведение подготовки животных

Готовые сетки и циклы уже лежат в `assets`. Повторять следующие команды нужно только при изменениях в исходных моделях или способе переноса движений. Команды перезапишут соответствующие результаты экспорта. Перед работой сохраните свои изменения в отдельной копии. Скрипты запускаются из корня проекта и используют временную папку `work`.

В проверенном окружении использовались Python 3.12, Blender 4.3.2, Node.js 24.19 и пакеты из `art/requirements.txt`. Бинарные пакеты Python проще установить в виртуальном окружении.

```sh
python3 -m pip install -r art/requirements.txt
npm ci
```

Первая пара команд создаёт форму животных, скелеты и веса. Следующая пара вычисляет положения исходных костей в Blender при отключённом автозапуске встроенных скриптов. После этого можно рассчитать новые циклы и собрать просмотрщик.

```sh
python3 art/sculpt.py
blender -b --disable-autoexec -t 3 --python-exit-code 1 -P art/export.py
blender -b --disable-autoexec -t 2 --python-exit-code 1 -P art/capture.py -- wolf
blender -b --disable-autoexec -t 2 art/reference/Dammer-Rabbit.blend --python-exit-code 1 -P art/capture.py -- hare
python3 art/cache.py
OPENBLAS_NUM_THREADS=1 python3 art/retarget.py
npm run studio
```

Для выгрузки текущих игровых движений в Blender и GLB достаточно файлов `assets`, `art/Animals.blend`, исходников и установленных зависимостей npm.

```sh
npm run poses
blender -b --disable-autoexec -t 2 art/Animals.blend --python-exit-code 1 -P art/bake.py
blender -b --disable-autoexec -t 2 art/Animals-Motion.blend --python-exit-code 1 -P art/glb.py -- wolf
blender -b --disable-autoexec -t 2 art/Animals-Motion.blend --python-exit-code 1 -P art/glb.py -- hare
npm test
npm run build
```

Запекание проверяет сопоставление матриц костей Blender и игры на контрольных кадрах. Дополнительная проверка в `checks/glb.test.mjs` импортирует GLB в Three.js и сравнивает координаты суставов каждого кадра при 60 кадрах в секунду. У коротких движений длительность округляется до ближайшего кадра.
