# Changelog / История изменений

## 1.6.3 — 2026-11-20

**RU:** Изменён ID модуля на `hc-dnd5e`, совпадающий с именем каталога для корректной инициализации в Foundry. Добавлены ссылки на репозиторий, манифест и архив установки; опубликованные релизы содержат актуальный манифест и архив модуля.

**EN:** Changed the module ID to `hc-dnd5e` to match its folder name as required for Foundry initialization. Added repository, manifest and installation archive links; published releases now include the current manifest and module archive.

## 1.6.1 — 2026-11-17

**RU:** Исправлено отображение ключей локализации вместо подписей в пяти выпадающих списках меню настроек. Перевод выполняется при рендеринге, включая регистрацию настроек до загрузки переводов. Имена пользовательских шаблонов и сохранённые значения не изменяются. Добавлены регрессионные проверки на русском и английском.

**EN:** Fixed localization keys appearing instead of labels in all five settings dropdowns. Choices are localized at render time, including settings registered before translations load. Custom template names and stored values are preserved. Added Russian and English regression coverage.

## 1.6.0 — 2026-11-17

**RU:** Единое меню настроек с карточками, восемью разделами, глобальным поиском, ограничением размеров окна и закреплёнными кнопками. Общий черновик и счётчик изменений; сохранение, отмена и безопасный сброс раздела без удаления коллекций. Встроенный блэклист и редактирование шаблонов до общего сохранения; выбор аудиофайлов. Проверки прав, диапазонов, ошибок записи, устаревших шаблонов и конфликтов между ведущими. Существующие настройки, предметы и боевая автоматизация сохранены; миграция не требуется.

**EN:** Added a unified card-based settings window with eight sections, global search, viewport limits and fixed footer controls. Shared draft and change counter; explicit save/cancel and section resets that preserve collections. Integrated blacklist and staged template editing, plus audio file selection. Added permission, range, write-failure, stale-template and concurrent-GM conflict checks. Existing settings, items and combat automation are preserved; no migration required.

## 1.5.0 — 2026-11-17

**RU:** Добавлено опциональное правило «Только магические щиты могут блокировать урон от заклинаний» и отдельное включённое по умолчанию разрешение для магических щитов. При активном правиле немагические щиты не блокируют заклинания, а соответствующий переключатель недоступен. Проверяется свойство mgc, включая подготовленные свойства от эффектов. Шаблоны не обходят требование; явные предпочтения сохраняются. Добавлены проверки стандартного урона, Midi-QOL, ручного блока и изменения свойства во время предложения.

**EN:** Added an opt-in magical-shield requirement for spell damage blocking and a separate default permission for magical shields (enabled). Nonmagical shields cannot block spells while the rule is enabled, and their spell-block control is disabled. Checks the prepared mgc property, including effect-applied properties. Templates cannot bypass the requirement; explicit preferences are preserved. Added native, Midi-QOL, manual-block and mid-prompt property-change coverage.

## 1.4.1 — 2026-11-17

**RU:** Блэклист переведён в компактную таблицу с полными названиями и оригиналами в [], способом сопоставления и удалением строк. Добавлены поиск, счётчик, отдельное добавление по названию/ID, зона перетаскивания и свёрнутая справка. Записи по названию имеют нейтральную иконку без привязки к похожим предметам. Изменения сохраняются только по кнопке; прежние правила и недоступные ссылки сохраняются, подписи хранятся отдельно.

**EN:** Redesigned the blacklist as a compact table with full names and bracketed originals, matching methods and row removal. Added search, counts, name/ID entry controls, a drop zone and collapsed help. Name-only rules use neutral icons and are never linked to guessed items. Changes apply only on Save; existing rules and unavailable references are preserved, with display labels stored separately.

## 1.4.0 — 2026-11-17

**RU:** Переименован блок урона от заклинаний; уменьшено окно параметров щита. Исправлена карточка полностью поглощённого блока при обновлении без изменения ОЗ. В предложение добавлены название атаки и настраиваемый таймер (15 секунд по умолчанию, отказ по истечении). Шаблоны получили настройки удара щитом и доступны как профиль нераспознанного щита. Добавлен блэклист ведущего по ID/UUID, оригинальному названию и перетаскиванию предметов. Существующие щиты, шаблоны и настройки сохранены.

