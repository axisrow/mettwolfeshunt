# Откуда взяты движения

**[Matt Wolfe's AI Animal Channel](https://www.youtube.com/@mreflow)** · [Игра и управление](../../README.md) · [Покадровый просмотр](../../preview/Motion.html) · [Видео с пятью животными](../../preview/Gaits.mp4)

## Видео и разметка

В игре использованы измерения движения из опубликованных исследователями примеров видео. Исходные кадры исследовательских роликов в сборку и архив не включены. В проекте сохранены ссылки и координаты, по которым можно повторить расчёт.

| Материал | Что использовано |
| --- | --- |
| [Kirin / AiM3D](https://kirin-ani.github.io/#data) · [ролик с волком и кроликом](https://github.com/kirin-ani/kirin-ani.github.io/blob/main/video_assets/global_2.mp4) · [каталог по видам](https://download.cs.stanford.edu/viscam/AiM/AiM_full/index.html) | В верхнем левом фрагменте вручную отмечены 15 поз бегущего по снегу волка с кадра 0 по 43. В верхнем правом отмечена 21 поза белого кролика с кадра 37 по 97. Измерения сделаны по съёмке животных в верхней строке. |
| [MoCapAnything](https://animotionlab.github.io/MoCapAnything/) · [демонстрация](https://github.com/animotionlab/MoCapAnything/blob/main/static/images/output_videos/mocap_wild_grid_5s_side_by_side.mp4) | На 16 кадрах рыси овчарки сбоку отмечены таз, холка, глаз, запястье, скакательный сустав, лапы и уровень земли. Это дополнительный ориентир для рыси волка. |
| [BADJA](https://github.com/benjiebob/BADJA) · [разметка rs_dog](https://github.com/benjiebob/BADJA/blob/master/joint_annotations/rs_dog.json) | Из 78 кадров разметки бегущей собаки выбраны 15 точек. Два прохода лап в боковом ракурсе уточняют вынос и сгибание дистальных сегментов у псовых. Координаты развёрнуты по обеим осям. Авторские условия приведены в [BADJA-LICENSE.txt](BADJA-LICENSE.txt). |

[Animal-in-Motion](https://github.com/briannlongzhao/Animal-in-Motion) · [статья](https://arxiv.org/html/2511.01169v1) · [демонстрация](https://github.com/briannlongzhao/Animal-in-Motion/blob/main/assets/teaser_video.gif). Авторы описывают сбор видео животных с YouTube. Прямой доступ к кадрам на YouTube при подготовке игры был ограничен. Для разметки использованы указанные в таблице демонстрации, доступные через репозитории авторов. Адрес исходной публикации каждого фрагмента на YouTube не установлен. Полный архив AiM3D и предобученные модели исследователей для сборки не требуются.

У набора BADJA следующие авторы — Benjamin Biggs, Thomas Roddick, Andrew Fitzgibbon и Roberto Cipolla. [Creatures Great and SMAL — Recovering the Shape and Motion of Animals from Video](https://arxiv.org/abs/1811.05804), ACCV, 2018. Разметка распространяется по лицензии MIT.

[landmarks.json](landmarks.json) хранит ручную разметку и SHA-256 исходных записей. Номера декодированных кадров начинаются с нуля. Параметр `crop` задаёт левый верхний угол, ширину и высоту области в оригинале, затем сторону квадрата, на котором измерены координаты. Отсчёт идёт от верхнего левого угла, ось Y направлена вниз. В [canter.json](canter.json) сохранена обработанная выборка BADJA, ось Y направлена вверх. Пропущенные точки записаны как `null`.

## Открытые модели и скелетные анимации

Четыре исходных файла входят в проект на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

| Файл | Страница автора | Копия файла |
| --- | --- | --- |
| [Quaternius-Wolf.glb](Quaternius-Wolf.glb) | [Quaternius · Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html) | [Wolf.glb](https://github.com/trebeljahr/quaternius-showcase/blob/main/public/glb/animals_pack/Wolf.glb) |
| [Quaternius-Deer.glb](Quaternius-Deer.glb) | [Quaternius · Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html) | [Deer.glb](https://github.com/trebeljahr/quaternius-showcase/blob/main/public/glb/animals_pack/Deer.glb) |
| [Quaternius-Fox.glb](Quaternius-Fox.glb) | [Quaternius · Ultimate Animated Animal Pack](https://quaternius.com/packs/ultimateanimatedanimals.html) | [Fox.glb](https://github.com/trebeljahr/quaternius-showcase/blob/main/public/glb/animals_pack/Fox.glb) |
| [Dammer-Rabbit.blend](Dammer-Rabbit.blend) | [Rabbit · Čestmír Dammer, Kelgar](https://opengameart.org/content/rabbit-0) | [rabbit.blend](https://github.com/976971956/eco-rebirth/blob/main/assets/source/animals/rabbit/cc0_cdmir/rabbit.blend) |

Quaternius указывает CC0 на странице набора. [Лицензии файлов из зеркала](https://github.com/trebeljahr/quaternius-showcase/blob/main/LICENSES.md). В текстовом блоке License внутри BLEND указаны CC0 — Public Domain, автор Čestmír Dammer, идея Rick Hoppmann и Keppu.

Проверочные суммы SHA-256

```text
8382f3d3b97e2338d2fd26190ddcc095d34d642d0e97105bda807ec87ccfd534  Quaternius-Wolf.glb
b6558249bfb225313c35dd1b6c91d832b2031d064039bb6b3600a624a882a174  Quaternius-Deer.glb
1785e9ce836107276853a8a8183d7c6fa14e5befbd105d79be1fb7e38de9f446  Quaternius-Fox.glb
bb6deef1ee91b21380355138374cae87946451ce864502b1af68eb60f4750843  Dammer-Rabbit.blend
```

[Просмотрщик](../../preview/Motion.html) показывает оригиналы на вкладках **Исходники** и **Сравнить**. Blender вычисляет позы дважды за кадр. Для просмотра сохраняется геометрия тела, у кролика показана основная текстура без второго слоя меха. Моментальный переход с конца на начало одиночных клипов при повторе происходит только в просмотрщике.

## Перенос движения

Камера даёт одну проекцию животного. Волк бежит под углом к камере, а кролик снят немного сверху. По таким записям можно измерить последовательность опор, подъём таза и движение головы. Точную глубину и положения скрытых суставов приходится восстанавливать. Результат представляет собой ручную реконструкцию с подгонкой к игровому скелету.

- **Волк.** Галоп использует ритм движения корпуса, головы и передних лап по съёмке волка. Боковая съёмка псовых помогает восстановить перенос лап. Рысь построена на зеркальной работе двух диагональных пар с разницей в полцикла. При переходе между бегом и спринтом опорная лапа заканчивает шаг. Интервал до следующего касания корректируется в воздухе. Из модели Quaternius использованы `Walk`, `Gallop`, `Gallop_Jump`, `Idle`, `Idle_2_HeadLow`, `Attack` и `Eating`.
- **Повороты волка.** При нажатии ← или → волк переступает по дуге. Голова первой поворачивается в сторону движения, за ней плечи и таз. Во время бега игра запоминает место касания каждой лапы и удерживает её там до отталкивания. [Разворот на 180°](../../preview/Motion.html#turn) записан из игровой симуляции с нажатой клавишей ↓. Эту же последовательность воспроизводят Blender и GLB.
- **Заяц-беляк.** Подъём корпуса, сгибание спины, вынос лап и движение ушей восстановлены по прыжку белого кролика и движениям `Running`, `Sitting.000`, `Guarding` из модели Dammer. Прыжок с места адаптирован к непрерывному бегу. Передние лапы принимают вес с небольшим сдвигом, задние выносятся вперёд и при прямом беге отталкиваются вместе. На повороте корпус наклоняется, таз доворачивается, уши отстают.
- **Косуля.** Фазы движения корпуса и ног взяты из галопа оленя Quaternius и пересчитаны для другой длины ног, более лёгкого тела и игрового шага.
- **Кабан.** Для массивного корпуса, коротких ног и небольшого сгибания спины рассчитан свой цикл бега. Фазы опоры длиннее, чем у косули.
- **Лисица.** Галоп Quaternius объединён с траекториями псовых. Шаг короче, корпус расположен ниже, движение хвоста рассчитано отдельно.
- **Опоссум.** Собственная модель без исходной записи: низкий корпус, плоские ладони и стопы с растопыренными пальцами, голый хвост. Задняя пара отталкивается почти одновременно, передняя следует. Цикл рассчитан в [retarget.py](../retarget.py), как у кабана. Окрас и значок в меню рисует [coat.py](../coat.py) по тем же таблицам профиля, поэтому рисунок не может съехать с сетки. Вид занесён в игру отдельной охотой и не входит в обычный выбор добычи.

[tracking.py](../tracking.py) собирает плавные периодические кривые по точкам и оценкам фаз движения. [retarget.py](../retarget.py) подгоняет позы к длинам костей, ограничениям суставов и опоре о землю. В [strides.json](../../src/strides.json) хранятся длина цикла в метрах, начало и длительность опоры в долях цикла и вынос лап. Порядок лап — передняя левая, передняя правая, задняя левая, задняя правая. В опорной фазе лапа движется относительно корпуса назад со скоростью бега. Одни и те же фазы управляют позой, следами и индикатором в просмотрщике.

В [gaits.motion](../../assets/gaits.motion) записаны 29 углов в радианах и два смещения таза в метрах на позу. [animal.ts](../../src/animal.ts) добавляет боковые движения, повороты головы и коррекцию контакта с рельефом. В Blender экспортируются позы на ровной поверхности. Экспорт из игры в Blender односторонний. Для изменения кривых непосредственно в игре внесите изменения в скрипты расчёта или в [motion.ts](../../src/motion.ts) и пересоберите проект.

## Литература и дополнительные записи

- [Stott и др., 2026 · Mechanisms enabling cursorial hares to make abrupt turns](https://link.springer.com/article/10.1007/s42991-026-00566-7). Разбор резких поворотов зайцев на видео. Особенно полезны таблица 1 и рисунки 7 и 9.
- [Kraatz и др., 2021 · Lagomorpha as a Model Morphological System](https://www.frontiersin.org/journals/ecology-and-evolution/articles/10.3389/fevo.2021.636402/full). Работа конечностей и позвоночника зайцеобразных. [Kuznetsov и др., 2017](https://www.sciencedirect.com/science/article/pii/S1616504717300149). [Русскоязычный атлас, рисунок 4 с восемью кадрами поворота русака на снегу](https://www.biodiversity.ru/publications/books/ecoeducation/Smirin_Lagomorphs_2018_web.pdf#page=17).
- [Bertram и Gutmann](https://pmc.ncbi.nlm.nih.gov/articles/PMC2696142/) о галопе и механике опоры. [Belyaev и др.](https://onlinelibrary.wiley.com/doi/full/10.1111/joa.13955) о подвижности позвоночника.

Для дальнейшего сравнения сохранены ссылки на [погоню волков за зайцем, BBC Earth](https://www.youtube.com/watch?v=8lXMTp5vKJI), [бегущих зайцев](https://www.youtube.com/watch?v=-kwI552UNRY), [зайцев в замедленной съёмке](https://www.youtube.com/watch?v=hYnJkVZ1RJw), [волков](https://www.youtube.com/watch?v=VYlTVR4CWXg) и [европейского зайца на Pixabay](https://pixabay.com/videos/hare-european-hare-mammal-wildlife-137763/). Эти ролики не использовались для извлечения координат.

## Дополнительные наборы

Эти работы не вошли в игру. Ссылки сохранены для последующего сравнения и доработки.

- [Mountain Hare · tevy](https://tevy.dev/models/mountain-hare) — заяц-беляк в летней окраске. CC0. В комплекте покой и прыжок длиной полсекунды, рекомендовано передвижение со скоростью 4 м/с. [Версия v1, GLB](https://tevy.dev/models/mountain-hare/v1/lod0.glb).
- [Mountain hare · Animundo](https://animundo.app/animals/mountain_hare/) — заяц-беляк с пятью движениями, в том числе бегом. При использовании требуется указать автора и лицензию [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Файл GLB](https://animundo.app/animals/mountain_hare/mountain_hare.glb).
- [War Boar · GLB](https://github.com/founden-bot/free-rigged-game-characters/blob/main/war-boar/war-boar.glb) — просмотрена походка. Подходящий цикл бега отсутствует.
- [Wolf — Male, Fab](https://www.fab.com/listings/e0093c1d-05fc-4f13-bc4a-42a7a0817e66) · [видео с движениями](https://youtu.be/QLrJiKGU2kY). Набор платный.
- [Hare Family, Fab](https://www.fab.com/listings/f14a3b78-0bce-4f86-b7ed-24e415a93701) · [видео со взрослым зайцем](https://youtu.be/GljRBEIHrOs). Набор платный.

## Воспроизведение подготовки животных

Готовые сетки и циклы лежат в `assets`. Повторять следующие команды нужно только при изменениях в исходных моделях или способе переноса движений. Команды перезапишут соответствующие результаты экспорта. Перед работой сохраните свои изменения в отдельной копии. Скрипты запускаются из папки `wolf-hunt` и используют временную папку `work`.

В проверенном окружении использовались Python 3.12, Blender 4.3.2, Node.js 24.19 и пакеты из [requirements.txt](../requirements.txt). Для Python удобно использовать виртуальное окружение.

```sh
python3 -m pip install -r art/requirements.txt
npm ci
```

Следующие команды создают форму шести животных, скелеты и веса. Затем Blender при отключённом автозапуске встроенных скриптов вычисляет позы исходных моделей. Скрипт расчёта движений использует сохранённую разметку. Скачивать видео не требуется.

```sh
python3 art/sculpt.py
python3 art/wildlife.py
python3 art/coat.py
blender -b --disable-autoexec -t 3 --python-exit-code 1 -P art/export.py
for actor in wolf roe fox
do
  blender -b --disable-autoexec -t 2 --python-exit-code 1 -P art/capture.py -- "$actor"
done
blender -b --disable-autoexec -t 2 art/reference/Dammer-Rabbit.blend --python-exit-code 1 -P art/capture.py -- hare
python3 art/cache.py
OPENBLAS_NUM_THREADS=1 python3 art/retarget.py
npm run studio
```

Чтобы пересобрать одного зверя, не трогая остальные сетки и `art/Animals.blend`, назовите его после `--`: `blender -b -t 3 -P art/export.py -- opossum`, затем `python3 art/coat.py` и `python3 art/retarget.py opossum`. Последняя команда пересчитывает один расчётный цикл и заменяет только его запись в `assets/gaits.motion`. Опоссум не записывался в `Animals.blend`, `Animals-Motion.blend` и GLB: для этого нужен полный экспорт всех животных на Blender 4.3 и команды ниже. Записи исходников для просмотрщика привязаны к версии Blender, на которой сняты, поэтому при пересборке на другой версии берите их из готового `preview/Motion.html`, а не снимайте заново.

Для выгрузки текущих игровых движений в Blender и GLB достаточно файлов `assets`, `art/Animals.blend`, исходников и установленных зависимостей npm.

```sh
npm run poses
blender -b --disable-autoexec -t 2 art/Animals.blend --python-exit-code 1 -P art/bake.py
for actor in wolf hare roe boar fox
do
  blender -b --disable-autoexec -t 2 art/Animals-Motion.blend --python-exit-code 1 -P art/glb.py -- "$actor"
done
npm test
npm run build
```

Запекание проверяет сопоставление матриц костей Blender и игры на контрольных кадрах. Дополнительная проверка в [glb.test.mjs](../../checks/glb.test.mjs) импортирует GLB в Three.js и сравнивает координаты суставов каждого кадра при 60 кадрах в секунду. У коротких движений длительность округляется до ближайшего кадра.

Файл `Animals.blend` хранит основу для скульптинга. В `Animals-Motion.blend` и GLB попадает геометрия морды из [игры](../../src/faces.ts), а также глаза с окрашенными радужками, нос, усы, подушечки лап и копыта. Игра плавно смешивает две проекции шерсти. В GLB на участке, где преобладает вторая проекция, назначен отдельный материал. На границе материалов возможен более резкий переход цвета. Моргание, отдельные волоски, следы и подстройку лап под конкретный склон можно увидеть во время охоты.
