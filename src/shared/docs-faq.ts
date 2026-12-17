// Generated from the documentation pages (docs.html / docs-en.html) by mkfaq.py: do not edit by hand.
// [number on the page (#q-N), category, question, answer]
export type FaqEntry = [number, string, string, string]
export const FAQ_RU: FaqEntry[] = [
[
1,
"install",
"AppleLauncher бесплатный?",
"Да, полностью. Все основные функции бесплатны. Код поддержки — добровольный и открывает только косметику и удобства."
],
[
2,
"install",
"Где скачать лаунчер?",
"Только на applelauncher.site/downloads или в выпусках на GitHub. Не скачивайте его с других сайтов."
],
[
3,
"install",
"Windows пишет «Windows защитил ваш компьютер». Это вирус?",
"Нет. SmartScreen предупреждает о любой программе без платной подписи сертификатом. Нажмите «Подробнее» → «Выполнить в любом случае». Код лаунчера открыт на GitHub."
],
[
4,
"install",
"Антивирус удаляет или блокирует лаунчер",
"Это ложное срабатывание на неподписанный файл. Добавьте папку лаунчера в исключения антивируса и скачайте установщик заново с официального сайта."
],
[
5,
"install",
"Работает ли лаунчер на Windows 7 или 8?",
"Нет. Нужна 64-битная Windows 10 или 11."
],
[
6,
"install",
"Есть ли 32-битная версия?",
"Нет, только 64-битная. Современная Minecraft и Java тоже требуют 64-битную систему."
],
[
7,
"install",
"Какой .dmg мне нужен: arm64 или x64?",
"Откройте меню Apple → «Об этом Mac». Если там «Чип Apple M1/M2/M3/M4…» — берите arm64. Если «Процессор Intel» — x64."
],
[
8,
"install",
"macOS не даёт открыть приложение",
"Нажмите на AppleLauncher в «Программах» правой кнопкой → «Открыть» → «Открыть». Если всё равно не открывается: Системные настройки → Конфиденциальность и безопасность → «Всё равно открыть»."
],
[
9,
"install",
"macOS пишет, что «AppleLauncher» повреждён",
"Так macOS помечает неподписанные приложения из интернета. В «Терминале» выполните xattr -cr /Applications/AppleLauncher.app и запустите снова."
],
[
10,
"install",
"Какой файл выбрать на Linux?",
".deb — для Debian, Ubuntu, Linux Mint и их потомков. AppImage — для всех остальных (Fedora, Arch, openSUSE и т. д.)."
],
[
11,
"install",
"AppImage не запускается",
"Сделайте файл исполняемым (chmod +x) и установите FUSE 2: sudo apt install libfuse2 или libfuse2t64 на новых Ubuntu. На других дистрибутивах пакет называется fuse2 или fuse-libs."
],
[
12,
"install",
"Можно ли установить лаунчер в другую папку или на другой диск?",
"Да, установщик Windows позволяет выбрать папку. А папку с игрой и сборками можно перенести в Настройки → Minecraft → Папка игры."
],
[
13,
"install",
"Нужно ли устанавливать Java?",
"Нет. Лаунчер сам скачает официальную Java от Mojang для каждой версии игры. Свою Java можно указать в настройках, если очень нужно."
],
[
14,
"install",
"Как обновить лаунчер?",
"На Windows — кнопка «Установить» в окне обновления или Настройки → Лаунчер → «Проверить сейчас». На macOS и Linux лаунчер откроет страницу новой версии: скачайте её и установите поверх."
],
[
15,
"install",
"Пропадут ли мои сборки при обновлении?",
"Нет. Сборки, миры, аккаунты, серверы и настройки сохраняются."
],
[
16,
"install",
"Новая версия лаунчера не запускается. Что делать?",
"Лаунчер сам предложит вернуться на прошлую рабочую версию. Если окно пустое, на экране ошибки есть кнопка «Вернуться к предыдущей версии». И напишите нам в поддержку."
],
[
17,
"install",
"Как отключить автопроверку обновлений?",
"Настройки → Лаунчер → Обновления → выключите «Проверять обновления»."
],
[
18,
"install",
"Как полностью удалить лаунчер со всеми данными?",
"Удалите программу, а затем папки с данными — их адреса для каждой системы в разделе «Удаление». Сначала сохраните нужные миры."
],
[
19,
"install",
"Можно ли пользоваться одновременно с официальным лаунчером или TLauncher?",
"Да. AppleLauncher хранит всё в своей папке и не трогает .minecraft. Сборки из Prism Launcher и TLauncher можно импортировать."
],
[
20,
"install",
"Как запускать лаунчер вместе с системой?",
"Настройки → Лаунчер → «Запускать при входе в систему»."
],
[
21,
"account",
"Нужна ли лицензия Minecraft?",
"Для игры на лицензионных серверах и смены скина — да, аккаунт Microsoft с купленной Minecraft: Java Edition. Для одиночной игры, LAN и серверов с online-mode=false можно использовать оффлайн-ник."
],
[
22,
"account",
"Безопасно ли входить через Microsoft?",
"Да. Вход проходит в вашем браузере на сайте Microsoft, лаунчер пароль не видит. Токены хранятся зашифрованными на вашем компьютере."
],
[
23,
"account",
"Вход через Microsoft не завершается",
"Не закрывайте браузер, пока не увидите сообщение об успехе. Проверьте, что на аккаунте куплена Java Edition и создан профиль игрока на minecraft.net. Временно отключите VPN или прокси, если они есть."
],
[
24,
"account",
"Пишет, что игра не куплена, хотя я покупал",
"Возможно, вы вошли не в тот аккаунт Microsoft или купили только Bedrock Edition. Проверьте на minecraft.net, что Java Edition есть на этом аккаунте и у него задан ник."
],
[
25,
"account",
"Можно ли добавить несколько аккаунтов?",
"Да. Нажмите на карточку аккаунта внизу боковой панели — там список аккаунтов, добавление и переключение."
],
[
26,
"account",
"Как сменить скин?",
"Карточка аккаунта → Скины → «Загрузить PNG». Выберите модель: классическая или тонкая. В гардеробе можно хранить несколько скинов."
],
[
27,
"account",
"Почему у оффлайн-ника нет скина?",
"Скины хранятся на серверах Mojang и привязаны к лицензионному аккаунту. Оффлайн-ник показывает стандартный скин."
],
[
28,
"account",
"Чем аккаунт сайта отличается от аккаунта Microsoft?",
"Аккаунт Microsoft нужен для игры. Аккаунт applelauncher.site — для форума, друзей, чатов, сборок от игроков, облака и кода поддержки на всех ваших компьютерах."
],
[
29,
"account",
"Как войти в аккаунт сайта в лаунчере?",
"Настройки → Аккаунт → «Войти через сайт». Откроется сайт с вопросом «Разрешить этому устройству?» — нажмите «Разрешить», и лаунчер войдёт сам, без пароля."
],
[
30,
"account",
"Я забыл пароль от аккаунта сайта",
"Напишите в поддержку с почты, на которую зарегистрирован аккаунт, — поможем вернуть доступ."
],
[
31,
"game",
"Первый запуск идёт очень долго",
"В первый раз лаунчер скачивает игру, библиотеки, ресурсы и Java — это сотни мегабайт. Потом запуск занимает секунды. Прогресс виден в верхней полосе."
],
[
32,
"game",
"Загрузка застряла или идёт с ошибками",
"Проверьте интернет, отключите VPN и повторите. Все файлы проверяются по хешу, поэтому повреждённые докачаются заново. Поможет и Настройки → Дополнительно → Проверка файлов."
],
[
33,
"game",
"Игра вылетает сразу после запуска",
"Лаунчер покажет окно сбоя с причиной и кнопками исправления. Чаще всего виноваты несовместимый мод, нехватка памяти или старый драйвер видеокарты."
],
[
34,
"game",
"Ошибка про OpenGL или «Pixel format not accelerated»",
"Обновите драйвер видеокарты с сайта NVIDIA, AMD или Intel. На ноутбуках с двумя видеокартами выберите для Java дискретную в настройках графики Windows."
],
[
35,
"game",
"Сколько памяти выделять игре?",
"Ванилле хватает 2–4 ГБ, средним сборкам 4–6 ГБ, большим 6–10 ГБ. Не отдавайте игре больше половины ОЗУ компьютера. В настройках сборки лаунчер сам подскажет значение под ваш ПК и число модов."
],
[
36,
"game",
"Что такое профиль производительности?",
"Готовые настройки памяти и Java: «Авто» подбирает их по числу модов и объёму ОЗУ, «Слабый ПК» экономит память для систем с 4–8 ГБ, «Максимум» — для мощных ПК. «Вручную» — всё задаёте сами."
],
[
37,
"game",
"У меня слабый компьютер. Как поднять FPS?",
"Выберите профиль «Слабый ПК» и нажмите «Ускорить сборку» — лаунчер поставит проверенные моды оптимизации (например, Sodium) под вашу версию. Счётчик FPS можно включить в игре."
],
[
38,
"game",
"Как поставить свою Java?",
"Настройки → Minecraft → Java: укажите путь к java/javaw. Если игра после этого не запускается, окно сбоя предложит сбросить путь обратно на автоматический."
],
[
39,
"game",
"Где лежат миры, скриншоты и журналы?",
"У каждой сборки своя папка. На главной → «Ещё» → «Папка сборки». Миры — в saves, скриншоты — в screenshots, журналы — в logs."
],
[
40,
"game",
"Как перенести миры из обычного Minecraft?",
"Скопируйте папку мира из .minecraft/saves в папку saves нужной сборки (откройте её через «Папка сборки»)."
],
[
41,
"game",
"Как закрыть лаунчер, не закрывая игру?",
"При закрытии окна во время игры выберите «Оставить в трее». Можно также включить «Скрывать после запуска игры» в настройках."
],
[
42,
"game",
"Можно ли запустить две сборки одновременно?",
"Пока одна сборка запущена, лаунчер не даёт запустить другую — чтобы не мешать друг другу. Закройте игру и запустите нужную."
],
[
43,
"game",
"Как запустить игру с телефона?",
"Откройте applelauncher.site/remote на телефоне, войдите в тот же аккаунт сайта и нажмите «Отправить запрос на ПК». Лаунчер один раз спросит разрешение."
],
[
44,
"game",
"Есть ли снапшоты и старые версии?",
"Да, в «Сборки → Версии игры» есть все релизы и снапшоты. Очень старые alpha и beta скрыты."
],
[
45,
"mods",
"Чем отличаются Fabric, Forge, NeoForge и Quilt?",
"Это загрузчики модов. Fabric и Quilt — лёгкие, быстро выходят на новые версии. Forge — классика для больших модов на старых версиях. NeoForge — современный Forge для новых версий. Мод работает только со своим загрузчиком."
],
[
46,
"mods",
"Как установить мод?",
"Выберите сборку с загрузчиком → «Дополнения» → «Каталог» → найдите мод → «Установить». Нужные библиотеки поставятся сами."
],
[
47,
"mods",
"Почему мода нет в каталоге?",
"Каталог показывает только то, что подходит к версии и загрузчику сборки. Включите «Все версии игры» или проверьте, что у сборки правильный загрузчик. Каталог лаунчера — Modrinth."
],
[
48,
"mods",
"Как поставить мод с CurseForge или из файла?",
"Откройте папку сборки и положите .jar в папку mods. Целую сборку с CurseForge можно импортировать по ссылке."
],
[
49,
"mods",
"Как поставить старую версию мода?",
"На странице мода нажмите «Выбрать версию». Уже установленный мод тоже можно переключить на другую версию."
],
[
50,
"mods",
"Как обновить все моды сразу?",
"В «Дополнениях» → «Обновления» для одной сборки или «Обновить всё» в «Сборках» для всех. Перед обновлением делается снимок, так что откатиться можно в один клик."
],
[
51,
"mods",
"После обновления модов игра не запускается",
"Окно сбоя предложит «Вернуть как до обновления модов» — это восстановит снимок. Или откройте снимки сборки и выберите нужный."
],
[
52,
"mods",
"Как установить шейдеры?",
"«Дополнения» → вкладка «Шейдеры» → установите любой. Лаунчер сам добавит Iris или Oculus. Включаются шейдеры в игре: Настройки → Настройки графики → Пакеты шейдеров."
],
[
53,
"mods",
"Как установить ресурспак или датапак?",
"«Дополнения» → вкладки «Ресурспаки» или «Датапаки». Датапак ставится в мир, который вы выберете."
],
[
54,
"mods",
"Как импортировать сборку?",
"«Сборки» → «Импорт»: файл .mrpack, .zip или .applepack, код сборки, ссылка на Modrinth или CurseForge, папка Prism Launcher или TLauncher."
],
[
55,
"mods",
"Импорт CurseForge: «часть модов нужно скачать вручную»",
"Некоторые авторы запрещают скачивание своих модов сторонними программами. Лаунчер покажет список и ссылки: скачайте эти файлы и положите в папку mods."
],
[
56,
"mods",
"Как поделиться своей сборкой?",
"«Экспорт в .mrpack» — файл для друга или другого лаунчера. «Опубликовать» — сборка появится на вкладке «От игроков» и на сайте (нужен аккаунт сайта)."
],
[
57,
"mods",
"Что такое снимок сборки?",
"Копия модов сборки и их настроек. Делается сама перед обновлением модов, можно сделать вручную. Восстановление возвращает сборку в то состояние."
],
[
58,
"mods",
"Что делает «Проверка сборки»?",
"Ищет одинаковые моды, известные конфликты и недостающие зависимости и предлагает исправления."
],
[
59,
"mods",
"Как выключить мод, не удаляя?",
"В списке установленных снимите переключатель. Файл переименовывается в .jar.disabled и не загружается игрой."
],
[
60,
"mods",
"Как работает ИИ-ассистент и платный ли он?",
"Бесплатный. Он подбирает моды по настоящему каталогу Modrinth и ничего не ставит без вашего подтверждения. У общего бесплатного ключа есть суточный лимит — если он закончился, добавьте свой бесплатный ключ OpenRouter в Настройки → Дополнительно."
],
[
61,
"mods",
"ИИ пишет «Дневной лимит исчерпан»",
"Подождите до завтра или создайте свой ключ: войдите на openrouter.ai, нажмите Create Key, скопируйте ключ sk-or-v1-… и вставьте его в подсказку под ошибкой или в настройки."
],
[
62,
"mods",
"Как сменить картинку сборки?",
"В карточке сборки — «Сменить иконку»: выберите из списка, возьмите иконку одного из модов или загрузите свою картинку."
],
[
63,
"server",
"Как зайти на сервер с модами?",
"Добавьте сервер в «Серверы» и нажмите «Войти»: лаунчер предложит подходящую сборку. Для своего сервера из «Хостинга» кнопка «Играть на этом сервере» сама соберёт клиент с теми же модами."
],
[
64,
"server",
"Как создать свой сервер?",
"«Хостинг» → «Новый сервер» → ответьте на вопросы квиза или выберите ядро в режиме эксперта, примите EULA и нажмите «Создать сервер». Лаунчер скачает ядро и Java сам."
],
[
65,
"server",
"Какое ядро выбрать?",
"Без модов — Paper (быстрый, поддерживает плагины). Моды — Fabric для новых версий и лёгких модов, Forge/NeoForge для больших модов. Моды и плагины одновременно — Mohist или Youer. Квиз выберет сам."
],
[
66,
"server",
"Как друзьям зайти на мой сервер из другой сети?",
"Включите «Доступ через интернет · Playit», привяжите агент на playit.gg (бесплатно) и отправьте друзьям адрес. Роутер и белый IP не нужны. Подробная инструкция есть прямо в «Хостинге»."
],
[
67,
"server",
"У друга ошибка «getsockopt» или «Connection timed out»",
"Нажмите «Проверить» в «Видят ли меня друзья?». Убедитесь, что сервер запущен и адрес Playit отвечает. Попросите друга подключиться по числовому адресу IP:порт из панели playit.gg вместо доменного имени."
],
[
68,
"server",
"Мой компьютер должен быть включён, пока играют друзья?",
"Да. Сервер работает на вашем ПК: компьютер, лаунчер и сервер должны работать, а ПК не должен засыпать."
],
[
69,
"server",
"Сколько памяти дать серверу?",
"Для пары игроков в ванилле — 2–3 ГБ, для компании с плагинами — 4–6 ГБ, для модов — 6–10 ГБ. Квиз подберёт по числу игроков, а лаунчер покажет, сколько памяти в компьютере."
],
[
70,
"server",
"Как сделать бэкап мира сервера?",
"Вкладка «Бэкапы» → создать копию. Откат — одной кнопкой. Во вкладке «Расписание» можно включить автобэкапы каждые несколько часов."
],
[
71,
"server",
"Как перенести мир на сервер?",
"Вкладка «Мир»: загрузите папку или ZIP (можно перетащить), возьмите мир из своей одиночной сборки или создайте новый с сидом."
],
[
72,
"server",
"Как выдать себе оператора или забанить игрока?",
"Вкладка «Игроки»: нажмите на игрока, чтобы открыть его окно. Там же списки операторов, белого списка и банов с причинами."
],
[
73,
"server",
"Как включить PvP, сохранение вещей после смерти и т. п.?",
"Вкладка «Мир» → правила игры переключателями. Правила сохраняются и ставятся при каждом запуске."
],
[
74,
"server",
"Можно ли запускать сервер по расписанию?",
"Да. «Расписание»: запуск по дням и часам, остановка ночью, ночной перезапуск с предупреждением игроков за 5 минут, остановка, если никто не играет."
],
[
75,
"server",
"Что такое «Играем вместе»?",
"Выберите дату, время и друзей — им придёт приглашение в чат с кнопками «Приду» и «Не смогу». Тем, кто придёт, за 10 минут придёт напоминание, а сервер может запуститься сам."
],
[
76,
"server",
"Сервер лагает. Как понять почему?",
"Смотрите панель нагрузки рядом с консолью: TPS ниже 20 значит, что сервер не успевает. Дайте ему больше памяти, уменьшите дальность прорисовки в настройках сервера или уберите тяжёлые моды."
],
[
77,
"server",
"Можно ли поставить на сервер плагины и моды из каталога?",
"Да, вкладка «Моды и плагины» ищет по Modrinth то, что подходит к ядру и версии сервера."
],
[
78,
"friends",
"Как добавить друга?",
"Войдите в аккаунт сайта, откройте «Друзья» и добавьте игрока по нику с форума. Он получит заявку."
],
[
79,
"friends",
"Как зайти к другу в игру?",
"Если друг на сервере — кнопка «Присоединиться» в «Друзьях» поставит ту же сборку и запустит игру прямо на этот сервер. Друг должен включить «Разрешить друзьям присоединяться»."
],
[
80,
"friends",
"Друг играет в одиночном мире. Как к нему зайти?",
"Нажмите «Попросить открыть мир». Друг получит кнопку «Открыть мир»: лаунчер добавит ему бесплатный мод e4mc, и мир станет доступен по адресу из интернета."
],
[
81,
"friends",
"Видят ли друзья адрес моего домашнего сервера?",
"Нет. Локальные и домашние адреса никогда не передаются. Друзья видят только публичные серверы, и только если вы это разрешили."
],
[
82,
"friends",
"Как скрыть, что я в сети?",
"«Друзья» → «Скрывать мой статус». Друзья не увидят, что вы в лаунчере и во что играете."
],
[
83,
"friends",
"Какие файлы можно отправлять в чат?",
"Фото, видео, аудио и любые файлы до 20 МБ, голосовые сообщения и видеокружки, опросы и эмодзи."
],
[
84,
"friends",
"Как создать группу?",
"«Чаты» → «+». В группе до 50 друзей. Создатель может переименовать её и добавлять или удалять участников."
],
[
85,
"friends",
"Как ответить, переслать или закрепить сообщение?",
"Нажмите на сообщение правой кнопкой: ответить, копировать, переслать, закрепить, изменить, сохранить или выбрать несколько."
],
[
86,
"friends",
"Как получать уведомления в Telegram?",
"Привяжите Telegram в аккаунте на сайте, затем включите уведомления в «Друзьях». Бот напишет, когда игра упала или друг начал играть, пока лаунчер свёрнут."
],
[
87,
"friends",
"Как отправить скриншот другу?",
"Откройте скриншот на весь экран и нажмите «Отправить в чат», или скопируйте его правой кнопкой и вставьте в любой чат."
],
[
88,
"support",
"Что даёт код поддержки?",
"Эксклюзивные темы, фон главного экрана, плащ в игре, бета-версии, облачную копию, звуки интерфейса, заставку, теги скриншотов, цвет ника и рамку на форуме. Все основные функции остаются бесплатными."
],
[
89,
"support",
"Где купить код?",
"У бота @applelauncherbot в Telegram или через @applelaunchersupport."
],
[
90,
"support",
"Куда вводить код?",
"Настройки → Лаунчер → «Поддержка проекта» или раздел «Косметика». Если вы вошли в аккаунт сайта, код работает на всех ваших компьютерах. Проверить код можно в кабинете."
],
[
91,
"support",
"Кто видит мой плащ?",
"Все игроки, у которых стоит мод AppleLauncher Capes. Он сам добавляется в новые сборки Fabric для Minecraft 1.20.2 и новее."
],
[
92,
"support",
"Как включить бета-версии?",
"«Косметика» → «Бета-версии». Лаунчер будет проверять беты при запуске и каждые три часа."
],
[
93,
"support",
"Что сохраняет облако?",
"Настройки, серверы, сборки с точными версиями модов и миры. На другом компьютере войдите в тот же аккаунт и нажмите «Восстановить»."
],
[
94,
"support",
"Можно ли поддержать проект иначе?",
"Да: расскажите друзьям, ставьте звезду на GitHub, пишите идеи и ошибки на форуме."
],
[
95,
"other",
"Есть ли английский язык?",
"Да. Настройки → Оформление → Язык: русский или английский."
],
[
96,
"other",
"Как сменить тему или цвета?",
"Настройки → Оформление → Тема: 36 вариантов, включая OLED, высокий контраст, сезонные и темы миров Minecraft. Эффект окна Mica и стекло работают на поддерживаемых версиях Windows."
],
[
97,
"other",
"Интерфейс слишком мелкий или крупный",
"Настройки → Оформление → Масштаб интерфейса."
],
[
98,
"other",
"Какие данные собирает лаунчер?",
"Никакой рекламы и слежки. Отчёт об ошибке отправляется только с вашего согласия и без имени пользователя, папок и почты. Можно выбрать «Никогда» в Настройки → Лаунчер → Отчёты об ошибках."
],
[
99,
"other",
"Открыт ли исходный код?",
"Да, под лицензией MIT: github.com/ssearazer/applelauncher."
],
[
100,
"other",
"Это официальный лаунчер Mojang?",
"Нет. AppleLauncher — независимый проект и не связан с Mojang и Microsoft. Игра скачивается с официальных серверов."
],
[
101,
"other",
"Как очистить кэш?",
"Настройки → Дополнительно → Кэш → «Очистить». Сборки и миры это не трогает."
],
[
102,
"other",
"Где посмотреть журнал игры?",
"На главной → «Журнал игры» или папка сборки → logs/latest.log. Его стоит приложить, когда пишете в поддержку."
],
[
103,
"other",
"Как сообщить об ошибке или предложить идею?",
"Напишите в поддержку в Telegram, боту @applelauncherbot, на почту applelaunchersupport@gmail.com или на форуме. Приложите журнал игры и скриншот ошибки."
],
[
104,
"other",
"Где следить за новостями?",
"В Telegram-канале и в выпусках на GitHub."
]
]
export const FAQ_EN: FaqEntry[] = [
[
1,
"install",
"Is AppleLauncher free?",
"Yes, completely. All main features are free. A supporter code is voluntary and only unlocks cosmetics and extras."
],
[
2,
"install",
"Where do I download the launcher?",
"Only from applelauncher.site/downloads or the GitHub releases. Don't download it from other sites."
],
[
3,
"install",
"Windows says “Windows protected your PC”. Is it a virus?",
"No. SmartScreen warns about any program without a paid code signing certificate. Click “More info” → “Run anyway”. The launcher's code is open on GitHub."
],
[
4,
"install",
"My antivirus deletes or blocks the launcher",
"It's a false positive on an unsigned file. Add the launcher folder to your antivirus exceptions and download the installer again from the official site."
],
[
5,
"install",
"Does it work on Windows 7 or 8?",
"No. You need 64-bit Windows 10 or 11."
],
[
6,
"install",
"Is there a 32-bit version?",
"No, 64-bit only. Modern Minecraft and Java need a 64-bit system too."
],
[
7,
"install",
"Which .dmg do I need: arm64 or x64?",
"Open Apple menu → About This Mac. If it says “Chip Apple M1/M2/M3/M4…”, take arm64. If it says “Processor Intel”, take x64."
],
[
8,
"install",
"macOS won't open the app",
"Right-click AppleLauncher in Applications → Open → Open. If it still doesn't open: System Settings → Privacy & Security → “Open Anyway”."
],
[
9,
"install",
"macOS says “AppleLauncher” is damaged",
"That's how macOS marks unsigned apps from the internet. Run xattr -cr /Applications/AppleLauncher.app in Terminal and open it again."
],
[
10,
"install",
"Which file do I pick on Linux?",
".deb for Debian, Ubuntu, Linux Mint and their derivatives. AppImage for everything else (Fedora, Arch, openSUSE and so on)."
],
[
11,
"install",
"The AppImage doesn't start",
"Make it executable (chmod +x) and install FUSE 2: sudo apt install libfuse2, or libfuse2t64 on newer Ubuntu. On other distributions the package is called fuse2 or fuse-libs."
],
[
12,
"install",
"Can I install it to another folder or drive?",
"Yes, the Windows installer lets you choose the folder. The game and modpacks folder can be moved in Settings → Minecraft → Game folder."
],
[
13,
"install",
"Do I need to install Java?",
"No. The launcher downloads Mojang's official Java for each game version. You can set your own Java in settings if you really need to."
],
[
14,
"install",
"How do I update the launcher?",
"On Windows, click Install in the update window or Settings → Launcher → “Check now”. On macOS and Linux the launcher opens the release page: download it and install over the old one."
],
[
15,
"install",
"Will I lose my modpacks when updating?",
"No. Modpacks, worlds, accounts, servers and settings are kept."
],
[
16,
"install",
"The new launcher version doesn't start. What now?",
"The launcher offers to go back to the previous working version. If the window is empty, the error screen has a “Go back to the previous version” button. And tell us in support."
],
[
17,
"install",
"How do I turn off automatic update checks?",
"Settings → Launcher → Updates → turn off “Check for updates”."
],
[
18,
"install",
"How do I remove the launcher with all its data?",
"Uninstall the app, then delete the data folders listed in Uninstalling. Save the worlds you want first."
],
[
19,
"install",
"Can I use it alongside the official launcher or TLauncher?",
"Yes. AppleLauncher keeps everything in its own folder and doesn't touch .minecraft. Prism Launcher and TLauncher instances can be imported."
],
[
20,
"install",
"How do I start the launcher with the system?",
"Settings → Launcher → “Start at login”."
],
[
21,
"account",
"Do I need to own Minecraft?",
"For online-mode servers and changing your skin, yes: a Microsoft account with Minecraft: Java Edition. For single player, LAN and servers with online-mode=false you can use an offline nickname."
],
[
22,
"account",
"Is signing in with Microsoft safe?",
"Yes. You sign in on Microsoft's site in your browser; the launcher never sees the password. Tokens are stored encrypted on your computer."
],
[
23,
"account",
"Microsoft sign-in doesn't finish",
"Keep the browser open until you see the success message. Check that the account owns Java Edition and has a player profile on minecraft.net. Turn off VPN or proxy for a moment if you use one."
],
[
24,
"account",
"It says I don't own the game, but I bought it",
"You may have signed in to another Microsoft account or bought only Bedrock Edition. Check on minecraft.net that this account has Java Edition and a player name."
],
[
25,
"account",
"Can I add several accounts?",
"Yes. Click the account card at the bottom of the sidebar: the account list, adding and switching are there."
],
[
26,
"account",
"How do I change my skin?",
"Account card → Skins → “Upload PNG”. Choose the classic or slim model. The wardrobe keeps several skins."
],
[
27,
"account",
"Why doesn't an offline nickname have a skin?",
"Skins live on Mojang's servers and belong to a licensed account. An offline nickname shows the default skin."
],
[
28,
"account",
"How is the website account different from the Microsoft account?",
"The Microsoft account is for playing. The applelauncher.site account is for the forum, friends, chats, player modpacks, cloud and your supporter code on all your computers."
],
[
29,
"account",
"How do I sign in to the website account in the launcher?",
"Settings → Account → “Sign in with the site”. The site asks “Authorize this device?” — click Authorize and the launcher signs in by itself, no password."
],
[
30,
"account",
"I forgot my website account password",
"Write to support from the email the account is registered to, and we'll help you get back in."
],
[
31,
"game",
"The first launch takes a long time",
"The first time the launcher downloads the game, libraries, assets and Java — hundreds of megabytes. After that it starts in seconds. Progress shows in the top bar."
],
[
32,
"game",
"The download is stuck or fails",
"Check your connection, turn off VPN and try again. All files are checked by hash, so damaged ones download again. Settings → Advanced → File check helps too."
],
[
33,
"game",
"The game crashes right after starting",
"The launcher shows a crash window with the reason and fix buttons. Usually it's an incompatible mod, not enough memory or an old graphics driver."
],
[
34,
"game",
"An OpenGL or “Pixel format not accelerated” error",
"Update your graphics driver from NVIDIA, AMD or Intel. On laptops with two GPUs, pick the dedicated one for Java in Windows graphics settings."
],
[
35,
"game",
"How much memory should I give the game?",
"Vanilla needs 2–4 GB, medium modpacks 4–6 GB, big ones 6–10 GB. Don't give the game more than half your RAM. Modpack settings suggest an amount for your PC and number of mods."
],
[
36,
"game",
"What is a performance profile?",
"Ready memory and Java settings: Auto picks them by number of mods and RAM, Weak PC saves memory on 4–8 GB systems, Maximum is for powerful PCs, Manual lets you set everything."
],
[
37,
"game",
"My PC is weak. How do I get more FPS?",
"Choose the Weak PC profile and press “Speed up” — the launcher adds proven optimization mods (such as Sodium) for your version. You can turn on the in-game FPS counter."
],
[
38,
"game",
"How do I use my own Java?",
"Settings → Minecraft → Java: set the path to java/javaw. If the game stops starting, the crash window offers to reset the path to automatic."
],
[
39,
"game",
"Where are worlds, screenshots and logs?",
"Each modpack has its own folder: Home → More → Modpack folder. Worlds are in saves, screenshots in screenshots, logs in logs."
],
[
40,
"game",
"How do I move worlds from regular Minecraft?",
"Copy the world folder from .minecraft/saves into the saves folder of the modpack (open it with “Modpack folder”)."
],
[
41,
"game",
"How do I close the launcher but keep the game running?",
"When you close the window during a game, choose “Keep in tray”. You can also turn on “Hide after the game starts” in settings."
],
[
42,
"game",
"Can I run two modpacks at the same time?",
"While one modpack runs, the launcher doesn't start another so they don't get in each other's way. Close the game and start the other one."
],
[
43,
"game",
"How do I start the game from my phone?",
"Open applelauncher.site/remote on your phone, sign in to the same website account and press “Send request to the PC”. The launcher asks for permission once."
],
[
44,
"game",
"Are snapshots and old versions available?",
"Yes, Modpacks → Game versions lists every release and snapshot. Very old alpha and beta versions are hidden."
],
[
45,
"mods",
"What's the difference between Fabric, Forge, NeoForge and Quilt?",
"They are mod loaders. Fabric and Quilt are light and get new versions fast. Forge is the classic for big mods on older versions. NeoForge is the modern Forge for new versions. A mod works only with its own loader."
],
[
46,
"mods",
"How do I install a mod?",
"Pick a modpack with a loader → Add-ons → Catalog → find the mod → Install. Required libraries install by themselves."
],
[
47,
"mods",
"Why isn't a mod in the catalog?",
"The catalog shows only what fits the modpack's version and loader. Turn on “All game versions” or check the modpack has the right loader. The catalog is Modrinth."
],
[
48,
"mods",
"How do I add a mod from CurseForge or a file?",
"Open the modpack folder and put the .jar into mods. A whole CurseForge modpack can be imported by link."
],
[
49,
"mods",
"How do I install an older mod version?",
"Click “Choose version” on the mod's page. An installed mod can be switched to another version too."
],
[
50,
"mods",
"How do I update all mods at once?",
"Add-ons → Updates for one modpack, or “Update all” in Modpacks for all of them. A snapshot is taken first, so you can roll back in one click."
],
[
51,
"mods",
"The game won't start after updating mods",
"The crash window offers “Roll back to before the mod update”, which brings back the snapshot. Or open the modpack's snapshots and pick one."
],
[
52,
"mods",
"How do I install shaders?",
"Add-ons → Shaders → install any. The launcher adds Iris or Oculus by itself. Turn shaders on in the game: Options → Video Settings → Shader Packs."
],
[
53,
"mods",
"How do I install a resource pack or datapack?",
"Add-ons → the Resource packs or Datapacks tab. A datapack goes into the world you pick."
],
[
54,
"mods",
"How do I import a modpack?",
"Modpacks → Import: a .mrpack, .zip or .applepack file, a modpack code, a Modrinth or CurseForge link, or a Prism Launcher or TLauncher folder."
],
[
55,
"mods",
"CurseForge import: “some mods must be downloaded by hand”",
"Some authors don't allow third-party apps to download their mods. The launcher lists them with links: download those files and put them into mods."
],
[
56,
"mods",
"How do I share my modpack?",
"“Export as .mrpack” makes a file for a friend or another launcher. Publish puts it on the From players tab and on the website (needs a website account)."
],
[
57,
"mods",
"What is a modpack snapshot?",
"A copy of the modpack's mods and their settings. Taken automatically before updating mods, or by hand. Restoring brings the modpack back to that state."
],
[
58,
"mods",
"What does Pack check do?",
"Looks for duplicate mods, known conflicts and missing dependencies and suggests fixes."
],
[
59,
"mods",
"How do I turn a mod off without deleting it?",
"Flip its switch in the installed list. The file is renamed to .jar.disabled and the game doesn't load it."
],
[
60,
"mods",
"How does the AI assistant work, and is it paid?",
"It's free. It picks mods from the real Modrinth catalog and installs nothing without your confirmation. The shared free key has a daily limit — if it runs out, add your own free OpenRouter key in Settings → Advanced."
],
[
61,
"mods",
"The AI says the daily limit is used up",
"Wait until tomorrow or make your own key: sign in on openrouter.ai, click Create Key, copy the sk-or-v1-… key and paste it into the hint under the error or into settings."
],
[
62,
"mods",
"How do I change a modpack's picture?",
"On the modpack card, “Change icon”: pick one from the list, take one of its mods' icons or upload your own picture."
],
[
63,
"server",
"How do I join a server with mods?",
"Add the server in Servers and click Join: the launcher suggests a matching modpack. For your own Hosting server, “Play on this server” builds a client with the same mods."
],
[
64,
"server",
"How do I create my own server?",
"Hosting → New server → answer the quiz or pick a core in expert mode, accept the EULA and click Create server. The launcher downloads the core and Java."
],
[
65,
"server",
"Which core should I choose?",
"No mods — Paper (fast, supports plugins). Mods — Fabric for new versions and light mods, Forge/NeoForge for big mods. Mods and plugins together — Mohist or Youer. The quiz chooses for you."
],
[
66,
"server",
"How do friends from another network join my server?",
"Turn on “Internet access · Playit”, link the agent on playit.gg (free) and send friends the address. No router setup or public IP needed. A detailed guide is right in Hosting."
],
[
67,
"server",
"My friend gets “getsockopt” or “Connection timed out”",
"Click Check in “Can my friends see me?”. Make sure the server is running and the Playit address answers. Ask your friend to connect by the numeric IP:port from the playit.gg dashboard instead of the domain name."
],
[
68,
"server",
"Does my computer have to stay on while friends play?",
"Yes. The server runs on your PC: the computer, launcher and server must keep running, and the PC must not go to sleep."
],
[
69,
"server",
"How much memory should the server get?",
"2–3 GB for a couple of players in vanilla, 4–6 GB for a group with plugins, 6–10 GB for mods. The quiz picks by number of players and shows how much RAM your PC has."
],
[
70,
"server",
"How do I back up the server world?",
"Backups tab → make a copy. Roll back in one click. In Schedule you can turn on automatic backups every few hours."
],
[
71,
"server",
"How do I move a world to the server?",
"World tab: upload a folder or ZIP (drag and drop works), take a world from your single player modpack, or create a new one with a seed."
],
[
72,
"server",
"How do I make myself operator or ban a player?",
"Players tab: click a player to open their window. Operator, whitelist and ban lists with reasons are there too."
],
[
73,
"server",
"How do I turn on PvP, keep inventory and so on?",
"World tab → game rules as switches. Rules are saved and applied on every start."
],
[
74,
"server",
"Can the server run on a schedule?",
"Yes. Schedule: start by day and time, stop at night, nightly restart with a 5-minute warning to players, stop when nobody plays."
],
[
75,
"server",
"What is “Play together”?",
"Pick a date, time and friends — they get a chat invite with “I'll come” and “Can't”. Those who come get a reminder 10 minutes before, and the server can start by itself."
],
[
76,
"server",
"The server lags. How do I find out why?",
"Look at the load panel next to the console: TPS below 20 means the server can't keep up. Give it more memory, lower the view distance in server settings or remove heavy mods."
],
[
77,
"server",
"Can I add plugins and mods from the catalog?",
"Yes, the Mods & plugins tab searches Modrinth for what fits the server's core and version."
],
[
78,
"friends",
"How do I add a friend?",
"Sign in to the website account, open Friends and add a player by their forum nickname. They get a request."
],
[
79,
"friends",
"How do I join a friend's game?",
"If the friend is on a server, Join in Friends installs the same modpack and starts the game right on that server. The friend must turn on “Let friends join me”."
],
[
80,
"friends",
"My friend is in a single-player world. How do I join?",
"Click “Ask to open world”. Your friend gets an “Open world” button: the launcher adds the free e4mc mod and the world gets an internet address."
],
[
81,
"friends",
"Do friends see my home server's address?",
"No. Local and home addresses are never shared. Friends only see public servers, and only if you allow it."
],
[
82,
"friends",
"How do I hide that I'm online?",
"Friends → “Hide my status”. Friends won't see that you're in the launcher or what you play."
],
[
83,
"friends",
"What can I send in a chat?",
"Photos, videos, audio and any files up to 20 MB, voice and round video messages, polls and emoji."
],
[
84,
"friends",
"How do I create a group?",
"Chats → “+”. Up to 50 friends per group. The creator can rename it and add or remove people."
],
[
85,
"friends",
"How do I reply to, forward or pin a message?",
"Right-click the message: reply, copy, forward, pin, edit, save or select several."
],
[
86,
"friends",
"How do I get notifications in Telegram?",
"Link Telegram in your website account, then turn notifications on in Friends. The bot writes when the game crashes or a friend starts playing while the launcher is in the background."
],
[
87,
"friends",
"How do I send a screenshot to a friend?",
"Open the screenshot full screen and click “Send to chat”, or copy it with a right-click and paste it into any chat."
],
[
88,
"support",
"What does a supporter code give?",
"Exclusive themes, a home background, an in-game cape, beta versions, a cloud copy, interface sounds, a loading screen, screenshot tags, and a nickname colour and frame on the forum. All main features stay free."
],
[
89,
"support",
"Where do I buy a code?",
"From @applelauncherbot in Telegram or via @applelaunchersupport."
],
[
90,
"support",
"Where do I enter the code?",
"Settings → Launcher → “Support the project” or the Cosmetics page. If you are signed in to the website account, the code works on all your computers. Check a code in your account."
],
[
91,
"support",
"Who sees my cape?",
"Everyone who has the AppleLauncher Capes mod. It's added to new Fabric modpacks for Minecraft 1.20.2 and newer."
],
[
92,
"support",
"How do I turn on beta versions?",
"Cosmetics → Beta versions. The launcher checks for betas at start and every three hours."
],
[
93,
"support",
"What does the cloud keep?",
"Settings, servers, modpacks with exact mod versions, and worlds. On another computer, sign in to the same account and click Restore."
],
[
94,
"support",
"Can I support the project in other ways?",
"Yes: tell your friends, star it on GitHub, post ideas and bugs on the forum."
],
[
95,
"other",
"Is there an English interface?",
"Yes. Settings → Appearance → Language: Russian or English."
],
[
96,
"other",
"How do I change the theme or colours?",
"Settings → Appearance → Theme: 36 options, including OLED, high contrast, seasonal and Minecraft world themes. Mica and glass window effects work on supported Windows versions."
],
[
97,
"other",
"The interface is too small or too large",
"Settings → Appearance → Interface scale."
],
[
98,
"other",
"What data does the launcher collect?",
"No ads, no tracking. An error report is sent only with your consent and without your user name, folders or email. Choose Never in Settings → Launcher → Error reports."
],
[
99,
"other",
"Is the source code open?",
"Yes, under the MIT license: github.com/ssearazer/applelauncher."
],
[
100,
"other",
"Is this Mojang's official launcher?",
"No. AppleLauncher is an independent project, not affiliated with Mojang or Microsoft. The game is downloaded from official servers."
],
[
101,
"other",
"How do I clear the cache?",
"Settings → Advanced → Cache → Clear. Modpacks and worlds are not touched."
],
[
102,
"other",
"Where is the game log?",
"Home → “Game log”, or the modpack folder → logs/latest.log. Attach it when you write to support."
],
[
103,
"other",
"How do I report a bug or suggest an idea?",
"Write to support on Telegram, to @applelauncherbot, to applelaunchersupport@gmail.com or on the forum. Attach the game log and a screenshot of the error."
],
[
104,
"other",
"Where can I follow the news?",
"In the Telegram channel and the GitHub releases."
]
]