**EN:** Renamed spell-damage blocking and constrained the shield configuration dialog. Fixed fully absorbed block cards when HP does not change. Prompts now include the attack name and a configurable countdown (15 seconds by default, decline on expiry). Templates support shield bash settings and are selectable as the unidentified-shield default. Added a GM blacklist supporting IDs/UUIDs, original names and item drops. Existing shields, templates and settings preserved.

## 1.3.2 — 2026-11-17

**RU:** Исправлен обход запрета блока заклинаний уроном со спасброском/по области: проверяется предмет-источник, а не только тип msak/rsak. Учтены штатные и отложенные карточки, метаданные Midi-QOL и коллекции целей шаблонов. В ручной блок добавлены заклинания без атаки. Значения настроек и данные щитов сохранены; выключенное разрешение теперь также запрещает блок «Пылающих рук» и другого урона заклинаний без броска попадания.

**EN:** Fixed save-based/area spell damage bypassing the spell-block restriction. Classification now checks the source spell item as well as msak/rsak, including native/deferred cards, Midi-QOL metadata and template target collections. Added non-attack spells to manual blocking. Existing settings/data preserved; disabling spell blocking now also excludes Burning Hands and other spell damage without attack rolls.

## 1.3.1 — 2026-11-17

**RU:** Исправлена ширина окна создания/редактирования шаблона щита: 460 px с ограничением размером экрана. Добавлена прокрутка по высоте и одноколоночный блок ограничений атак. Данные и настройки сохранены.

**EN:** Fixed the shield template create/edit dialog expanding to screen width. It now uses a 460 px width capped by the viewport, vertical scrolling and a single-column attack restrictions section. Existing data/settings preserved.

## 1.3.0 — 2026-11-17

**RU:** Добавлены разрешения блока дистанционных атак и атак заклинаниями (по умолчанию включены), режим только ближнего боя (выключен). Переключатели доступны в параметрах щита и пользовательских шаблонах, начальные значения задаёт ведущий в настройках мира. Сохранённые значения имеют приоритет. Ограничения учитываются в dnd5e, Midi-QOL, отложенных карточках и ручном блоке с выбором типа атаки. Метание считается дистанционной атакой. При ограничениях неизвестный источник не блокируется автоматически. Новые параметры видны в описании щита. Сохранены прежние данные и настройки; миграция не требуется.

**EN:** Added ranged-attack and spell-attack blocking permissions (enabled by default), plus melee-only blocking (disabled). Controls are available on shields and custom templates, with GM-configurable world defaults and explicit saved values taking precedence. Rules apply to dnd5e, Midi-QOL, deferred cards and manual blocking with attack-type selection. Thrown attacks count as ranged; unknown sources cannot be automatically blocked when restrictions are enabled. Rules are also shown in shield descriptions. Existing data/settings preserved; no migration required.

## 1.2.3 — 2026-11-17

**RU:** Исправлено преждевременное появление броска урона Midi-QOL в чате: публикация основного, дополнительного и бонусного урона ожидает решений о блоке всех целей. Атака остаётся видимой, рабочие броски и расчёт урона сохраняются; повторного применения урона нет. Промежуточные обновления карточки также не показывают отложенные броски. Добавлены проверки порядка, повторных обновлений, отмены и режима без libWrapper. Данные и настройки сохранены.

**EN:** Fixed Midi-QOL damage rolls appearing before Shield Block decisions. Base, other and bonus damage publication now waits for all target decisions; attack rolls remain visible and calculation rolls are preserved without rerolling or reapplying damage. Intermediate card updates also withhold pending damage rolls. Added ordering, repeated-update, cancellation and no-libWrapper coverage. Existing data/settings preserved.

## 1.2.2 — 2026-11-17

**RU:** Удалена избыточная строка в карточке блока. Обновлён компактный диалог блока: скрытый урон обозначен знаком вопроса, вопрос использования содержит только название щита. Ограничена ширина меню шаблонов до 460 px. Данные и настройки сохранены.

**EN:** Removed the redundant block-card sentence. Refreshed the compact block dialog, displaying hidden damage as a question mark and using only the shield name in the confirmation. Template menu width limited to 460 px. Existing data/settings preserved.

## 1.2.1 — 2026-11-17

**RU:** Карточка блока оформлена компактной таблицей с соседними столбцами. Добавлена шкала ОЗ с отметкой порога поломки, цветом и текстом состояния. Старые сообщения и данные щитов сохраняются.

**EN:** Block cards now use a compact table with adjacent columns and a durability meter showing Broken Threshold, condition color and text. Existing messages and shield data are preserved.

## 1.2.0 — 2026-11-17

**RU:** Добавлены запрет редактирования параметров игроками, менеджер пользовательских шаблонов и их выбор в окне предмета. Выбор заполняет поля, сохранённые щиты не зависят от последующих изменений шаблона. Добавлены отдельные файлы и громкость звуков повреждения/поломки. Входящий урон и остаток в предложении блока по умолчанию скрыты от игроков; ведущий видит их всегда. Исправлена типографика параметров в карточке чата. Сохранены данные щитов и настройки предыдущих версий. README только на русском.

**EN:** Added GM-controlled player configuration permissions, a custom template manager and template selection with field autofill. Existing shields retain their saved statistics after template edits/deletion. Added configurable damage/break audio and individual volume controls. Incoming/remaining damage in the block prompt is hidden from players by default; GMs always see it. Improved chat-card typography. Existing shield data/settings preserved; README remains Russian-only.

## 1.1.0 — 2026-11-16

**RU:** Параметры перенесены в описание предмета и раскрываемое описание инвентаря. ВКЛ/ВЫКЛ выделены зелёным/красным. Удар щитом использует связанное импровизированное оружие и workflow Midi-QOL либо атаку dnd5e. README только на русском по запросу пользователя.

**EN:** Statistics moved to item descriptions and inventory summaries. Colored ON/OFF indicators. Shield Bash uses a linked improvised weapon with a Midi-QOL workflow or native dnd5e attack. README kept Russian-only as requested.

## 1.0.2 — 2026-11-16

### Русский

- Предложение блока через ожидаемый хук Midi-QOL и обработку карточек без workflow.
- Расход ОЗ щита после успешного обновления персонажа; отменённая операция не расходует щит. Сохранение решения в отложенной карточке, защита от повторного списания.
- Общая реакция с Midi-QOL, настройка интеграции и учёт порядка модификаторов CAT.
- Кнопка действий только в заголовке предмета «Щит»; меню конкретного открытого щита. Удалены кнопки персонажей и остальных предметов.
- Вкладка Tidy через официальный API; сохранено живое обновление параметров щита.
- Обёртки через libWrapper, эффект укрытия в формате dnd5e 6 / DAE, снятие уничтоженного щита, сохранение новых временных ОЗ при блоке.
- Автор `y_deda_povis`, MIT, выключенное по умолчанию логирование, RU/EN, тесты и двуязычная документация. Настройки и данные сохранены.
- Архив с версией и папкой ID модуля внутри; старые архивы сохраняются в `archive`.
- Границы Midi Undo, перерасчёта старых карточек и бросков удара описаны в README. Проверки API/DOM не заменяют тест в игровом мире.

### English

- Added Shield Block prompts through Midi's awaited hook and a damage-card fallback.
- Durability is committed after successful actor updates; canceled applications preserve shield resources. Deferred decisions persist; repeated application does not spend durability twice.
- Configurable shared Midi reactions, integration setting and CAT modifier ordering.
- Header actions only on Shield items, targeting the exact open shield; removed actor/other-item buttons.
- Official Tidy item-tab integration with live statistics.
- libWrapper integration, dnd5e 6 / DAE cover effect format, destruction unequipping and preservation of new temporary HP.
- Author `y_deda_povis`, MIT, opt-in logging, RU/EN localization, tests and bilingual documentation. Settings and data preserved.
- Versioned ZIP with a module-ID root folder; previous archives retained in `archive`.
- README documents Midi Undo, old-card recalculation and bash-roll boundaries. API/DOM tests do not substitute for live-world validation.

## 1.0.1 — 2026-11-15

**RU:** Вкладка щита в стандартном листе dnd5e; текущие параметры, шкала ОЗ, краткое состояние в описании и живое обновление. Удалены максимальные версии из манифеста.

**EN:** Native shield tab with current statistics, HP bar, description overview and live refresh. Removed maximum-version constraints.

## 1.0.0 — 2026-11-15

**RU:** Исходная версия: блок без поднятия щита, твёрдость, ОЗ, поломка, ремонт, удар, укрытие и настройки. Номер сохранён для непрерывности обновлений существующего проекта.

**EN:** Initial version: block without raising a shield, Hardness, HP, breakage, repair, bash, cover and configuration. Original version retained for upgrade continuity.
